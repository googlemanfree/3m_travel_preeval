import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { agencyEvaluationsFor, buildDeliverableViews, countryKeyForEvaluations, pendingRequiredEvaluations } from "../shared/agencyEvaluations";
import { summarizeCountryProcedureChecklist } from "../shared/countryProcedureChecklist";
import { checkFileCoherence } from "../shared/fileCoherence";
import { EMPTY_CIRCUIT, buildCircuitView, checkWorkflowCoherence, gatesForStep, CIRCUITS, type DossierFacts } from "../shared/procedureCircuit";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

const settings = vi.hoisted(() => new Map<string, string>());
const stored = vi.hoisted(() => ({ calls: [] as unknown[][], files: [] as Array<Record<string, unknown>> }));
const mail = vi.hoisted(() => ({ email: vi.fn(), whatsapp: vi.fn(), configured: true }));
vi.mock("./services/documentDrafts", () => ({
  readDraftSetting: async (_db: unknown, key: string) => settings.get(key) ?? null,
  writeDraftSetting: async (_db: unknown, key: string, value: string) => { settings.set(key, value); },
}));
vi.mock("./storage", () => ({ storagePut: async (...args: unknown[]) => { stored.calls.push(args); return { url: "https://files.example/agency.pdf", key: "agency-deliverables/k" }; } }));
vi.mock("./emailService", () => ({ sendClientNotificationEmail: (...args: unknown[]) => mail.email(...args) }));
vi.mock("./whatsappService", () => ({ isWhatsAppConfigured: () => mail.configured, sendWhatsAppMessage: (...args: unknown[]) => mail.whatsapp(...args) }));
vi.mock("./services/procedureCircuit", () => ({
  loadCircuitContext: async () => ({ fullName: "Awa Test", email: "awa@example.com", candidateId: 7, dossierNumber: "3M-2026-0007", destination: "Belgique", visaType: "Études", procedureLabel: "Belgique · Études" }),
}));

const facts = (over: Partial<DossierFacts> = {}): DossierFacts => ({ status: "documents", paymentConfirmed: true, protocolSigned: true, documentsComplete: true, hasAdmissionDocument: false, hasAccommodationDocument: false, ...over });

