import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PAYMENT_AUDIT_LABELS, auditActionLabel, auditAmountLabel, paymentStatusPresentation } from "../shared/paymentAuditLabels";
import { applyReceiptDraft, sameReceipt, validateReceiptDraft, type ReceiptDraft } from "./services/documentDrafts";

const read = (path: string) => readFileSync(path, "utf8");

describe("journal des paiements : jamais de code technique à l'écran", () => {
  it("traduit les opérations connues et rend lisible une opération inconnue", () => {
    expect(auditActionLabel("client_access_link_whatsapp")).toBe("Lien d'accès envoyé par WhatsApp");
    expect(auditActionLabel("client_access_link_resent")).toBe("Lien d'accès renvoyé au client (e-mail)");
    expect(auditActionLabel("confirmed")).toBe("Paiement validé");
    expect(auditActionLabel("nouvelle_operation_inconnue")).toBe("Nouvelle operation inconnue");
    expect(auditActionLabel("nouvelle_operation_inconnue")).not.toContain("_");
    expect(auditActionLabel("")).toBe("Opération");
    expect(auditActionLabel(null)).toBe("Opération");
    for (const label of Object.values(PAYMENT_AUDIT_LABELS)) expect(label).not.toMatch(/_/);
  });
  it("chaque action écrite au journal des paiements dans le code a un libellé français", () => {
    const sources = ["server/services/paymentLedger.ts", "server/services/resendClientAccessLink.ts", "server/services/signatureAndConfirmationReminders.ts", "server/services/paymentPackage.ts", "server/routers/application.ts"].map(read).join("\n");
    const written = Array.from(sources.matchAll(/insert\(paymentAuditLogs\)[\s\S]{0,700}?action:\s*"([a-z_]+)"/g)).map((match) => match[1]);
    expect(written.length).toBeGreaterThan(8);
    for (const action of new Set(written)) expect(PAYMENT_AUDIT_LABELS[action], `libellé manquant pour ${action}`).toBeTruthy();
  });
  it("un montant vide ou nul n'est pas affiché", () => {
    expect(auditAmountLabel("")).toBeNull();
    expect(auditAmountLabel("0")).toBeNull();
    expect(auditAmountLabel("0 XAF")).toBeNull();
    expect(auditAmountLabel("565000 XAF")).toBe("565000 XAF");
    expect(auditAmountLabel(undefined)).toBeNull();
  });
  it("le statut « success » devient « Confirmé » ; un statut inconnu est lisible", () => {
    expect(paymentStatusPresentation("success")).toEqual({ label: "Confirmé", tone: "ok" });
    expect(paymentStatusPresentation("SUCCESS").label).toBe("Confirmé");
    expect(paymentStatusPresentation("pending").label).toBe("En attente");
    expect(paymentStatusPresentation("failed").tone).toBe("bad");
    expect(paymentStatusPresentation("cancelled").label).toBe("Annulé");
    expect(paymentStatusPresentation("bizarre_etat").label).toBe("Bizarre etat");
    expect(paymentStatusPresentation(undefined).label).toBe("Statut inconnu");
  });
  it("l'écran utilise ces libellés au lieu du code brut", () => {
    const screen = read("client/src/components/Candidate360Workspace.tsx");
    expect(screen).toContain("auditActionLabel(entry.action)");
    expect(screen).toContain("<PaymentStatePill status={payment.status} />");
    expect(screen).not.toContain('{entry.action === "confirmed" ? "Validation" : entry.action}');
  });
});

