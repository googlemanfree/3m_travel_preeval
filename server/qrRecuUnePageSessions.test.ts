import { readFileSync } from "node:fs";
import QRCode from "qrcode";
import { describe, expect, it } from "vitest";
import { EMPTY_LEDGER, addPaymentError, summarizeLedger, type LedgerEntry } from "../shared/paymentLedger";
import { VERIFIABLE_LABELS } from "../shared/documentVerification";
import { buildPaymentReceiptEmailHtml, buildPaymentReceiptPdf } from "./utils/paymentReceipt";
import { PREVIEW_VERIFICATION } from "./utils/pdfVerification";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
/** Nombre de pages d'un PDF jsPDF : objets « /Type /Page » (hors « /Pages »). */
const pageCount = (bytes: Buffer) => (bytes.toString("latin1").match(/\/Type\s*\/Page(?![a-z])/g) ?? []).length;

const base = {
  dossierNumber: "3M-2026-00042", fullName: "Aïcha Test", email: "a@x.test", amount: 65000, currency: "XAF", paymentDate: new Date("2026-11-20T10:00:00Z"),
  paymentMethod: "Mobile Money", validatedBy: "c@x", destination: "Canada", visaType: "Canada RP", paymentNature: "avance" as const, balanceDue: 85000,
  receiptApprovedAt: new Date("2026-11-20T11:00:00Z"), receiptSignatureLabel: "Admin 3M", receiptSignatureHash: "a".repeat(64),
};

