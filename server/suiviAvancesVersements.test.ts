import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { EMPTY_LEDGER, addPaymentError, ledgerSentence, summarizeLedger, targetTotalError, type Ledger, type LedgerEntry } from "../shared/paymentLedger";
import { buildPaymentReceiptEmailHtml } from "./utils/paymentReceipt";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const entry = (number: number, amount: number, extra: Partial<LedgerEntry> = {}): LedgerEntry => ({
  id: `e${number}`, number, amount, currency: "XAF", paymentDate: "2026-11-01T10:00:00.000Z", method: "Mobile Money", reference: null, note: null,
  recordedBy: "admin@x", recordedAt: "2026-11-01T10:00:00.000Z", receiptSentAt: null, ...extra,
});
const ledger = (entries: LedgerEntry[], targetTotal: number | null = null): Ledger => ({ ...EMPTY_LEDGER, targetTotal, entries });

describe("suivi des versements : calcul du solde", () => {
  it("avance : premier reçu + compléments, reste à payer", () => {
    const summary = summarizeLedger({ ledger: ledger([entry(1, 50000)], 150000), initialAmount: 65000, currency: "XAF" });
    expect(summary.totalPaid).toBe(115000);
    expect(summary.balance).toBe(35000);
    expect(summary.status).toBe("advance");
    expect(ledgerSentence(summary)).toContain("reste à payer : 35 000 XAF");
  });
  it("soldé quand le cumul atteint le total convenu", () => {
    const summary = summarizeLedger({ ledger: ledger([entry(1, 85000)], 150000), initialAmount: 65000, currency: "XAF" });
    expect(summary.status).toBe("settled");
    expect(summary.balance).toBe(0);
    expect(ledgerSentence(summary)).toContain("soldé");
  });
  it("total déduit de l'avance indiquée sur le reçu quand aucun total n'est fixé", () => {
    const summary = summarizeLedger({ ledger: ledger([]), initialAmount: 65000, currency: "XAF", draftTarget: 150000 });
    expect(summary.targetTotal).toBe(150000);
    expect(summary.balance).toBe(85000);
  });
  it("sans total convenu : on affiche ce qui est versé, sans inventer de solde", () => {
    const summary = summarizeLedger({ ledger: ledger([entry(1, 10000)]), initialAmount: 65000, currency: "XAF" });
    expect(summary.status).toBe("no_target");
    expect(summary.balance).toBe(0);
    expect(ledgerSentence(summary)).toBe("Total déjà versé : 75 000 XAF.");
  });
  it("un versement annulé ne compte plus mais reste dans l'historique", () => {
    const entries = [entry(1, 50000, { voidedAt: "2026-11-02T00:00:00.000Z", voidReason: "erreur de saisie" }), entry(2, 20000)];
    const summary = summarizeLedger({ ledger: ledger(entries, 150000), initialAmount: 65000, currency: "XAF" });
    expect(summary.complementsTotal).toBe(20000);
    expect(summary.balance).toBe(65000);
    expect(entries).toHaveLength(2);
  });
});

describe("suivi des versements : contrôles", () => {
  const summary = summarizeLedger({ ledger: ledger([], 150000), initialAmount: 65000, currency: "XAF" });
  const ok = { amount: 20000, currency: "XAF", paymentDate: "2026-11-02T10:00:00.000Z", method: "Mobile Money" };
  const now = new Date("2026-11-28T10:00:00.000Z");
  it("accepte un versement valide", () => expect(addPaymentError(ok, summary, now)).toBeNull());
  it("refuse montant nul, devise différente, date future, mode vide", () => {
    expect(addPaymentError({ ...ok, amount: 0 }, summary, now)).toMatch(/supérieur à zéro/);
    expect(addPaymentError({ ...ok, currency: "EUR" }, summary, now)).toMatch(/aucune conversion/);
    expect(addPaymentError({ ...ok, paymentDate: "2027-01-01T00:00:00.000Z" }, summary, now)).toMatch(/futur/);
    expect(addPaymentError({ ...ok, method: " " }, summary, now)).toMatch(/mode de paiement/);
  });
  it("refuse un versement qui dépasse le total convenu", () => {
    expect(addPaymentError({ ...ok, amount: 90000 }, summary, now)).toMatch(/dépasse le total convenu : il reste 85 000 XAF/);
  });
  it("le total convenu ne peut pas être inférieur à ce qui est déjà payé", () => {
    expect(targetTotalError(50000, summary)).toMatch(/inférieur à ce qui est déjà payé/);
    expect(targetTotalError(200000, summary)).toBeNull();
    expect(targetTotalError(null, summary)).toBeNull();
  });
});

describe("reçu complémentaire et écrans", () => {
  it("l'e-mail du reçu complémentaire porte le numéro et la situation du règlement", () => {
    const html = buildPaymentReceiptEmailHtml({
      dossierNumber: "3M-2026-00042", fullName: "A", email: "a@x.test", amount: 20000, currency: "XAF", paymentDate: new Date(), paymentMethod: "OM",
      validatedBy: "c", destination: "Canada", visaType: "Canada RP", complement: { number: 2, situation: "Total versé : 85 000 XAF sur 150 000 XAF — reste à payer : 65 000 XAF." },
    });
    expect(html).toContain("Versement complémentaire n°2");
    expect(html).toContain("reste à payer : 65 000 XAF");
  });
  it("l'éditeur a un onglet Versements et la liste affiche le solde des avances", () => {
    expect(read("../client/src/components/AdminReceiptProtocolEditor.tsx")).toContain('data-testid="editor-tab-ledger"');
    expect(read("../client/src/components/AdminPaymentLedgerPanel.tsx")).toContain('data-testid="ledger-add"');
    expect(read("../client/src/components/AdminContractsReceiptsDesk.tsx")).toContain("row-balance-");
    expect(read("./routers/adminCandidateManagement.ts")).toContain("loadBalancesFor");
    expect(read("./routers.ts")).toContain("adminPaymentLedger: adminPaymentLedgerRouter");
  });
  it("chaque action du suivi est inscrite au journal des paiements", () => {
    const service = read("./services/paymentLedger.ts");
    for (const action of ["ledger_target_set", "ledger_payment_added", "ledger_payment_voided", "ledger_balance_reminder"]) expect(service).toContain(action);
  });
});