describe("reçu des frais d'ouverture : remboursable ou non", () => {
  const draft = (over: Partial<ReceiptDraft> = {}): ReceiptDraft => ({ amount: 565000, currency: "XAF", paymentDate: "2026-11-28T16:14:00.000Z", paymentMethod: "Espèces", paymentReference: null, updatedAt: "x", updatedBy: "y", ...over });
  const input = { amount: 565000, currency: "XAF", paymentDate: "2026-11-28T16:14:00.000Z", paymentMethod: "Espèces", paymentReference: null };
  it("refuse un choix inconnu, accepte les trois valeurs et l'absence de choix", () => {
    expect(validateReceiptDraft({ ...input, refundPolicy: "peut-etre" as never })).toMatch(/remboursabilité/i);
    for (const value of ["refundable", "non_refundable", "to_confirm", null, undefined] as const) expect(validateReceiptDraft({ ...input, refundPolicy: value })).toBeNull();
  });
  it("un changement de remboursabilité compte comme une nouvelle version du reçu", () => {
    expect(sameReceipt(draft(), draft())).toBe(true);
    expect(sameReceipt(draft(), draft({ refundPolicy: "non_refundable" }))).toBe(false);
    expect(sameReceipt(draft({ refundPolicy: "refundable", refundPolicyNote: "a" }), draft({ refundPolicy: "refundable", refundPolicyNote: "b" }))).toBe(false);
  });
  it("le brouillon est appliqué au dossier chargé, et son absence ne change rien", () => {
    const dossier: any = { amount: 1, currency: "XAF", paymentDate: new Date(), paymentMethod: "", paymentReference: null };
    applyReceiptDraft(dossier, null);
    expect(dossier.refundPolicy).toBeUndefined();
    applyReceiptDraft(dossier, draft({ refundPolicy: "refundable", refundPolicyNote: "avant l'envoi du dossier" }));
    expect(dossier).toMatchObject({ refundPolicy: "refundable", refundPolicyNote: "avant l'envoi du dossier" });
  });
  it("le choix est imprimé sur les reçus d'ouverture (PDF, e-mail, A5) et lisible dans « Mes reçus », sans rien dire par défaut", () => {
    const util = read("server/utils/paymentReceipt.ts");
    expect(util).toContain("input.refundMention");
    expect(util).toContain("${natureHtml}${refundHtml}");
    expect(read("server/services/paymentPackage.ts")).toContain("refundMention({ refundPolicy: dossier.refundPolicy");
    expect(read("server/services/clientReceipts.ts")).toContain("refundMention({ refundPolicy: dossier.refundPolicy");
    expect(read("server/routers/adminCandidateManagement.ts")).toContain("openingRefundMentionFor(db, reference)");
    const editor = read("client/src/components/AdminReceiptProtocolEditor.tsx");
    expect(editor).toContain('data-testid="receipt-refund-block"');
    expect(editor).toContain("Ces frais sont-ils remboursables ?");
  });
});

import { UNSENT_AFTER_HOURS, describeEntry, needsRefundChoice, receiptUnsent } from "../shared/ledgerFollowUps";

describe("« À faire aujourd'hui » : remboursabilité à préciser et reçus non envoyés", () => {
  const entry = (over: Record<string, unknown> = {}) => ({ id: "e", number: 2, amount: 30000, currency: "XAF", purpose: null, voidedAt: null, refundPolicy: undefined, receiptSentAt: null, recordedAt: "2026-12-01T08:00:00.000Z", receiptNumber: "REC-2026-0002", ...over }) as never;
  it("la remboursabilité est à préciser tant qu'aucun choix n'a été fait, sauf pour un versement annulé", () => {
    expect(needsRefundChoice(entry())).toBe(true);
    expect(needsRefundChoice(entry({ refundPolicy: "to_confirm" }))).toBe(true);
    expect(needsRefundChoice(entry({ refundPolicy: "refundable" }))).toBe(false);
    expect(needsRefundChoice(entry({ refundPolicy: "non_refundable" }))).toBe(false);
    expect(needsRefundChoice(entry({ voidedAt: "2026-12-02T00:00:00Z" }))).toBe(false);
  });
  it("un reçu est « non envoyé » seulement après 24 h, jamais s'il est parti ni si le versement est annulé", () => {
    expect(UNSENT_AFTER_HOURS).toBe(24);
    expect(receiptUnsent(entry(), new Date("2026-12-01T20:00:00Z"))).toBe(false); // 12 h
    expect(receiptUnsent(entry(), new Date("2026-12-02T08:00:00Z"))).toBe(true); // 24 h pile
    expect(receiptUnsent(entry({ receiptSentAt: "2026-12-01T09:00:00Z" }), new Date("2026-12-09T00:00:00Z"))).toBe(false);
    expect(receiptUnsent(entry({ voidedAt: "2026-12-01T10:00:00Z" }), new Date("2026-12-09T00:00:00Z"))).toBe(false);
    expect(receiptUnsent(entry({ recordedAt: "pas une date" }), new Date())).toBe(false);
  });
  it("décrit le versement avec son numéro de reçu, son montant et son objet", () => {
    expect(describeEntry({ ref: "agency_5", fullName: "Exemple", entry: entry() })).toBe("n°2 (REC-2026-0002) · 30 000 XAF · complément des frais d'ouverture");
    expect(describeEntry({ ref: "agency_5", fullName: "Exemple", entry: entry({ purpose: "Traduction", receiptNumber: undefined }) })).toBe("n°2 · 30 000 XAF · Traduction");
  });
  it("les deux sections sont dans « À faire aujourd'hui », lecture seule, sans envoi automatique", () => {
    const center = read("server/services/pilotageCenter.ts");
    expect(center).toContain('key: "refund_unspecified"');
    expect(center).toContain('key: "receipts_unsent"');
    expect(read("server/services/ledgerFollowUps.ts")).not.toMatch(/\.insert\(|\.update\(|\.delete\(|sendEmail|sendWhatsApp/);
  });
});