describe("le reçu tient sur UNE page, QR code visible", () => {
  it("toutes les variantes (RP avec avance, travail, complément, rectificatif, autre objet, aperçu, sans QR) = 1 page", async () => {
    const qr = await QRCode.toDataURL("https://www.3mtravelagency.com/verifier-document?code=3MV-K7P2-9QWX", { margin: 1, width: 240 });
    const verification = { code: "3MV-K7P2-9QWX", url: "https://x", qrDataUri: qr };
    const variants: Array<[string, Parameters<typeof buildPaymentReceiptPdf>[0]]> = [
      ["rp avance", { ...base, verification }],
      ["travail", { ...base, destination: "Luxembourg", visaType: "Travail", paymentNature: null, verification }],
      ["études", { ...base, destination: "France", visaType: "Études", paymentNature: "total", verification }],
      ["complément", { ...base, verification, complement: { number: 3, situation: "Total versé : 115 000 XAF sur 150 000 XAF — reste à payer : 35 000 XAF." } }],
      ["rectificatif", { ...base, verification, rectification: { number: 2, replacesSentAt: new Date("2026-11-10T00:00:00Z") } }],
      ["autre objet", { ...base, verification, complement: { number: 4, situation: "Montant reçu : 25 000 XAF.", purpose: "Frais de traduction des diplômes" } }],
      ["aperçu", { ...base, verification: PREVIEW_VERIFICATION }],
      ["sans QR", { ...base }],
    ];
    for (const [name, input] of variants) expect(pageCount(await buildPaymentReceiptPdf(input)), name).toBe(1);
  });
  it("le QR code est dessiné dans le cadre du dossier, en première page (jamais en fin de document)", () => {
    const source = read("./utils/paymentReceipt.ts");
    expect(source).toContain("drawVerificationCorner(pdf, margin + contentWidth - 4, y + 2.5, input.verification, 22)");
    expect(source).toContain("RECEIPT_SCALES");
    expect(source).not.toContain("drawVerificationBlock");
  });
  it("le protocole porte aussi le QR code en première page, avec un titre qui ne chevauche plus la référence", () => {
    const source = read("./agreementProtocolPdfService.ts");
    expect(source).toContain("drawVerificationCorner(doc, 192, layout.firstPageTop - 1");
    expect(source).not.toContain("accompagnement administratif");
  });
  it("tous les chemins d'envoi du reçu et du protocole émettent le code : liste « PDF », reçu en ligne, protocole manuel, A5", () => {
    expect(read("./routers/adminCandidateManagement.ts").match(/tryIssueVerificationCode\(db, \{ kind: "(?:receipt|protocol)"/g)?.length).toBeGreaterThanOrEqual(3);
    expect(read("./routers/application.ts")).toContain('kind: "receipt"');
    expect(read("./receiptA5Service.ts")).toContain("verification?: { code: string; url: string; qrDataUri: string } | null");
    expect(read("./receiptA5Service.ts")).toContain("QR code de vérification");
  });
  it("les aperçus montrent l'emplacement du QR code (généré à l'envoi)", () => {
    expect(read("./routers/adminDocumentDrafts.ts").match(/verification: PREVIEW_VERIFICATION/g)?.length).toBe(2);
  });
  it("le code est réutilisé : le même document porte toujours le même code", () => {
    const service = read("./services/documentVerification.ts");
    expect(service).toContain("doc_verify_ref:");
    expect(service).toContain("ensureVerificationCode");
  });
});

describe("QR code sur les bilans de tous les candidats", () => {
  it("bilan finalisé, bilan automatique et rapport Luxembourg portent le code ; l'aperçu et le brouillon montrent l'emplacement", () => {
    expect(VERIFIABLE_LABELS.bilan).toContain("Bilan d'évaluation");
    const finalPdf = read("./evaluationBilanPdfService.ts");
    expect(finalPdf).toContain('kind: "bilan"');
    expect(finalPdf).toContain("options.preview\n    ? PREVIEW_VERIFICATION");
    expect(finalPdf).toContain("drawVerificationCorner(doc, 192, layout.firstPageTop - 1");
    const auto = read("./services/bilanAuto/reportPdf.ts");
    expect(auto).toContain("drawVerificationCorner(doc, 192");
    expect(auto).toContain("options.draft ? PREVIEW_VERIFICATION : null");
    expect(read("./services/bilanAuto/dbAdapters.ts")).toContain('kind: "bilan"');
    expect(read("./routers/adminBilanAuto.ts")).toContain('kind: "bilan"');
    expect(read("./luxembourgPdfGenerator.ts")).toContain("drawVerificationCorner(doc, right");
    expect(read("./routers/luxembourgEvaluation.ts")).toContain('kind: "bilan"');
  });
});

describe("plusieurs reçus par dossier, générés à la demande", () => {
  const entry = (number: number, amount: number, extra: Partial<LedgerEntry> = {}): LedgerEntry => ({
    id: `e${number}`, number, amount, currency: "XAF", paymentDate: "2026-11-01T10:00:00.000Z", method: "Mobile Money", reference: null, note: null,
    recordedBy: "a@x", recordedAt: "2026-11-01T10:00:00.000Z", receiptSentAt: null, ...extra,
  });
  it("un paiement « autre objet » a son reçu mais ne compte jamais dans le solde des frais d'ouverture", () => {
    const ledger = { ...EMPTY_LEDGER, targetTotal: 150000, entries: [entry(1, 50000), entry(2, 30000, { purpose: "Frais de traduction" })] };
    const summary = summarizeLedger({ ledger, initialAmount: 65000, currency: "XAF" });
    expect(summary.totalPaid).toBe(115000);
    expect(summary.balance).toBe(35000);
    expect(summary.complementsTotal).toBe(50000);
  });
  it("pas de contrôle de dépassement pour un autre objet ; objet trop court refusé", () => {
    const summary = summarizeLedger({ ledger: { ...EMPTY_LEDGER, targetTotal: 100000, entries: [] }, initialAmount: 65000, currency: "XAF" });
    const ok = { amount: 500000, currency: "XAF", paymentDate: "2026-11-02T10:00:00.000Z", method: "Espèces" };
    const now = new Date("2026-11-28T10:00:00.000Z");
    expect(addPaymentError(ok, summary, now)).toMatch(/dépasse le total convenu/);
    expect(addPaymentError({ ...ok, purpose: "Honoraires d'accompagnement" }, summary, now)).toBeNull();
    expect(addPaymentError({ ...ok, purpose: "ab" }, summary, now)).toMatch(/au moins 3 caractères/);
  });
  it("le reçu d'un autre objet décrit CE paiement : ni texte des frais d'ouverture, ni clause de non-remboursement", () => {
    const html = buildPaymentReceiptEmailHtml({ ...base, paymentNature: null, complement: { number: 4, situation: "Montant reçu : 25 000 XAF.", purpose: "Frais de traduction des diplômes" } });
    expect(html).toContain("Reçu de paiement");
    expect(html).toContain("Frais de traduction des diplômes");
    expect(html).not.toContain("non remboursables");
    expect(html).not.toContain("agences de placement");
  });
  it("génération à la demande : PDF téléchargeable sans envoi, bouton dans l'onglet Versements", () => {
    const service = read("./services/paymentLedger.ts");
    expect(service).toContain("generateEntryReceiptPdf");
    expect(read("./routers/adminPaymentLedger.ts")).toContain("receiptPdf: publicProcedure");
    expect(read("../client/src/components/AdminPaymentLedgerPanel.tsx")).toContain("Télécharger le PDF");
    expect(read("../client/src/components/AdminPaymentLedgerPanel.tsx")).toContain('data-testid="ledger-other-purpose"');
  });
});

describe("la session administrateur ne saute plus après 30 secondes", () => {
  it("plusieurs sessions simultanées : un jeton remplacé reste valable jusqu'à son échéance", () => {
    const auth = read("./routers/adminAuth.ts");
    expect(auth).toContain("findKeptSession(db, sessionToken)");
    expect((auth.match(/await keepPreviousPrimary\(db, admin\)/g) ?? []).length).toBe(3);
    expect(read("./routers/adminAuth-password.ts")).toContain("keepPreviousPrimary(db, admin)");
    const service = read("./services/adminSessions.ts");
    expect(service).toContain("MAX_PREVIOUS_SESSIONS = 5");
    expect(service).toContain("sha256");
  });
  it("sécurité : déconnexion d'une session seulement, mais mot de passe changé / réinitialisé ou « déconnecter partout » ferment tout", () => {
    expect(read("./routers/adminAuth.ts")).toContain("revokeKeptSession(db, input.sessionToken)");
    expect(read("./routers/adminAuth.ts").match(/revokeAllKeptSessions\(db, admin\.id\)/g)?.length).toBeGreaterThanOrEqual(2);
    expect(read("./routers/adminPasswordReset.ts").match(/revokeAllKeptSessions\(db, admin\.id\)/g)?.length).toBe(2);
  });
  it("l'écran tente de reprendre la session depuis le cookie avant de déconnecter", () => {
    const main = read("../client/src/main.tsx");
    expect(main).toContain("tryRecoverAdminSession");
    expect(main).toContain("trpcClient.adminAuth.renewSession.mutate");
    expect(main).toContain("recovered || adminSessionRedirecting");
  });
});