describe("documents demandés : propres à chaque pays", () => {
  const FOREIGN = /EIMT|LMIA|CAQ|DLI|Qu[ée]bec/i;
  const countries = ["Canada", "Luxembourg", "France", "Allemagne", "Belgique", "Suisse", "Pologne", "Royaume-Uni", "Émirats arabes unis", "États-Unis", "Italie", "Espagne", "Portugal", "Australie"];
  const procedures = ["Travail", "Visa d'études", "Visiteur", "Regroupement familial", "Résidence permanente", "e-Visa"];

  it("l'EIMT, le CAQ et le DLI sont canadiens : jamais demandés pour un autre pays", () => {
    const offenders: string[] = [];
    for (const country of countries.filter((name) => name !== "Canada")) for (const procedure of procedures) {
      for (const line of summarizeCountryProcedureChecklist({ destination: country, procedureType: procedure, documents: [] }).lines) {
        if (FOREIGN.test(`${line.documentType} ${line.comment}`)) offenders.push(`${country}/${procedure} : ${line.documentType}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("le Canada les garde, pour les bonnes procédures seulement", () => {
    const docs = (procedure: string) => summarizeCountryProcedureChecklist({ destination: "Canada", procedureType: procedure, documents: [] }).lines.map((line) => line.documentType).join(" | ");
    expect(docs("Travail")).toMatch(/EIMT/);
    expect(docs("Visa d'études")).toMatch(/CAQ/);
    expect(docs("Visa d'études")).toMatch(/DLI/);
    expect(docs("Visiteur")).not.toMatch(/EIMT|CAQ|DLI/);
    expect(docs("Résidence permanente")).not.toMatch(/EIMT|CAQ|DLI/);
  });

  it("les pièces nécessaires aux évaluations de l'agence sont demandées au candidat, avec leur raison", () => {
    const belgique = summarizeCountryProcedureChecklist({ destination: "Belgique", procedureType: "Visa d'études", documents: [] }).lines;
    expect(belgique.find((line) => line.documentType === "Diplômes")?.comment).toContain("Équivalence du diplôme");
    expect(belgique.some((line) => line.documentType === "Relevés de notes")).toBe(true);
    const canada = summarizeCountryProcedureChecklist({ destination: "Canada", procedureType: "Résidence permanente", documents: [] }).lines;
    expect(canada.find((line) => line.documentType === "Diplômes")?.comment).toContain("Évaluation des diplômes");
    const visite = summarizeCountryProcedureChecklist({ destination: "Luxembourg", procedureType: "Visiteur", documents: [] }).lines;
    expect(visite.some((line) => /Nécessaire à l’agence/.test(line.comment))).toBe(false);
  });
});

describe("évaluations réalisées par l'agence, selon le pays et la procédure", () => {
  it("Belgique (études) : équivalence du diplôme ; Canada (résidence) : évaluation WES / EDE ; obligatoires", () => {
    const be = agencyEvaluationsFor("Belgique", "Visa d'études");
    expect(be.map((item) => item.key)).toEqual(["diploma_equivalence"]);
    expect(be[0]).toMatchObject({ level: "required", label: "Équivalence du diplôme" });
    const ca = agencyEvaluationsFor("Canada", "Résidence permanente");
    expect(ca[0]).toMatchObject({ key: "diploma_assessment", level: "required" });
    expect(ca[0].body).toContain("WES");
    expect(agencyEvaluationsFor("Canada", "Travail")[0].level).toBe("conditional");
  });

  it("aucune évaluation hors des cas prévus (visite, e-Visa, pays inconnu, procédure non qualifiée)", () => {
    expect(agencyEvaluationsFor("Belgique", "Visiteur")).toEqual([]);
    expect(agencyEvaluationsFor("Canada", "Visa d'études")).toEqual([]);
    expect(agencyEvaluationsFor("Pays inconnu", "Travail")).toEqual([]);
    expect(agencyEvaluationsFor("Belgique", "À qualifier")).toEqual([]);
    expect(countryKeyForEvaluations("Québec")).toBe("canada");
    expect(countryKeyForEvaluations("UK")).toBe("royaume-uni");
  });

  it("une évaluation obligatoire non remise reste « en attente » ; remise ou non applicable (motivée), elle ne bloque plus", () => {
    const defs = agencyEvaluationsFor("Belgique", "Visa d'études");
    expect(pendingRequiredEvaluations(defs, { items: {} })).toHaveLength(1);
    expect(pendingRequiredEvaluations(defs, { items: { diploma_equivalence: { status: "in_progress" } } })).toHaveLength(1);
    expect(pendingRequiredEvaluations(defs, { items: { diploma_equivalence: { status: "delivered" } } })).toHaveLength(0);
    expect(pendingRequiredEvaluations(defs, { items: { diploma_equivalence: { status: "not_applicable", naReason: "Diplôme belge" } } })).toHaveLength(0);
  });

  it("le candidat voit toujours l'obligatoire ; la conditionnelle seulement quand l'agence s'en occupe", () => {
    const required = buildDeliverableViews(agencyEvaluationsFor("Belgique", "Visa d'études"), { items: {} });
    expect(required[0].visibleToCandidate).toBe(true);
    const conditional = (status: "pending" | "in_progress" | "delivered" | "not_applicable") => buildDeliverableViews(agencyEvaluationsFor("Canada", "Travail"), { items: { diploma_assessment: { status } } })[0].visibleToCandidate;
    expect(conditional("pending")).toBe(false);
    expect(conditional("in_progress")).toBe(true);
    expect(conditional("delivered")).toBe(true);
    expect(conditional("not_applicable")).toBe(false);
  });
});

describe("circuit : l'évaluation obligatoire conditionne l'avancement", () => {
  it("entrer dans la préparation du dossier exige l'évaluation remise ; la transmission sans elle est signalée", () => {
    const institutions = CIRCUITS.etudes.find((step) => step.key === "institutions")!;
    const blocked = gatesForStep(institutions, facts({ pendingRequiredEvaluations: ["Équivalence du diplôme"] }), { ...EMPTY_CIRCUIT, history: [], markers: {}, countrySteps: {}, deadlines: [] });
    expect(blocked.some((gate) => gate.gate === "evaluations" && !gate.ok)).toBe(true);
    expect(gatesForStep(institutions, facts({ pendingRequiredEvaluations: [] }), EMPTY_CIRCUIT).some((gate) => gate.gate === "evaluations")).toBe(false);
    const view = buildCircuitView({ procedureLabel: "Belgique · Études", facts: facts({ documentsComplete: true, pendingRequiredEvaluations: ["Équivalence du diplôme"] }), record: { ...EMPTY_CIRCUIT, currentStep: "documents" } })!;
    expect(view.next?.blocked).toBe(true);
    const codes = checkWorkflowCoherence({ procedureLabel: "Belgique · Études", facts: facts({ status: "soumis", pendingRequiredEvaluations: ["Équivalence du diplôme"] }), record: EMPTY_CIRCUIT }).map((finding) => finding.code);
    expect(codes).toContain("required_evaluation_not_delivered");
  });
});

describe("cohérence des fichiers", () => {
  it("repère doublons, mauvais type et pièce refusée non remplacée ; rien à signaler sur un dossier propre", () => {
    const issues = checkFileCoherence([
      { id: 1, fileType: "passeport", fileName: "Passeport Awa.pdf", fileSizeBytes: 2000, status: "uploaded", uploadedAt: "2026-11-01" },
      { id: 2, fileType: "passeport", fileName: "passeport awa.pdf", fileSizeBytes: 2000, status: "uploaded", uploadedAt: "2026-11-02" },
      { id: 3, fileType: "passeport", fileName: "diplome-licence.pdf", fileSizeBytes: 5000, status: "uploaded", uploadedAt: "2026-11-03" },
      { id: 4, fileType: "extrait_naissance", fileName: "acte naissance.jpg", fileSizeBytes: 900, status: "rejected", uploadedAt: "2026-11-01" },
    ]);
    expect(issues.some((issue) => issue.startsWith("Doublon probable"))).toBe(true);
    expect(issues.some((issue) => /rangé comme passeport mais son nom évoque un diplôme/.test(issue))).toBe(true);
    expect(issues.some((issue) => issue.startsWith("Pièce refusée non remplacée"))).toBe(true);
    expect(checkFileCoherence([
      { id: 1, fileType: "passeport", fileName: "Passeport.pdf", fileSizeBytes: 1, status: "verified", uploadedAt: "2026-11-01" },
      { id: 2, fileType: "extrait_naissance", fileName: "acte naissance.pdf", fileSizeBytes: 2, status: "rejected", uploadedAt: "2026-11-01" },
      { id: 3, fileType: "extrait_naissance", fileName: "acte naissance v2.pdf", fileSizeBytes: 3, status: "uploaded", uploadedAt: "2026-11-05" },
    ])).toEqual([]);
  });
});

describe("remise de l'évaluation dans l'espace candidat", () => {
  beforeEach(() => { settings.clear(); stored.calls.length = 0; stored.files.length = 0; mail.email.mockReset(); mail.whatsapp.mockReset(); mail.configured = true; });

  function fakeDb() {
    const inserted: Array<{ table: string; values: Record<string, unknown> }> = [];
    const db = {
      insert: (table: { _: { name: string } } | Record<string, unknown>) => ({
        values: (values: Record<string, unknown>) => {
          inserted.push({ table: String((table as any)[Symbol.for("drizzle:Name")] ?? (table as any)._?.name ?? "?"), values });
          const result: any = Promise.resolve(undefined);
          result.$returningId = async () => [{ id: 55 }];
          return result;
        },
      }),
      select: () => ({ from: () => ({ where: () => ({ limit: async () => [{ phone: "+237679656668" }] }) }) }),
    };
    return { db: db as never, inserted };
  }
  const pdf = `data:application/pdf;base64,${Buffer.from("%PDF-1.4 equivalence").toString("base64")}`;

  it("range le résultat dans les documents du candidat, marque l'évaluation remise et prévient espace, e-mail et WhatsApp", async () => {
    const { deliverEvaluation, readDeliverables } = await import("./services/agencyDeliverables");
    const { db, inserted } = fakeDb();
    mail.email.mockResolvedValue(true);
    mail.whatsapp.mockResolvedValue({ success: true });
    const result = await deliverEvaluation(db, { source: "online", id: 7 }, "diploma_equivalence", { fileName: "decision.pdf", mimeType: "application/pdf", dataUrl: pdf, reference: "EQ-2026-1", note: "Décision favorable" }, { id: 1, email: "admin@3m.test" });
    expect(result.notified).toEqual({ emailSent: true, whatsappSent: true });
    const file = inserted.find((entry) => entry.values.fileKey === "agency-deliverables/k")!.values;
    expect(file).toMatchObject({ candidateId: 7, fileType: "autre", status: "verified" });
    expect(String(file.fileName)).toContain("Décision d'équivalence du diplôme");
    expect(JSON.parse(String(file.extractedData))).toMatchObject({ source: "agency_deliverable", deliverable: "diploma_equivalence", reference: "EQ-2026-1" });
    const state = await readDeliverables(db, { source: "online", id: 7 });
    expect(state.items.diploma_equivalence).toMatchObject({ status: "delivered", reference: "EQ-2026-1", deliveredBy: "admin@3m.test", fileId: 55 });
    expect(inserted.some((entry) => entry.values.type === "agency_deliverable" && entry.values.candidateId === 7)).toBe(true);
    expect(mail.whatsapp.mock.calls[0][1]).toContain("mon-espace?section=documents");
  });

  it("refuse un fichier invalide, une évaluation qui ne s'applique pas et une seconde remise", async () => {
    const { deliverEvaluation } = await import("./services/agencyDeliverables");
    const admin = { id: 1, email: "admin@3m.test" };
    const { db } = fakeDb();
    await expect(deliverEvaluation(db, { source: "online", id: 7 }, "diploma_equivalence", { fileName: "x.pdf", mimeType: "application/pdf", dataUrl: `data:application/pdf;base64,${Buffer.from("pas un pdf").toString("base64")}` }, admin)).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(deliverEvaluation(db, { source: "online", id: 7 }, "eca_inconnue", { fileName: "x.pdf", mimeType: "application/pdf", dataUrl: pdf }, admin)).rejects.toMatchObject({ code: "BAD_REQUEST" });
    mail.email.mockResolvedValue(true);
    mail.whatsapp.mockResolvedValue({ success: true });
    await deliverEvaluation(db, { source: "online", id: 7 }, "diploma_equivalence", { fileName: "x.pdf", mimeType: "application/pdf", dataUrl: pdf }, admin);
    await expect(deliverEvaluation(db, { source: "online", id: 7 }, "diploma_equivalence", { fileName: "x.pdf", mimeType: "application/pdf", dataUrl: pdf }, admin)).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("« non applicable » exige un motif ; le routeur et les écrans sont branchés", async () => {
    const { setDeliverableStatus } = await import("./services/agencyDeliverables");
    const { db } = fakeDb();
    await expect(setDeliverableStatus(db, { source: "online", id: 9 }, "diploma_equivalence", "not_applicable", { id: 1, email: "a@b.c" }, { reason: "court" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(read("server/routers.ts")).toContain("adminAgencyDeliverables: adminAgencyDeliverablesRouter");
    expect(read("server/routers.ts")).toContain("candidateAgencyDeliverables: candidateAgencyDeliverablesRouter");
    expect((read("server/routers/adminAgencyDeliverables.ts").match(/requireValidAdminSession\(input\.sessionToken\)/g) ?? []).length).toBe(3);
    expect(read("client/src/components/Candidate360Workspace.tsx")).toContain("<AdminAgencyEvaluationsPanel");
    expect(read("client/src/pages/EvaluationSpace.tsx")).toContain("<ClientAgencyEvaluationsCard />");
  });
});
