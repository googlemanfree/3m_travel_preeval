import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildDailyWorkboard, describeClientSignal, type WorkboardDossierInput } from "../shared/dailyWorkboard";
import { buildClientActionAlert, mergeDocumentAlertMessage, type ClientActionKind } from "./services/clientActionAlert";
import { unansweredSinceByCandidate } from "./services/workboardClientSignals";

/**
 * Audit inverse (2026-12-14) : ce que le client fait dans son espace doit arriver à l'équipe.
 * Avant : pièces déposées, précision demandée, réponse sur le passeport, code secret de paiement, demande d'activation,
 * protocole N°02 signé et paiement en ligne ne faisaient sonner aucune cloche ; le tableau du jour ignorait ces gestes.
 */
const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const body = (source: string, start: string, end: string) => {
  const from = source.indexOf(start);
  expect(from, start).toBeGreaterThan(-1);
  const to = source.indexOf(end, from + start.length);
  return source.slice(from, to === -1 ? undefined : to);
};

describe("cloche de l'équipe pour chaque geste du client", () => {
  it("chaque geste produit une cloche lisible, ciblée accompagnement, avec la référence du compte", () => {
    const kinds: ClientActionKind[] = ["document", "clarification", "passport_reply", "payment_code", "activation_request", "second_protocol_signed", "online_payment"];
    for (const kind of kinds) {
      const alert = buildClientActionAlert({ kind, candidateId: 12, fullName: "  Awa   Ndong ", detail: "Passeport" });
      expect(alert.title).toContain("Awa Ndong");
      expect(alert.message.startsWith("COMPTE-00012")).toBe(true);
      expect(alert.targetAdminType).toBe("accompagnement");
      expect(alert.relatedId).toMatch(/-12$/);
    }
    expect(buildClientActionAlert({ kind: "online_payment", candidateId: 3, reference: "3M-0042", detail: "150 000 XAF" }).message).toMatch(/^3M-0042 — 150 000 XAF\./);
    expect(buildClientActionAlert({ kind: "payment_code", candidateId: 3 }).type).toBe("payment_received");
  });

  it("regroupe les dépôts rapprochés en une seule cloche qui compte les pièces", () => {
    const first = buildClientActionAlert({ kind: "document", candidateId: 7, reference: "DOS-4", detail: "Passeport" }).message;
    const second = mergeDocumentAlertMessage(first, "DOS-4", "Relevé bancaire");
    expect(second).toMatch(/^DOS-4 — 2 pièces déposées \(dernière : Relevé bancaire\)\./);
    expect(mergeDocumentAlertMessage(second, "DOS-4", "Diplôme.pdf")).toMatch(/— 3 pièces déposées \(dernière : Diplôme\.pdf\)/);
  });

  it("le code secret de paiement n'est jamais recopié dans la cloche", () => {
    const candidate = read("./routers/candidate.ts");
    const secret = body(candidate, "submitPaymentSecretCode: candidateProcedure", "confirmEvaluationReceipt:");
    expect(secret).toContain('kind: "payment_code"');
    expect(secret.slice(secret.indexOf("alertStaffOfClientAction"))).not.toMatch(/input\.code/);
  });

  it("les mutations du client appellent la cloche", () => {
    const candidate = read("./routers/candidate.ts");
    expect(body(candidate, "replyToPassportMarker: candidateProcedure", "getPendingActions:")).toContain('kind: "passport_reply"');
    expect(body(candidate, "requestDocumentClarification: candidateProcedure", "getMessages:")).toContain('kind: "clarification"');
    const activation = body(candidate, "requestDossierActivation: candidateProcedure", "selectActiveDossier:");
    expect(activation).toContain('kind: "activation_request"');
    expect(activation).toContain("if (!application.activationRequestedAt)");
    expect(body(candidate, "signSecondAgreementProtocol: candidateProcedure", "submitDocuments: candidateProcedure").match(/kind: "second_protocol_signed"/g)).toHaveLength(2);
    const upload = body(read("./routers/candidateUpload.ts"), 'app.post("/api/candidate/upload",', "uploadErrorResponse(res, error);");
    expect(upload).toContain('kind: "document"');
    expect(upload).toContain('documentType !== "payment_proof"');
  });

  it("une nouvelle évaluation sonne aussi chez l'équipe Évaluation", () => {
    const evaluation = read("./routers/evaluation.ts");
    expect(evaluation.match(/type: "new_evaluation"[^\n]*targetAdminType: "evaluation"/g)).toHaveLength(2);
  });

  it("le badge compte toutes les non-lues et le super administrateur voit toutes les cloches", () => {
    const router = read("./routers/adminNotifications.ts");
    expect(router).toContain("count(*)");
    expect(router).not.toContain("rows.filter((n) => !n.isRead).length;\n\n      return");
    expect(body(router, "export function visibleTo", "export const adminNotificationsRouter")).toContain("isSuperAdminEmail(admin.email)");
  });
});

