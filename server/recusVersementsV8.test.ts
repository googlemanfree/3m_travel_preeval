import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { buildLedgerReceiptWhatsApp } from "../shared/paymentLedger";
import { whatsappLink } from "../shared/candidateRelance";

const read = (path: string) => readFileSync(resolve(__dirname, "..", path), "utf8");

describe("autre reçu de versement : mêmes options que le reçu d'ouverture", () => {
  it("le message WhatsApp confirme le paiement sans solde ni total", () => {
    const message = buildLedgerReceiptWhatsApp({ fullName: "Awa Ndiaye", amount: 25000, currency: "XAF", purpose: "Frais de traduction des diplômes", number: 3, dossierNumber: "3M-AGN-0005" });
    expect(message).toContain("Bonjour Awa Ndiaye,");
    expect(message).toContain("25 000 XAF");
    expect(message).toContain("« Frais de traduction des diplômes »");
    expect(message).toContain("dossier 3M-AGN-0005, reçu n°3");
    expect(message).not.toMatch(/solde|reste à payer|total/i);
  });
  it("sans objet ni nom : message correct, sans trou", () => {
    const message = buildLedgerReceiptWhatsApp({ fullName: " ", amount: 10000, currency: "XAF", number: 1, dossierNumber: "D1" });
    expect(message.startsWith("Bonjour,")).toBe(true);
    expect(message).not.toContain("« ");
    expect(message).not.toContain("undefined");
  });
  it("le lien WhatsApp n'existe que si le numéro est exploitable", () => {
    expect(whatsappLink("+237 6 98 10 48 32", "x")).toContain("https://wa.me/237698104832");
    expect(whatsappLink("", "x")).toBeNull();
    expect(whatsappLink(null, "x")).toBeNull();
  });
  it("service : A5 caisse avec le gabarit du reçu d'ouverture, tracé au journal des paiements", () => {
    const service = read("server/services/paymentLedger.ts");
    expect(service).toMatch(/export async function generateEntryReceiptA5Html/);
    expect(service).toMatch(/generateReceiptA5HTML\(\{/);
    expect(service).toMatch(/ledger_receipt_a5_printed/);
    expect(service).toMatch(/pdf: false/);
  });
  it("un paiement d'un autre objet n'attend pas la confirmation des frais d'ouverture, un paiement d'ouverture si", () => {
    expect(read("server/services/paymentLedger.ts")).toMatch(/if \(!input\.purpose\?\.trim\(\)\) requireConfirmed\(dossier\);/);
  });
  it("routeur : reçu A5 par versement, numéro WhatsApp exposé à l'administration seulement", () => {
    const router = read("server/routers/adminPaymentLedger.ts");
    expect(router).toMatch(/receiptA5: publicProcedure/);
    expect(router).toMatch(/await requireAdminTreatmentSession\(cookie, input\.sessionToken\)/);
    expect(router).toMatch(/whatsapp: dossier\.whatsapp \|\| null/);
  });
  it("écran : A5 et WhatsApp par versement, formulaire ouvert même si les frais d'ouverture ne sont pas confirmés", () => {
    const panel = read("client/src/components/AdminPaymentLedgerPanel.tsx");
    expect(panel).toMatch(/ledger-a5-\$\{entry\.number\}/);
    expect(panel).toMatch(/ledger-whatsapp-\$\{entry\.number\}/);
    expect(panel).toMatch(/ledger-unconfirmed-note/);
    expect(panel).toMatch(/defaultOtherPurpose/);
    expect(panel).not.toMatch(/seront possibles ensuite/);
    // Pas de « total déjà versé » trompeur tant que les frais d'ouverture ne sont pas confirmés.
    expect(panel).toMatch(/\{data\.paymentConfirmed && \(\s*<div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm" data-testid="ledger-summary">/);
  });
  it("la fiche dossier propose ce reçu dans l'onglet Paiements, à côté du reçu d'ouverture", () => {
    const workspace = read("client/src/components/Candidate360Workspace.tsx");
    expect(workspace).toMatch(/candidate360-other-receipts/);
    expect(workspace).toMatch(/<AdminPaymentLedgerPanel sessionToken=\{sessionToken\} candidateId=\{candidate\.id\} defaultOtherPurpose \/>/);
  });
});
