import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, inArray, like } from "drizzle-orm";

/** Numérotation des reçus, journal de caisse, accès client et rendez-vous sur une vraie base JETABLE (BILAN_AUTO_TEST_DATABASE_URL), --no-file-parallelism. */
const URL = process.env.BILAN_AUTO_TEST_DATABASE_URL;

describe.skipIf(!URL)("caisse et reçus (vraie base)", () => {
  let db: any, s: any, numbers: any, ledger: any, cash: any, statement: any, client: any, slots: any, shared: any;
  const stamp = String(Date.now()).slice(-8);
  const dossierIds: number[] = [];
  const requestIds: number[] = [];
  const now = new Date();
  const today = new Date(now.getTime() + 60 * 60_000).toISOString().slice(0, 10);

  const agencyDossier = async (name: string, email: string, paid: boolean) => {
    const result: any = await db.insert(s.agencyDossiers).values({ fullName: `Zc ${name} ${stamp}`, email, phone: "+237655000003", destination: "Canada", visaType: "etude", createdByAdmin: "caissier@3m.test", initialPaymentStatus: paid ? "paid" : "pending", lastStatusChangeAt: paid ? now : null } as never);
    const id = Number(result[0]?.insertId ?? result.insertId);
    dossierIds.push(id);
    return id;
  };

  beforeAll(async () => {
    process.env.DATABASE_URL = URL;
    ({ getDb: db } = await import("./db"));
    db = (await db())!;
    s = await import("../drizzle/schema");
    numbers = await import("./services/receiptNumbers");
    ledger = await import("./services/paymentLedger");
    cash = await import("./services/cashJournal");
    statement = await import("./services/paymentStatement");
    client = await import("./services/clientReceipts");
    slots = await import("./services/consultationSlots");
    shared = await import("../shared/receiptNumber");
    await db.delete(s.agencySettings).where(like(s.agencySettings.settingKey, "receipt_no%"));
    await db.delete(s.agencySettings).where(like(s.agencySettings.settingKey, "receipt_seq:%"));
  });

  afterAll(async () => {
    if (!db) return;
    await db.delete(s.agencySettings).where(like(s.agencySettings.settingKey, "receipt_no%"));
    await db.delete(s.agencySettings).where(like(s.agencySettings.settingKey, "receipt_seq:%"));
    for (const id of dossierIds) {
      await db.delete(s.agencySettings).where(eq(s.agencySettings.settingKey, `payment_ledger:agency:${id}`));
      await db.delete(s.paymentAuditLogs).where(eq(s.paymentAuditLogs.paymentId, id));
    }
    if (dossierIds.length) await db.delete(s.agencyDossiers).where(inArray(s.agencyDossiers.id, dossierIds));
    if (requestIds.length) await db.delete(s.consultationRequests).where(inArray(s.consultationRequests.id, requestIds));
    await db.delete(s.agencySettings).where(like(s.agencySettings.settingKey, "consult_slot:%"));
  });

  it("numéros uniques, continus et stables, même avec 25 demandes simultanées", async () => {
    const keys = Array.from({ length: 25 }, (_, index) => `test-${stamp}-${index}`);
    const first = await Promise.all(keys.map((key) => numbers.assignReceiptNumber(db, key, now)));
    expect(new Set(first).size).toBe(25);
    const year = shared.receiptYear(now);
    expect(await numbers.listClaimedSequences(db, year)).toEqual(Array.from({ length: 25 }, (_, index) => index + 1));
    // Réimpression : mêmes numéros, aucun numéro de plus.
    const second = await Promise.all(keys.map((key) => numbers.assignReceiptNumber(db, key, now)));
    expect(second).toEqual(first);
    expect((await numbers.listClaimedSequences(db, year)).length).toBe(25);
  });

  it("dix demandes simultanées pour LE MÊME reçu ne consomment qu'un seul numéro", async () => {
    const year = shared.receiptYear(now);
    const before = (await numbers.listClaimedSequences(db, year)).length;
    const results = await Promise.all(Array.from({ length: 10 }, () => numbers.assignReceiptNumber(db, `same-${stamp}`, now)));
    expect(new Set(results).size).toBe(1);
    expect((await numbers.listClaimedSequences(db, year)).length).toBe(before + 1);
  });

  it("journal de caisse : frais d'ouverture + versements du jour, numéros, annulations, jamais d'attribution de numéro", async () => {
    const id = await agencyDossier("caisse", `zc${stamp}.caisse@mail.test`, true);
    const ref = { source: "agency" as const, id };
    const a = await ledger.addPayment(db, ref, { amount: 25000, currency: "XAF", paymentDate: now.toISOString(), method: "Espèces", purpose: "Frais de traduction", sendReceipt: false }, "caissier@3m.test");
    const b = await ledger.addPayment(db, ref, { amount: 10000, currency: "XAF", paymentDate: now.toISOString(), method: "Mobile Money", purpose: "Honoraires", sendReceipt: false }, "caissier@3m.test");
    await ledger.voidPayment(db, ref, b.entry.id, "erreur de saisie", "caissier@3m.test");
    const before = (await numbers.listClaimedSequences(db, shared.receiptYear(now))).length;
    const data = await cash.loadCashJournalLines(db, today);
    expect((await numbers.listClaimedSequences(db, shared.receiptYear(now))).length).toBe(before); // lecture seule
    const mine = data.lines.filter((line: any) => line.fullName.endsWith(stamp));
    expect(mine.map((line: any) => line.label).sort()).toEqual(["Frais d'ouverture", "Frais de traduction"]);
    expect(mine.find((line: any) => line.label === "Frais de traduction").receiptNumber).toBe(a.entry.receiptNumber);
    expect(mine.find((line: any) => line.label === "Frais de traduction").receiptNumber).toMatch(/^REC-\d{4}-\d{4,}$/);
    expect(mine.find((line: any) => line.label === "Frais d'ouverture").receiptNumber).toBeNull(); // pas encore imprimé ni envoyé
    expect(data.voided.some((item: any) => item.fullName.endsWith(stamp) && item.amount === 10000 && item.reason === "erreur de saisie")).toBe(true);
    expect((await cash.loadCashJournalLines(db, "2020-01-01")).lines.filter((line: any) => line.fullName.endsWith(stamp))).toEqual([]);
  });

  it("relevé : frais d'ouverture + versements non annulés, avec numéros, sans solde", async () => {
    const id = dossierIds[dossierIds.length - 1];
    const data = await statement.loadPaymentStatement(db, { source: "agency", id });
    expect(data.statement.lines.map((line: any) => line.label)).toEqual(expect.arrayContaining(["Frais d'ouverture de dossier", "Frais de traduction"]));
    expect(data.statement.lines.some((line: any) => line.label === "Honoraires")).toBe(false); // annulé
    expect(data.statement.totals[0].currency).toBe("XAF");
    const pdf = await statement.generatePaymentStatementPdf(db, { source: "agency", id });
    expect(pdf.pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pdf.fileName).toMatch(/^Releve-paiements-3M-AGN-/);
  });

  it("remboursabilité : choisie à la saisie, modifiable et tracée, imprimée sur le reçu A5 et visible du client seulement si précisée", async () => {
    const email = `zc${stamp}.remb@mail.test`;
    const id = await agencyDossier("remb", email, false);
    const ref = { source: "agency" as const, id };
    const base = { amount: 20000, currency: "XAF", paymentDate: now.toISOString(), method: "Espèces", sendReceipt: false };
    const unset = await ledger.addPayment(db, ref, { ...base, purpose: "Traduction des actes" }, "caissier@3m.test");
    const no = await ledger.addPayment(db, ref, { ...base, purpose: "Frais de dossier consulaire", refundPolicy: "non_refundable", refundPolicyNote: "frais engagés auprès de tiers" }, "caissier@3m.test");
    expect(unset.entry.refundPolicy).toBe("to_confirm");
    expect(no.entry).toMatchObject({ refundPolicy: "non_refundable", refundPolicyBy: "caissier@3m.test" });
    const me = { id: 999011, email };
    let listed = await client.listClientReceipts(db, me);
    const byLabel = (label: string) => listed[0].receipts.find((item: any) => item.label === label);
    expect(byLabel("Traduction des actes").refundMention).toBeNull(); // rien n'est affiché tant que ce n'est pas précisé
    expect(byLabel("Frais de dossier consulaire").refundMention).toBe("Remboursable : NON (frais engagés auprès de tiers).");
    const htmlBefore = (await ledger.generateEntryReceiptA5Html(db, ref, unset.entry.id, "caissier@3m.test")).html;
    expect(htmlBefore).not.toMatch(/Remboursable/);
    const updated = await ledger.setRefundPolicy(db, ref, unset.entry.id, "refundable", "avant l'envoi du dossier", "responsable@3m.test");
    expect(updated).toMatchObject({ refundPolicy: "refundable", refundPolicyBy: "responsable@3m.test", amount: 20000 });
    expect((await ledger.generateEntryReceiptA5Html(db, ref, unset.entry.id, "caissier@3m.test")).html).toContain("Remboursable : OUI (avant l&#39;envoi du dossier).".replace("&#39;", "'"));
    listed = await client.listClientReceipts(db, me);
    expect(listed[0].receipts.find((item: any) => item.label === "Traduction des actes").refundMention).toBe("Remboursable : OUI (avant l'envoi du dossier).");
    const trail = await db.select().from(s.paymentAuditLogs).where(eq(s.paymentAuditLogs.paymentId, id));
    expect(trail.some((row: any) => row.action === "ledger_refund_policy_set" && /Remboursable.*avant : Remboursabilité à préciser/.test(row.details))).toBe(true);
    await expect(ledger.setRefundPolicy(db, ref, "n-existe-pas", "refundable", null, "x")).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(ledger.setRefundPolicy(db, ref, unset.entry.id, "peut-etre" as never, null, "x")).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("« À faire aujourd'hui » : remboursabilité à préciser et reçus non envoyés, uniquement pour les versements actifs", async () => {
    const id = await agencyDossier("suivi", `zc${stamp}.suivi@mail.test`, false);
    const ref = { source: "agency" as const, id };
    const base = { amount: 10000, currency: "XAF", paymentDate: now.toISOString(), method: "Espèces", sendReceipt: false };
    const open = await ledger.addPayment(db, ref, { ...base, purpose: "Photos d'identité" }, "caissier@3m.test");
    const chosen = await ledger.addPayment(db, ref, { ...base, purpose: "Timbres fiscaux", refundPolicy: "non_refundable" }, "caissier@3m.test");
    const voided = await ledger.addPayment(db, ref, { ...base, purpose: "Saisie erronée" }, "caissier@3m.test");
    await ledger.voidPayment(db, ref, voided.entry.id, "erreur de saisie", "caissier@3m.test");
    const { loadTodayCenter } = await import("./services/pilotageCenter");
    const later = new Date(now.getTime() + 48 * 3_600_000); // deux jours plus tard : les reçus non envoyés dépassent 24 h
    const { sections } = await loadTodayCenter(db, later);
    const mine = (key: string) => sections.find((section: any) => section.key === key).items.filter((item: any) => item.id === `agency_${id}`).map((item: any) => item.detail);
    expect(mine("refund_unspecified")).toHaveLength(1);
    expect(mine("refund_unspecified")[0]).toContain("Photos d'identité");
    expect(mine("receipts_unsent")).toHaveLength(2); // « choisi » est bien non envoyé aussi ; « annulé » n'apparaît nulle part
    expect(mine("receipts_unsent").join(" ")).not.toContain("Saisie erronée");
    const sooner = await loadTodayCenter(db, now);
    expect(sooner.sections.find((section: any) => section.key === "receipts_unsent").items.filter((item: any) => item.id === `agency_${id}`)).toHaveLength(0); // moins de 24 h : rien
    await ledger.setRefundPolicy(db, ref, open.entry.id, "refundable", null, "responsable@3m.test");
    const after = await loadTodayCenter(db, later);
    expect(after.sections.find((section: any) => section.key === "refund_unspecified").items.filter((item: any) => item.id === `agency_${id}`)).toHaveLength(0);
    expect(chosen.entry.refundPolicy).toBe("non_refundable");
  });

  it("relevé et journal de caisse portent la remboursabilité choisie", async () => {
    const id = await agencyDossier("remb2", `zc${stamp}.remb2@mail.test`, false);
    const ref = { source: "agency" as const, id };
    const base = { amount: 15000, currency: "XAF", paymentDate: now.toISOString(), method: "Espèces", sendReceipt: false };
    await ledger.addPayment(db, ref, { ...base, purpose: "Photos", refundPolicy: "non_refundable" }, "caissier@3m.test");
    await ledger.addPayment(db, ref, { ...base, purpose: "Timbres" }, "caissier@3m.test");
    const data = await statement.loadPaymentStatement(db, ref);
    const policyOf = (label: string) => data.statement.lines.find((item: any) => item.label === label)?.refundPolicy;
    expect(policyOf("Photos")).toBe("non_refundable");
    expect(policyOf("Timbres") ?? "to_confirm").toBe("to_confirm");
    const journal = await cash.loadCashJournalLines(db, today);
    const mine = journal.lines.filter((item: any) => item.dossier && item.fullName.endsWith(stamp) && item.fullName.includes("remb2"));
    expect(mine.find((item: any) => item.label === "Photos").refundPolicy).toBe("non_refundable");
    expect(mine.find((item: any) => item.label === "Timbres").refundPolicy ?? "to_confirm").toBe("to_confirm");
  });

  it("mes reçus : le client voit ses versements, télécharge son PDF, et jamais ceux d'un autre", async () => {
    const mineEmail = `zc${stamp}.client@mail.test`, otherEmail = `zc${stamp}.autre@mail.test`;
    const mineId = await agencyDossier("client", mineEmail, false); // frais d'ouverture non confirmés : seul un autre objet est possible
    await agencyDossier("autre", otherEmail, false);
    const ref = { source: "agency" as const, id: mineId };
    const added = await ledger.addPayment(db, ref, { amount: 30000, currency: "XAF", paymentDate: now.toISOString(), method: "Espèces", purpose: "Traduction des diplômes", sendReceipt: false }, "caissier@3m.test");
    const me = { id: 999001, email: mineEmail }, other = { id: 999002, email: otherEmail };
    const listed = await client.listClientReceipts(db, me);
    expect(listed).toHaveLength(1);
    expect(listed[0].receipts.map((item: any) => item.label)).toEqual(["Traduction des diplômes"]); // pas de reçu d'ouverture non signé
    expect(JSON.stringify(listed)).not.toContain(mineEmail);
    const receiptId = listed[0].receipts[0].id;
    const pdf = await client.clientReceiptPdf(db, me, receiptId);
    expect(pdf.pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(await client.listClientReceipts(db, other)).toEqual([]);
    await expect(client.clientReceiptPdf(db, other, receiptId)).rejects.toThrow(/introuvable/i);
    await expect(client.clientStatementPdf(db, other, `agency:${mineId}`)).rejects.toThrow(/introuvable/i);
    await expect(client.clientReceiptPdf(db, me, `open:agency:${mineId}`)).rejects.toThrow(/introuvable/i); // reçu d'ouverture non signé
    await expect(client.clientReceiptPdf(db, me, `entry:agency:${mineId}:inconnu`)).rejects.toThrow(/introuvable/i);
    await ledger.voidPayment(db, ref, added.entry.id, "erreur de saisie", "caissier@3m.test");
    expect(await client.listClientReceipts(db, me)).toEqual([]); // versement annulé : plus de reçu
  });

  it("rendez-vous à rappeler : liste des 72 prochaines heures et trace du rappel WhatsApp", async () => {
    const result: any = await db.insert(s.consultationRequests).values({ fullName: `Zc RDV ${stamp}`, email: `zc${stamp}.rdv@mail.test`, phone: "+237655000004", targetCountry: "Canada" } as never);
    const requestId = Number(result[0]?.insertId ?? result.insertId);
    requestIds.push(requestId);
    const startsAt = new Date(now.getTime() + 30 * 3_600_000);
    startsAt.setUTCMinutes(0, 0, 0);
    expect(await slots.claimSlot(db, startsAt.toISOString(), 1, requestId, now)).toBe(1);
    const list = await slots.listUpcomingAppointments(db, now);
    const found = list.find((item: any) => item.requestId === requestId);
    expect(found).toMatchObject({ fullName: `Zc RDV ${stamp}`, phone: "+237655000004", whatsappRemindedAt: null });
    expect(await slots.markWhatsappReminder(db, requestId, now)).toBe(true);
    expect((await slots.listUpcomingAppointments(db, now)).find((item: any) => item.requestId === requestId).whatsappRemindedAt).toBeTruthy();
    expect(await slots.markWhatsappReminder(db, 987654321, now)).toBe(false);
    const far = new Date(now.getTime() + 200 * 3_600_000);
    expect((await slots.listUpcomingAppointments(db, far)).some((item: any) => item.requestId === requestId)).toBe(false);
  });
});

describe.skipIf(!URL)("clôture de caisse et série des reçus (vraie base)", () => {
  let db: any, s: any, closings: any;
  beforeAll(async () => {
    process.env.DATABASE_URL = URL;
    ({ getDb: db } = await import("./db"));
    db = (await db())!;
    s = await import("../drizzle/schema");
    closings = await import("./services/cashClosings");
    await db.delete(s.agencySettings).where(like(s.agencySettings.settingKey, "cash_close:2026-11-%"));
    await db.delete(s.agencySettings).where(like(s.agencySettings.settingKey, "receipt_no:2031:%"));
  });
  afterAll(async () => {
    if (!db) return;
    await db.delete(s.agencySettings).where(like(s.agencySettings.settingKey, "cash_close:2026-11-%"));
    await db.delete(s.agencySettings).where(like(s.agencySettings.settingKey, "receipt_no:2031:%"));
  });

  it("une journée ne se clôture qu'une fois, l'écart sans motif est refusé", async () => {
    const input = { date: "2026-11-15", currency: "XAF", expectedCash: 30_000, counted: 29_000, receiptCount: 2 };
    await expect(closings.closeCashDay(db, input, "agent@3m.test")).rejects.toMatchObject({ code: "BAD_REQUEST" });
    const done = await closings.closeCashDay(db, { ...input, note: "pièce de 1000 donnée en monnaie" }, "agent@3m.test");
    expect(done.difference).toBe(-1000);
    await expect(closings.closeCashDay(db, { ...input, note: "seconde tentative sur la même journée" }, "autre@3m.test")).rejects.toMatchObject({ code: "CONFLICT" });
    const stored = await closings.readClosings(db, "2026-11-15");
    expect(stored).toHaveLength(1);
    expect(stored[0].closedBy).toBe("agent@3m.test");
  });

  it("la série lue en base signale un numéro manquant", async () => {
    for (const n of [1, 2, 4]) await db.insert(s.agencySettings).values({ settingKey: `receipt_no:2031:${n}`, settingValue: `test:${n}` });
    const report = await closings.loadReceiptSeriesReport(db, 2031);
    expect(report).toMatchObject({ status: "gaps", claimed: 3, last: 4, missing: ["REC-2031-0003"] });
  });
});

describe.skipIf(!URL)("annulation avec remboursement (vraie base)", () => {
  let db: any, s: any, cancels: any;
  const ref = { source: "agency" as const, id: 987654 };
  beforeAll(async () => {
    process.env.DATABASE_URL = URL;
    ({ getDb: db } = await import("./db"));
    db = (await db())!;
    s = await import("../drizzle/schema");
    cancels = await import("./services/paymentCancellations");
    await db.delete(s.agencySettings).where(like(s.agencySettings.settingKey, "payment_cancel:agency:987654"));
    await db.delete(s.agencySettings).where(like(s.agencySettings.settingKey, "receipt_no_of:refund:agency:987654:%"));
  });
  afterAll(async () => {
    if (!db) return;
    await db.delete(s.agencySettings).where(like(s.agencySettings.settingKey, "payment_cancel:agency:987654"));
    await db.delete(s.agencySettings).where(like(s.agencySettings.settingKey, "receipt_no_of:refund:agency:987654:%"));
  });

  it("l'annulation est tracée avec son remboursement ; le reçu de remboursement reçoit un numéro, toujours le même", async () => {
    const item = await cancels.recordCancellation(db, ref, {
      kind: "opening", receiptNumber: null, fullName: "Client Exemple (Test)", dossier: "D-987654", label: "Frais d'ouverture", amount: 50_000, currency: "XAF", method: "Espèces",
      paidAt: "2026-12-01T09:00:00.000Z", reason: "saisie en double", cancelledBy: "agent@3m.test", refund: { amount: 50_000, method: "Espèces", reference: null, at: "2026-12-01T15:00:00.000Z" },
    });
    expect((await cancels.readCancellations(db, ref))).toHaveLength(1);
    expect((await cancels.readAllCancellations(db)).some((entry: any) => entry.item.id === item.id && entry.ref.id === ref.id)).toBe(true);
    const first = await cancels.generateRefundSlipA5Html(db, ref, item.id, "agent@3m.test");
    const second = await cancels.generateRefundSlipA5Html(db, ref, item.id, "agent@3m.test");
    expect(first.number).toMatch(/^REC-\d{4}-\d{4,}$/);
    expect(second.number).toBe(first.number);
    expect(first.html).toContain("Reçu de remboursement");
    expect(first.html).toContain("Montant remboursé");
    // Nettoyage ciblé : seul le numéro revendiqué par ce test (valeur = clé du reçu de remboursement) est retiré.
    await db.delete(s.agencySettings).where(like(s.agencySettings.settingValue, "refund:agency:987654:%"));
  });
});

describe.skipIf(!URL)("reçu d'ouverture : remboursabilité (vraie base)", () => {
  let db: any, s: any, drafts: any;
  const ids: number[] = [];
  const stamp = String(Date.now()).slice(-8);
  beforeAll(async () => {
    process.env.DATABASE_URL = URL;
    ({ getDb: db } = await import("./db"));
    db = (await db())!;
    s = await import("../drizzle/schema");
    drafts = await import("./services/documentDrafts");
  });
  afterAll(async () => {
    if (!db) return;
    for (const id of ids) await db.delete(s.agencySettings).where(like(s.agencySettings.settingKey, `%agency:${id}%`));
  });

  it("rien tant que non précisé ; la mention apparaît une fois enregistrée ; « à préciser » l'efface", async () => {
    const ref = { source: "agency" as const, id: 950000 + Number(stamp.slice(-4)) };
    ids.push(ref.id);
    const base = { amount: 565000, currency: "XAF", paymentDate: new Date(Date.now() - 3_600_000).toISOString(), paymentMethod: "Espèces", paymentReference: null };
    expect(await drafts.openingRefundMentionFor(db, ref)).toBeNull();
    await drafts.saveReceiptDraft(db, ref, { ...base, refundPolicy: "to_confirm" }, "agent@3m.test");
    expect(await drafts.openingRefundMentionFor(db, ref)).toBeNull();
    await drafts.saveReceiptDraft(db, ref, { ...base, refundPolicy: "non_refundable", refundPolicyNote: "frais engagés auprès de tiers" }, "agent@3m.test");
    expect(await drafts.openingRefundMentionFor(db, ref)).toBe("Remboursable : NON (frais engagés auprès de tiers).");
    await drafts.saveReceiptDraft(db, ref, { ...base, refundPolicy: "refundable" }, "agent@3m.test");
    expect(await drafts.openingRefundMentionFor(db, ref)).toBe("Remboursable : OUI.");
    await drafts.saveReceiptDraft(db, ref, { ...base, refundPolicy: "to_confirm", refundPolicyNote: "ignorée" }, "agent@3m.test");
    expect(await drafts.openingRefundMentionFor(db, ref)).toBeNull();
    await expect(drafts.saveReceiptDraft(db, ref, { ...base, refundPolicy: "n-importe-quoi" as never }, "agent@3m.test")).rejects.toThrow(/remboursabilité/i);
  });
});
