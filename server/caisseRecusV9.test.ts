import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { buildCashJournal, cashJournalCsv, cashJournalPrintHtml, describeCheck, isCashMethod, localDayRange, todayLocal, type CashLine } from "../shared/cashJournal";
import { buildAppointmentReminderMessage, isUpcomingAppointment } from "../shared/consultationSlots";
import { buildStatement, statementFileName } from "../shared/paymentStatement";
import { entryReceiptKey, formatReceiptNumber, openingReceiptKey, parseReceiptNumber, receiptMappingKey, receiptYear } from "../shared/receiptNumber";
import { buildPaymentStatementPdf } from "./utils/paymentStatementPdf";

const read = (path: string) => readFileSync(resolve(__dirname, "..", path), "utf8");
const line = (extra: Partial<CashLine> = {}): CashLine => ({ key: `k${Math.random()}`, at: "2026-11-30T09:00:00.000Z", receiptNumber: "REC-2026-0001", fullName: "Awa Ndiaye", dossier: "3M-001", kind: "opening", label: "Frais d'ouverture", method: "Espèces", amount: 50000, currency: "XAF", agent: "a@3m.test", ...extra });

describe("numéro de reçu séquentiel", () => {
  it("format et lecture", () => {
    expect(formatReceiptNumber(2026, 1)).toBe("REC-2026-0001");
    expect(formatReceiptNumber(2026, 12345)).toBe("REC-2026-12345");
    expect(parseReceiptNumber("REC-2026-0042")).toEqual({ year: 2026, sequence: 42 });
    expect(parseReceiptNumber("REC-A5-3M-AGN-0005")).toBeNull();
    expect(parseReceiptNumber(null)).toBeNull();
  });
  it("l'année est celle du Cameroun (UTC+1) : le 31 décembre à 23 h 30 UTC est déjà l'année suivante", () => {
    expect(receiptYear(new Date("2026-12-31T22:30:00Z"))).toBe(2026);
    expect(receiptYear(new Date("2026-12-31T23:30:00Z"))).toBe(2027);
  });
  it("clés de stockage courtes (settingKey ≤ 100) et distinctes par reçu", () => {
    const entry = entryReceiptKey({ source: "agency", id: 123456 }, "123e4567-e89b-12d3-a456-426614174000");
    expect(receiptMappingKey(entry).length).toBeLessThanOrEqual(100);
    expect(openingReceiptKey({ source: "online", id: 7 })).not.toBe(openingReceiptKey({ source: "agency", id: 7 }));
  });
});