describe("paiement en ligne : suites déclenchées une seule fois, quel que soit le premier arrivé", () => {
  it("la page de retour et le webhook partagent la même transition conditionnelle et les mêmes suites", () => {
    const webhook = read("./routers/cinetpayWebhook.ts");
    expect(webhook).toContain("await claimOnlinePaymentSuccess(db, application.id)");
    expect(webhook).toContain("if (isFirstSuccessfulTransition) await runFirstOnlinePaymentSuccessEffects(db, application);");
    const effects = body(webhook, "export async function runFirstOnlinePaymentSuccessEffects", "\n}\n");
    for (const step of ["sendPaymentConfirmationEmail", "clientNotifications", "finalizeOnlineOpeningPaymentAfterCinetPay", 'kind: "online_payment"']) expect(effects).toContain(step);
    const confirm = body(read("./routers/payment.ts"), "confirmPayment: publicProcedure", "getPaymentStatus:");
    expect(confirm).toContain('eq(applications.paymentStatus, "PENDING")');
    expect(confirm).toContain("affectedRows");
    expect(confirm).toContain("runFirstOnlinePaymentSuccessEffects(db, fresh)");
  });
});

describe("tableau du jour : « Client en attente »", () => {
  const now = new Date("2026-12-14T09:00:00Z");
  const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000);
  const dossier = (patch: Partial<WorkboardDossierInput>): WorkboardDossierInput => ({
    ref: "online_1", reference: "3M-0001", fullName: "Awa N.", source: "web", stage: "documents", statusLabel: "Documents attendus",
    destination: "Belgique", visaType: "Études", assignedTo: "conseil@3m.test", lastMovementAt: daysAgo(1), createdAt: daysAgo(30), email: "awa@example.com", ...patch,
  });

  it("fait remonter un dossier dans les délais quand le client attend l'équipe (e-mail comparé sans casse)", () => {
    const board = buildDailyWorkboard({
      now,
      dossiers: [dossier({ email: "  Awa@Example.com " }), dossier({ ref: "online_2", fullName: "Bao K.", email: "bao@example.com" })],
      blocks: [],
      clientSignals: [{ email: "awa@example.com", unansweredSince: daysAgo(2), pendingFiles: 3, pendingClarifications: 1 }],
    });
    const items = board.groups.flatMap((group) => group.items);
    expect(items.map((item) => item.ref)).toEqual(["online_1"]);
    expect(items[0].reasons).toEqual(["client"]);
    expect(items[0].detail).toBe("Message du client sans réponse depuis 2 j · 3 pièces déposées à vérifier · 1 précision demandée sur une pièce");
    expect(board.totals).toMatchObject({ items: 1, client: 1 });
    expect(board.groups[0]).toMatchObject({ countryKey: expect.any(String), procedureKind: expect.any(String) });
  });

  it("passe après « Bloqué » et avant « En retard »", () => {
    const board = buildDailyWorkboard({
      now,
      dossiers: [dossier({ ref: "online_1", email: "awa@example.com" }), dossier({ ref: "online_2", email: "late@example.com", lastMovementAt: daysAgo(15) })],
      blocks: [],
      clientSignals: [{ email: "awa@example.com", pendingFiles: 1 }],
    });
    expect(board.groups.flatMap((group) => group.items).map((item) => item.reasons[0])).toEqual(["client", "late"]);
  });

  it("aucun signal : aucun texte", () => {
    expect(describeClientSignal({ email: "x@y.z", pendingFiles: 0 }, now)).toBeNull();
    expect(describeClientSignal({ email: "x@y.z", unansweredSince: now }, now)?.detail).toBe("Message du client sans réponse (aujourd’hui)");
  });

  it("un fil terminé par une réponse du conseiller n'est plus en attente", () => {
    const at = (hours: number) => new Date(now.getTime() - hours * 3_600_000);
    const since = unansweredSinceByCandidate([
      { candidateId: 1, senderRole: "candidate", createdAt: at(1) },
      { candidateId: 2, senderRole: "advisor", createdAt: at(2) },
      { candidateId: 1, senderRole: "candidate", createdAt: at(5) },
      { candidateId: 2, senderRole: "candidate", createdAt: at(6) },
      { candidateId: 1, senderRole: "advisor", createdAt: at(9) },
      { candidateId: 1, senderRole: "candidate", createdAt: at(30) },
    ]);
    expect(since.get(1)?.toISOString()).toBe(at(5).toISOString());
    expect(since.has(2)).toBe(false);
  });
});
