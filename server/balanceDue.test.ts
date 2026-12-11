import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { balanceDueSentence, daysBetween, doualaToday, dueDateError, planBalanceReminder } from "../shared/balanceDue";
import { buildBalanceReminderEmail } from "./services/paymentLedger";
import { parseLedgerKey } from "./scheduled/balanceDueReminders";

const advance = { status: "advance" as const, balance: 50_000, autoReminders: true, sent: [] as Array<{ step: any; dueDate: string | null }> };

describe("échéance du solde et relances automatiques", () => {
  it("dates : jour de Yaoundé, écarts, contrôle de saisie", () => {
    expect(doualaToday(new Date("2026-12-11T23:30:00Z"))).toBe("2026-12-12");
    expect(daysBetween("2026-12-11", "2026-12-14")).toBe(3);
    expect(dueDateError("2026-12-20", "2026-12-11")).toBeNull();
    expect(dueDateError("2026-12-01", "2026-12-11")).toContain("passé");
    expect(dueDateError("2026-02-30", "2026-01-01")).toContain("invalide");
    expect(dueDateError("2030-01-01", "2026-12-11")).toContain("lointaine");
    expect(dueDateError(null, "2026-12-11")).toBeNull();
  });

  it("aucune relance sans échéance, si soldé, sans total ou si l'agent les a coupées", () => {
    expect(planBalanceReminder({ ...advance, dueDate: null, today: "2026-12-11" })).toBeNull();
    expect(planBalanceReminder({ ...advance, status: "settled", balance: 0, dueDate: "2026-12-11", today: "2026-12-11" })).toBeNull();
    expect(planBalanceReminder({ ...advance, status: "no_target", dueDate: "2026-12-11", today: "2026-12-11" })).toBeNull();
    expect(planBalanceReminder({ ...advance, autoReminders: false, dueDate: "2026-12-11", today: "2026-12-11" })).toBeNull();
  });

  it("étapes J-3, J, J+7, J+14 ; une seule fois par échéance ; plus rien après 30 jours de retard", () => {
    const due = "2026-12-20";
    expect(planBalanceReminder({ ...advance, dueDate: due, today: "2026-12-16" })).toBeNull();
    expect(planBalanceReminder({ ...advance, dueDate: due, today: "2026-12-17" })?.step).toBe("j-3");
    expect(planBalanceReminder({ ...advance, dueDate: due, today: "2026-12-18", sent: [{ step: "j-3", dueDate: due }] })).toBeNull();
    expect(planBalanceReminder({ ...advance, dueDate: due, today: "2026-12-20", sent: [{ step: "j-3", dueDate: due }] })?.step).toBe("j0");
    expect(planBalanceReminder({ ...advance, dueDate: due, today: "2026-12-27" })?.step).toBe("j+7");
    expect(planBalanceReminder({ ...advance, dueDate: due, today: "2027-01-03" })?.step).toBe("j+14");
    expect(planBalanceReminder({ ...advance, dueDate: due, today: "2027-01-25" })).toBeNull();
    // Nouvelle échéance : nouveau cycle, les étapes de l'ancienne date ne comptent plus.
    expect(planBalanceReminder({ ...advance, dueDate: "2027-01-10", today: "2027-01-07", sent: [{ step: "j-3", dueDate: due }] })?.step).toBe("j-3");
  });

  it("phrase d'échéance et e-mail : montant restant, date, ton adapté au retard", () => {
    expect(balanceDueSentence({ dueDate: "2026-12-20", balance: 50_000, today: "2026-12-11" })).toBe("Échéance du solde : 20 décembre 2026.");
    expect(balanceDueSentence({ dueDate: "2026-12-20", balance: 50_000, today: "2026-12-27" })).toContain("dépassée depuis 7 jours");
    expect(balanceDueSentence({ dueDate: "2026-12-20", balance: 0, today: "2026-12-27" })).toBe("");
    const summary = { currency: "XAF", initialAmount: 100_000, complementsTotal: 0, totalPaid: 100_000, targetTotal: 150_000, balance: 50_000, status: "advance" as const, activeEntries: [] };
    const late = buildBalanceReminderEmail({ fullName: "Aïcha <b>", dossierNumber: "3M-2026-0012", summary, dueDate: "2026-12-20", step: "j+7", today: "2026-12-27" });
    expect(late.subject).toBe("Solde en attente de règlement — Dossier 3M-2026-0012");
    expect(late.html).toContain("reste à payer : 50 000 XAF");
    expect(late.html).toContain("preuve de paiement");
    expect(late.html).toContain("Aïcha &lt;b&gt;");
    const before = buildBalanceReminderEmail({ fullName: "A", dossierNumber: "D", summary, dueDate: "2026-12-20", step: "j-3", today: "2026-12-17" });
    expect(before.subject).toContain("dans 3 jours");
    expect(before.html).not.toContain("preuve de paiement");
  });

  it("clé de suivi des versements", () => {
    expect(parseLedgerKey("payment_ledger:online:42")).toEqual({ source: "online", id: 42 });
    expect(parseLedgerKey("payment_ledger:agency:7")).toEqual({ source: "agency", id: 7 });
    expect(parseLedgerKey("receipt_draft:online:42")).toBeNull();
  });

  it("branchements : tâche quotidienne, écran du suivi, « Mes reçus »", () => {
    const read = (path: string) => readFileSync(resolve(import.meta.dirname, "..", path), "utf8");
    expect(read("server/scheduled/documentReminderJob.ts")).toContain("runBalanceDueReminders(db, { dryRun })");
    expect(read("client/src/components/AdminPaymentLedgerPanel.tsx")).toContain('data-testid="ledger-due-date"');
    expect(read("client/src/components/ClientReceipts.tsx")).toContain('data-testid="client-balance"');
    expect(read("server/routers/adminPaymentLedger.ts")).toContain("setDueDate:");
  });
});