describe("journal de caisse", () => {
  it("totaux séparés par devise, jamais convertis, avec les espèces à part", () => {
    const journal = buildCashJournal([line(), line({ amount: 20000, method: "Mobile Money" }), line({ amount: 30, currency: "EUR", method: "especes" })]);
    expect(journal.totals).toEqual([{ currency: "XAF", count: 2, total: 70000, cash: 50000, refunded: 0 }, { currency: "EUR", count: 1, total: 30, cash: 30, refunded: 0 }]);
  });
  it("regroupe « Espèces » et « especes » (accents et casse ignorés) ; reconnaît cash/liquide", () => {
    const journal = buildCashJournal([line({ method: "Espèces" }), line({ method: "especes" }), line({ method: "ESPÈCES " })]);
    expect(journal.byMethod).toHaveLength(1);
    expect(journal.byMethod[0]).toMatchObject({ count: 3, total: 150000 });
    expect(isCashMethod("Cash")).toBe(true);
    expect(isCashMethod("Paiement liquide")).toBe(true);
    expect(isCashMethod("Mobile Money")).toBe(false);
  });
  it("contrôle des espèces : juste, manque, excédent", () => {
    const lines = [line({ amount: 50000 }), line({ amount: 25000, method: "Mobile Money" })];
    expect(buildCashJournal(lines, { amount: 50000, currency: "XAF" }).check).toMatchObject({ status: "balanced", difference: 0, expectedCash: 50000 });
    const short = buildCashJournal(lines, { amount: 45000, currency: "XAF" }).check!;
    expect(short).toMatchObject({ status: "short", difference: -5000 });
    expect(describeCheck(short)).toMatch(/Manque en caisse : 5 000 XAF/);
    expect(buildCashJournal(lines, { amount: 52000, currency: "XAF" }).check).toMatchObject({ status: "over", difference: 2000 });
    expect(buildCashJournal(lines).check).toBeNull();
  });
  it("compte les reçus pas encore numérotés", () => {
    expect(buildCashJournal([line(), line({ receiptNumber: null })]).unnumbered).toBe(1);
  });
  it("bornes du jour à l'heure du Cameroun", () => {
    const range = localDayRange("2026-11-30")!;
    expect(range.from.toISOString()).toBe("2026-11-29T23:00:00.000Z");
    expect(range.to.toISOString()).toBe("2026-11-30T23:00:00.000Z");
    expect(localDayRange("30/11/2026")).toBeNull();
    expect(todayLocal(new Date("2026-11-30T23:30:00Z"))).toBe("2026-12-01");
  });
  it("export : formules de tableur neutralisées, page imprimable échappée", () => {
    const csv = cashJournalCsv([line({ fullName: "=HYPERLINK(\"x\")", label: "a;b" })]);
    expect(csv).toContain("'=HYPERLINK");
    expect(csv).toContain('"a;b"');
    const html = cashJournalPrintHtml("2026-11-30", buildCashJournal([line({ fullName: "<script>x</script>" })]));
    expect(html).not.toContain("<script>x</script>");
    expect(html).toContain("&lt;script&gt;");
  });
  it("câblage : onglet Caisse du pilotage et procédure réservée aux administrateurs", () => {
    expect(read("client/src/components/PilotageCenterDialog.tsx")).toMatch(/pilotage-tab-cash/);
    expect(read("server/routers/adminCandidateManagement.ts")).toMatch(/cashJournal: publicProcedure[\s\S]{0,400}requireAdminSessionFromCookie/);
    expect(read("server/services/cashJournal.ts")).not.toMatch(/assignReceiptNumber/);
  });
});

describe("relevé de paiements", () => {
  it("total par devise, sans solde ni total convenu", () => {
    const statement = buildStatement([{ at: "2026-11-02T10:00:00Z", receiptNumber: "REC-2026-0002", label: "Traduction", method: "Espèces", amount: 25000, currency: "XAF" }, { at: "2026-11-01T10:00:00Z", receiptNumber: null, label: "Frais d'ouverture", method: "Mobile Money", amount: 65000, currency: "XAF" }]);
    expect(statement.lines.map((item) => item.label)).toEqual(["Frais d'ouverture", "Traduction"]);
    expect(statement.totals).toEqual([{ currency: "XAF", count: 2, total: 90000, refunded: 0 }]);
    expect(Object.keys(statement)).not.toContain("balance");
    expect(statementFileName("3M-AGN-0005/x")).toBe("Releve-paiements-3M-AGN-0005x.pdf");
  });
  it("le PDF est généré (plusieurs lignes, plusieurs pages si besoin)", async () => {
    const many = Array.from({ length: 60 }, (_, index) => ({ at: `2026-11-${String((index % 28) + 1).padStart(2, "0")}T10:00:00Z`, receiptNumber: `REC-2026-${String(index + 1).padStart(4, "0")}`, label: `Versement ${index + 1} pour des frais de traduction des diplômes`, method: "Mobile Money", amount: 10000, currency: "XAF" }));
    const pdf = await buildPaymentStatementPdf({ dossierNumber: "3M-001", fullName: "Awa Ndiaye", destination: "Canada", statement: buildStatement(many) });
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    const empty = await buildPaymentStatementPdf({ dossierNumber: "3M-002", fullName: "Zoé", statement: buildStatement([]) });
    expect(empty.subarray(0, 5).toString()).toBe("%PDF-");
  });
});

