import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CANCEL_REASON_MIN, cancellationError, refundSentence } from "../shared/paymentCancellation";
import { buildClosing, closingError, closingKey } from "../shared/cashClosing";
import { checkReceiptSeries } from "../shared/receiptSeriesCheck";
import { buildCashJournal, type CashLine } from "../shared/cashJournal";

const read = (path: string) => readFileSync(path, "utf8");
const line = (over: Partial<CashLine>): CashLine => ({ key: "k", at: "2026-12-01T10:00:00.000Z", receiptNumber: "REC-2026-0001", fullName: "Client Exemple", dossier: "D1", kind: "opening", label: "Frais d'ouverture", method: "Espèces", amount: 50_000, currency: "XAF", agent: "Agent", ...over });

describe("annulation et remboursement d'un paiement", () => {
  it("exige un motif ; un remboursement a un montant positif, plafonné au montant payé, avec son mode", () => {
    expect(cancellationError("1234567", null, 50_000)).toContain(String(CANCEL_REASON_MIN)); // 7 caractères : refusé
    expect(cancellationError("12345678", null, 50_000)).toBeNull(); // 8 caractères : accepté
    expect(cancellationError("court", null, 50_000)).toMatch(/motif/i);
    expect(cancellationError("saisie en double", null, 50_000)).toBeNull();
    expect(cancellationError("saisie en double", { amount: 0, method: "Espèces" }, 50_000)).toMatch(/supérieur à zéro/);
    expect(cancellationError("saisie en double", { amount: 60_000, method: "Espèces" }, 50_000)).toMatch(/dépasser/);
    expect(cancellationError("saisie en double", { amount: 20_000, method: " " }, 50_000)).toMatch(/comment l'argent/);
    expect(cancellationError("saisie en double", { amount: 50_000, method: "Mobile Money" }, 50_000)).toBeNull();
  });
  it("le journal compte un remboursement comme une ligne négative, déduite des totaux et des espèces", () => {
    const journal = buildCashJournal([line({ key: "a" }), line({ key: "b", kind: "refund", label: "Remboursement", amount: -20_000, at: "2026-12-01T15:00:00.000Z" })]);
    const total = journal.totals[0];
    expect(total.total).toBe(30_000);
    expect(total.cash).toBe(30_000);
    expect(total.refunded).toBe(20_000);
    expect(total.count).toBe(1); // le remboursement n'est pas un reçu de plus
  });
  it("la phrase de remboursement donne montant, mode et date, sans espace insécable cassé", () => {
    const phrase = refundSentence({ amount: 20_000, method: "Espèces", reference: null, at: "2026-12-01T15:00:00.000Z" }, "XAF");
    expect(phrase).toContain("20 000 XAF");
    expect(phrase).toContain("(Espèces)");
    expect(phrase).toMatch(/01\/12\/2026/);
  });
});

describe("clôture de caisse", () => {
  const base = { date: "2026-12-01", currency: "XAF", expectedCash: 30_000, counted: 30_000, receiptCount: 3 };
  it("caisse juste : aucune justification ; écart : motif obligatoire", () => {
    expect(closingError(base, "2026-12-01")).toBeNull();
    expect(closingError({ ...base, counted: 29_000 }, "2026-12-01")).toMatch(/écart de -1000 XAF/);
    expect(closingError({ ...base, counted: 29_000, note: "pièce de 1000 donnée en monnaie" }, "2026-12-01")).toBeNull();
    expect(closingError({ ...base, counted: 31_500, note: "court" }, "2026-12-01")).toMatch(/\+1500/);
  });
  it("refuse un jour futur, une date illisible ou une saisie négative", () => {
    expect(closingError(base, "2026-11-30")).toMatch(/pas encore eu lieu/);
    expect(closingError({ ...base, date: "01/12/2026" }, "2026-12-01")).toMatch(/Date/);
    expect(closingError({ ...base, counted: -5 }, "2026-12-01")).toMatch(/comptées/);
  });
  it("enregistre qui, quand, attendu, compté et écart ; la clé est unique par jour et par devise", () => {
    const closing = buildClosing({ ...base, counted: 29_000, note: " pièce de 1000 donnée en monnaie " }, "agent@3m.test", new Date("2026-12-01T18:00:00Z"));
    expect(closing).toMatchObject({ date: "2026-12-01", expectedCash: 30_000, counted: 29_000, difference: -1000, closedBy: "agent@3m.test", note: "pièce de 1000 donnée en monnaie", receiptCount: 3 });
    expect(closingKey("2026-12-01", "XAF")).toBe("cash_close:2026-12-01:XAF");
    expect(closingKey("2026-12-01", "EUR")).not.toBe(closingKey("2026-12-01", "XAF"));
  });
});

describe("contrôle de la série des reçus", () => {
  it("série continue : aucun trou", () => {
    expect(checkReceiptSeries(2026, [1, 2, 3, 4])).toMatchObject({ status: "ok", claimed: 4, last: 4, missing: [] });
  });
  it("signale les numéros jamais attribués entre le premier et le dernier", () => {
    const report = checkReceiptSeries(2026, [1, 2, 5, 6, 9], 1);
    expect(report.status).toBe("gaps");
    expect(report.missing).toEqual(["REC-2026-0003", "REC-2026-0004", "REC-2026-0007", "REC-2026-0008"]);
    expect(report.retired).toBe(1);
  });
  it("année sans reçu : état « vide », doublons et valeurs illisibles ignorés", () => {
    expect(checkReceiptSeries(2027, []).status).toBe("empty");
    expect(checkReceiptSeries(2026, [1, 1, 2, Number.NaN, -3, 0]).claimed).toBe(2);
  });
});

describe("branchement : routeur, services et panneau", () => {
  it("les procédures de clôture et de contrôle exigent la session admin et n'envoient rien", () => {
    const router = read("server/routers/adminCandidateManagement.ts");
    for (const name of ["cashClosings", "closeCashDay", "receiptSeries"]) {
      const start = router.indexOf(`  ${name}: publicProcedure`);
      expect(start).toBeGreaterThan(0);
      expect(router.slice(start, start + 1200)).toContain("requireAdminSessionFromCookie");
    }
    const service = read("server/services/cashClosings.ts");
    expect(service).toContain("isDuplicate");
    expect(service).not.toMatch(/sendEmail|sendWhatsApp|notifyAdmins/);
  });
  it("le panneau affiche clôture et contrôle de série, et ne propose plus de bouton quand la journée est clôturée", () => {
    const panel = read("client/src/components/CashJournalPanel.tsx");
    expect(panel).toContain('data-testid="cash-closing"');
    expect(panel).toContain('data-testid="cash-closed"');
    expect(panel).toContain('data-testid="receipt-series-result"');
    expect(panel.indexOf("closedToday ? (")).toBeLessThan(panel.indexOf('data-testid="cash-close-submit"'));
  });
});
