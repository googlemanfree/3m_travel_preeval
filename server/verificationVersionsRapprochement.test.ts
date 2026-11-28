import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildProtocolOneRichText } from "../shared/agreementProtocolCountryTemplates";
import { isVerificationCode, maskDossierNumber, maskName, normalizeVerificationCode, verificationUrl, verificationView, type VerificationRecord } from "../shared/documentVerification";
import { reconcilePayments, summarizeAnomalies, type PaidApplicationRow, type TransactionRow } from "../shared/paymentReconciliation";
import { sameReceipt, type ReceiptDraft } from "./services/documentDrafts";
import { buildPaymentReceiptEmailHtml } from "./utils/paymentReceipt";
import { buildPaymentPackageEmail } from "./services/paymentPackageEmail";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

describe("vérification d'authenticité des documents", () => {
  it("accepte le format 3MV-XXXX-XXXX (sans caractères ambigus) et normalise la saisie", () => {
    expect(isVerificationCode("3MV-K7P2-9QWX")).toBe(true);
    expect(isVerificationCode("3mv-k7p2-9qwx")).toBe(true);
    expect(isVerificationCode("K7P2 9QWX")).toBe(true);
    expect(normalizeVerificationCode(" k7p2_9qwx ")).toBe("3MV-K7P2-9QWX");
    for (const bad of ["3MV-K7P2", "3MV-O0I1-LLLL", "hello", "", "3MV-K7P2-9QWXY"]) expect(isVerificationCode(bad)).toBe(false);
  });
  it("masque le nom et le numéro de dossier : aucune coordonnée n'est révélée", () => {
    expect(maskName("Aïcha Test")).toBe("A*** T***");
    expect(maskName("Amassosso Eugénie Laure")).toBe("A*** E*** L***");
    expect(maskDossierNumber("3M-2026-00042")).toBe("3M-2026-•••42");
    expect(maskDossierNumber("3M")).toBe("•••");
  });
  it("la vue publique ne contient ni e-mail ni nom complet ; le montant n'apparaît que sur les reçus", () => {
    const record: VerificationRecord = { code: "3MV-K7P2-9QWX", kind: "receipt", dossierNumber: "3M-2026-00042", holderName: "Aïcha Test", issuedAt: "2026-11-28T10:00:00.000Z", amount: 65000, currency: "XAF" };
    const view = verificationView(record);
    expect(JSON.stringify(view)).not.toContain("Aïcha");
    expect(view.holder).toBe("A*** T***");
    expect(view.amount).toEqual({ value: 65000, currency: "XAF" });
    expect(verificationView({ ...record, kind: "protocol" }).amount).toBeNull();
    expect(verificationView({ ...record, revokedAt: "2026-11-29T00:00:00.000Z" }).revoked).toBe(true);
    expect(verificationUrl("https://www.3mtravelagency.com/", "3MV-K7P2-9QWX")).toBe("https://www.3mtravelagency.com/verifier-document?code=3MV-K7P2-9QWX");
  });
  it("le code est émis à chaque envoi : reçu, protocole, reçu complémentaire, exemplaire signé ; l'e-mail le mentionne", () => {
    expect(read("./services/paymentPackage.ts")).toContain('kind: "receipt"');
    expect(read("./services/paymentPackage.ts")).toContain('kind: "protocol"');
    expect(read("./services/paymentLedger.ts")).toContain('kind: "receipt_complement"');
    expect(read("./routers/candidate.ts")).toContain('kind: "protocol_signed"');
    const html = buildPaymentReceiptEmailHtml({
      dossierNumber: "3M-2026-00042", fullName: "A", email: "a@x.test", amount: 1000, currency: "XAF", paymentDate: new Date(), paymentMethod: "OM", validatedBy: "c",
      verification: { code: "3MV-K7P2-9QWX", url: "https://x.test/verifier-document?code=3MV-K7P2-9QWX", qrDataUri: "data:image/png;base64,AAAA" },
    });
    expect(html).toContain("3MV-K7P2-9QWX");
  });
  it("la page publique et le routeur limité existent", () => {
    expect(read("../client/src/App.tsx")).toContain('/verifier-document');
    expect(read("../client/src/pages/VerifierDocument.tsx")).toContain("verify-document-valid");
    expect(read("./routers/documentVerification.ts")).toContain("TOO_MANY_REQUESTS");
    expect(read("./routers.ts")).toContain("documentVerification: documentVerificationRouter");
  });
  it("l'exemplaire signé reproduit le texte réellement envoyé (protocole modifié par l'administrateur)", () => {
    const source = read("./routers/candidate.ts");
    expect(source.match(/readSentProtocol\(db, \{ source: "(?:online|agency)"/g)?.length).toBe(2);
    expect(source).toContain("sentProtocol?.content ??");
  });
});

describe("historique des versions et reçu rectificatif", () => {
  const draft: ReceiptDraft = { amount: 65000, currency: "XAF", paymentDate: "2026-11-01T10:00:00.000Z", paymentMethod: "OM", paymentReference: null, paymentNature: null, balanceDue: null, updatedAt: "a", updatedBy: "x" };
  it("deux versions identiques pour le candidat ne créent pas d'historique ; un changement de montant ou de nature oui", () => {
    expect(sameReceipt(draft, { ...draft, updatedAt: "b", updatedBy: "y", amountReason: "r" })).toBe(true);
    expect(sameReceipt(draft, { ...draft, amount: 70000 })).toBe(false);
    expect(sameReceipt(draft, { ...draft, paymentNature: "avance" })).toBe(false);
  });
  it("les enregistrements conservent la version remplacée", () => {
    const source = read("./services/documentDrafts.ts");
    expect(source).toContain("pushHistory<ReceiptVersion>");
    expect(source).toContain("pushHistory<ProtocolVersion>");
    expect(read("../client/src/components/AdminDocumentVersions.tsx")).toContain("Recharger");
  });
  it("le reçu rectificatif annule et remplace, avec son propre objet d'e-mail", () => {
    const html = buildPaymentReceiptEmailHtml({
      dossierNumber: "3M-2026-00042", fullName: "A", email: "a@x.test", amount: 1000, currency: "XAF", paymentDate: new Date(), paymentMethod: "OM", validatedBy: "c",
      rectification: { number: 1, replacesSentAt: new Date("2026-11-10T10:00:00.000Z") },
    });
    expect(html).toContain("Reçu rectificatif n°1");
    expect(html).toContain("annule et remplace");
    const mail = buildPaymentPackageEmail({ fullName: "A", dossierNumber: "3M-2026-00042", amountLabel: "1 000 XAF", siteUrl: "https://x.test", receiptFileName: "r.pdf", protocolFileName: "p.pdf", rectificationNumber: 2 });
    expect(mail.subject).toContain("Reçu rectificatif n°2");
    expect(buildPaymentPackageEmail({ fullName: "A", dossierNumber: "3M-2026-00042", amountLabel: "1 000 XAF", siteUrl: "https://x.test", receiptFileName: "r.pdf", protocolFileName: "p.pdf" }).subject).toContain("Reçu de paiement");
    expect(read("./services/paymentPackage.ts")).toContain("new Date(draft.updatedAt) > lastSent");
  });
});

describe("rapprochement des paiements", () => {
  const now = new Date("2026-11-28T12:00:00.000Z");
  const ok: PaidApplicationRow = { id: 1, dossierNumber: "3M-2026-00001", fullName: "A", email: "a@x.test", paymentStatus: "SUCCESS", paymentValidatedAt: "2026-11-20T10:00:00.000Z", paymentExpectedAmount: 65000, paymentConfirmedAmount: 65000, receiptApproved: true, packageSentAt: "2026-11-20T10:05:00.000Z" };
  it("un dossier en règle ne produit aucun écart", () => expect(reconcilePayments([ok], [], now)).toEqual([]));
  it("repère référence provisoire, non validé, non envoyé, reçu non approuvé, montant différent, trop-perçu", () => {
    const rows: PaidApplicationRow[] = [
      { ...ok, id: 2, dossierNumber: "COMPTE-00002", email: "b@x.test" },
      { ...ok, id: 3, dossierNumber: "3M-2026-00003", email: "c@x.test", paymentValidatedAt: null },
      { ...ok, id: 4, dossierNumber: "3M-2026-00004", email: "d@x.test", packageSentAt: null },
      { ...ok, id: 5, dossierNumber: "3M-2026-00005", email: "e@x.test", receiptApproved: false },
      { ...ok, id: 6, dossierNumber: "3M-2026-00006", email: "f@x.test", paymentConfirmedAmount: 50000 },
      { ...ok, id: 7, dossierNumber: "3M-2026-00007", email: "g@x.test", ledgerStatus: "overpaid" },
    ];
    const kinds = Object.fromEntries(reconcilePayments(rows, [], now).map((a) => [a.id, a.kind]));
    expect(kinds).toEqual({ 2: "provisional_reference", 3: "paid_without_validation", 4: "paid_not_sent", 5: "paid_without_receipt", 6: "amount_differs", 7: "ledger_overpaid" });
  });
  it("un paiement validé il y a moins d'une heure n'est pas encore signalé « non envoyé »", () => {
    expect(reconcilePayments([{ ...ok, packageSentAt: null, paymentValidatedAt: "2026-11-28T11:30:00.000Z" }], [], now)).toEqual([]);
  });
  it("transaction réussie sans dossier payé : urgent ; rattachée par numéro ou par e-mail : rien", () => {
    const tx = (extra: Partial<TransactionRow>): TransactionRow => ({ id: 9, dossierNumber: "3M-2026-09999", candidateEmail: "z@x.test", amount: 65000, status: "success", reference: "CP-1", ...extra });
    expect(reconcilePayments([ok], [tx({})], now)[0]).toMatchObject({ kind: "transaction_without_payment", severity: "high" });
    expect(reconcilePayments([ok], [tx({ dossierNumber: "3m-2026-00001" })], now)).toEqual([]);
    expect(reconcilePayments([ok], [tx({ dossierNumber: null, candidateEmail: "A@x.test" })], now)).toEqual([]);
    expect(reconcilePayments([ok], [tx({ status: "failed" })], now)).toEqual([]);
  });
  it("trie par gravité et résume", () => {
    const list = reconcilePayments([{ ...ok, id: 6, paymentConfirmedAmount: 1 }, { ...ok, id: 2, dossierNumber: "COMPTE-00002", email: "b@x.test" }], [], now);
    expect(list.map((a) => a.severity)).toEqual(["high", "low"]);
    expect(summarizeAnomalies(list)).toEqual({ total: 2, high: 1, medium: 0, low: 1 });
  });
  it("branché : routeur lecture seule et panneau dans la liste", () => {
    expect(read("./routers/adminPaymentLedger.ts")).toContain("loadPaymentReconciliation");
    expect(read("../client/src/components/AdminContractsReceiptsDesk.tsx")).toContain("AdminPaymentReconciliationPanel");
    const service = read("./services/paymentReconciliation.ts");
    expect(service).not.toMatch(/\.(insert|update|delete)\(/);
  });
});

describe("le protocole garde son QR code hors du texte contractuel", () => {
  it("le texte du protocole ne dépend pas du code de vérification", () => {
    const vars: any = { clientNomComplet: "A", dossierRef: "3M-2026-00042", destinationProjet: "Canada", modePaiement: "OM", dateHeurePaiement: "x", conseillerEmail: "c@x", empreinteSha: "a", clientIpAddress: "-", dateDuJour: "x" };
    expect(buildProtocolOneRichText(vars, "Canada", "Canada RP")).not.toContain("3MV-");
  });
});