describe("rappel de rendez-vous par WhatsApp", () => {
  it("message : créneau, heure du Cameroun, aucune promesse", () => {
    const message = buildAppointmentReminderMessage({ fullName: "Awa Ndiaye", label: "jeudi 4 décembre à 10:00" });
    expect(message).toContain("Bonjour Awa Ndiaye,");
    expect(message).toContain("jeudi 4 décembre à 10:00 (heure du Cameroun)");
    expect(message).not.toMatch(/garanti|assuré/i);
    expect(buildAppointmentReminderMessage({ fullName: " ", label: "x" }).startsWith("Bonjour,")).toBe(true);
  });
  it("rendez-vous à rappeler : dans les 72 prochaines heures, pas ceux du passé lointain", () => {
    const now = new Date("2026-11-30T10:00:00Z");
    expect(isUpcomingAppointment("2026-12-01T09:00:00Z", now)).toBe(true);
    expect(isUpcomingAppointment("2026-12-04T09:00:00Z", now)).toBe(false);
    expect(isUpcomingAppointment("2026-11-30T08:00:00Z", now)).toBe(false);
    expect(isUpcomingAppointment("2026-11-30T09:45:00Z", now)).toBe(true); // tolérance de 30 min après l'heure
    expect(isUpcomingAppointment("2026-11-30T09:20:00Z", now)).toBe(false);
  });
  it("câblage : administrateur seulement, affiché dans la page des demandes", () => {
    expect(read("server/routers/consultationRequest.ts")).toMatch(/upcomingAppointments: publicProcedure[\s\S]{0,300}requireValidAdminSession/);
    expect(read("client/src/pages/AdminConsultationRequests.tsx")).toMatch(/<UpcomingAppointments sessionToken=\{sessionToken\} \/>/);
  });
});

describe("mes reçus (client) : câblage et sécurité", () => {
  it("les trois procédures exigent un client connecté, et chaque téléchargement revérifie la propriété du dossier", () => {
    const router = read("server/routers/clientSpace.ts");
    for (const name of ["myReceipts", "myReceiptPdf", "myStatementPdf"]) expect(router).toMatch(new RegExp(`${name}: candidateProcedure`));
    const service = read("server/services/clientReceipts.ts");
    expect(service.match(/requireOwnedRef\(/g)!.length).toBeGreaterThanOrEqual(2);
    expect(service).toMatch(/Même réponse que le dossier existe ou non/);
  });
  it("le reçu d'ouverture n'est offert qu'une fois signé, et jamais l'e-mail ni l'agent interne dans la liste", () => {
    const service = read("server/services/clientReceipts.ts");
    expect(service).toMatch(/signedOpening/);
    const itemType = service.match(/export type ClientReceiptItem = \{[^}]+\}/)![0];
    expect(itemType).not.toMatch(/email|agent|recordedBy/i);
  });
  it("l'espace client affiche la rubrique, invisible sans reçu", () => {
    expect(read("client/src/pages/EvaluationSpace.tsx")).toMatch(/<ClientReceipts enabled=\{isAuthenticated\} \/>/);
    expect(read("client/src/components/ClientReceipts.tsx")).toMatch(/dossiers\.length === 0\) return null/);
  });
  it("le numéro de reçu est attribué partout où un reçu est émis", () => {
    expect(read("server/services/paymentLedger.ts")).toMatch(/entry\.receiptNumber = await assignReceiptNumber/);
    expect(read("server/services/paymentPackage.ts")).toMatch(/receiptNumber: await assignReceiptNumber/);
    expect(read("server/routers/adminCandidateManagement.ts")).toMatch(/receiptNumber: await assignReceiptNumber\(db, openingReceiptKey\(reference\)\)/);
    expect(read("server/routers/application.ts")).toMatch(/assignReceiptNumber\(db, `open:online:\$\{application\.id\}`\)/);
  });
});
