import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, like } from "drizzle-orm";

/** Reçu d'un autre versement sur une vraie base JETABLE (BILAN_AUTO_TEST_DATABASE_URL), --no-file-parallelism. */
const URL = process.env.BILAN_AUTO_TEST_DATABASE_URL;

describe.skipIf(!URL)("autre reçu de versement (vraie base)", () => {
  let db: any, s: any, ledger: any;
  const stamp = String(Date.now()).slice(-8);
  let dossierId = 0;
  const ref = () => ({ source: "agency" as const, id: dossierId });
  const input = (extra: Record<string, unknown> = {}) => ({ amount: 25000, currency: "XAF", paymentDate: new Date().toISOString(), method: "Espèces", sendReceipt: false, ...extra });

  beforeAll(async () => {
    process.env.DATABASE_URL = URL;
    ({ getDb: db } = await import("./db"));
    db = (await db())!;
    s = await import("../drizzle/schema");
    ledger = await import("./services/paymentLedger");
    const result: any = await db.insert(s.agencyDossiers).values({ fullName: `Zr Client ${stamp}`, email: `zr${stamp}@mail.test`, phone: "+237655000002", destination: "Canada", visaType: "etude", createdByAdmin: "a@3m.test", initialPaymentStatus: "pending" } as never);
    dossierId = Number(result[0]?.insertId ?? result.insertId);
  });

  afterAll(async () => {
    if (!db) return;
    await db.delete(s.agencySettings).where(like(s.agencySettings.settingKey, `payment_ledger:agency:${dossierId}`));
    await db.delete(s.paymentAuditLogs).where(eq(s.paymentAuditLogs.paymentId, dossierId));
    if (dossierId) await db.delete(s.agencyDossiers).where(eq(s.agencyDossiers.id, dossierId));
  });

  it("refuse un versement d'ouverture tant que le premier paiement n'est pas confirmé", async () => {
    await expect(ledger.addPayment(db, ref(), input(), "agent@3m.test")).rejects.toThrow(/pas encore confirmé/);
  });

  it("accepte un versement d'un autre objet, et son reçu A5 décrit ce paiement", async () => {
    const { entry } = await ledger.addPayment(db, ref(), input({ purpose: "Frais de traduction des diplômes", reference: "OM-123" }), "agent@3m.test");
    expect(entry.number).toBe(1);
    const { html, receiptNumber } = await ledger.generateEntryReceiptA5Html(db, ref(), entry.id, "agent@3m.test");
    expect(receiptNumber).toBe(`REC-A5-3M-AGN-${String(dossierId).padStart(4, "0")}-1`);
    expect(html).toContain("Frais de traduction des diplômes");
    expect(html).toContain("OM-123");
    expect(html).toContain("Espèces");
    expect(html).toContain(`Zr Client ${stamp}`);
    expect(html).not.toMatch(/non[- ]remboursable/i);
    const audits = await db.select().from(s.paymentAuditLogs).where(eq(s.paymentAuditLogs.paymentId, dossierId));
    expect(audits.map((row: any) => row.action)).toEqual(expect.arrayContaining(["ledger_payment_added", "ledger_receipt_a5_printed"]));
  });

  it("un versement annulé n'a plus de reçu", async () => {
    const { entry } = await ledger.addPayment(db, ref(), input({ purpose: "Honoraires d'accompagnement" }), "agent@3m.test");
    await ledger.voidPayment(db, ref(), entry.id, "erreur de saisie", "agent@3m.test");
    await expect(ledger.generateEntryReceiptA5Html(db, ref(), entry.id, "agent@3m.test")).rejects.toThrow(/introuvable ou annulé/);
  });
});
