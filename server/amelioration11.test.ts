import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cashJournalCsv, cashJournalPrintHtml, buildCashJournal, type CashLine } from "../shared/cashJournal";
import { refundCell } from "../shared/paymentLedger";

const read = (path: string) => readFileSync(path, "utf8");
const line = (over: Partial<CashLine>): CashLine => ({ key: "k", at: "2026-12-02T10:00:00.000Z", receiptNumber: "REC-2026-0001", fullName: "Client Exemple", dossier: "D1", kind: "other", label: "Traduction", method: "Espèces", amount: 20000, currency: "XAF", agent: "Agent", ...over });

describe("remboursabilité dans le journal de caisse et le relevé", () => {
  it("la cellule dit Oui / Non / À préciser pour un versement, et reste vide pour un remboursement", () => {
    expect(refundCell("refundable")).toBe("Oui");
    expect(refundCell("non_refundable")).toBe("Non");
    expect(refundCell("to_confirm")).toBe("À préciser");
    expect(refundCell(undefined)).toBe("À préciser");
    expect(refundCell("refundable", false)).toBe("");
  });
  it("l'export CSV et la page imprimable du journal ont la colonne « Remboursable »", () => {
    const lines = [line({ refundPolicy: "non_refundable" }), line({ key: "b", refundPolicy: undefined }), line({ key: "c", kind: "refund", label: "Remboursement", amount: -5000 })];
    const rows = cashJournalCsv(lines).split("\n");
    expect(rows[0]).toContain("Remboursable");
    const cell = (row: string) => row.split(";").map((value) => value.replace(/^"|"$/g, ""))[8];
    expect(cell(rows[1])).toBe("Non");
    expect(cell(rows[2])).toBe("À préciser");
    expect(cell(rows[3])).toBe("");
    const html = cashJournalPrintHtml("2026-12-02", { ...buildCashJournal(lines), date: "2026-12-02", voided: [], truncated: false } as never);
    expect(html).toContain("<th>Remboursable</th>");
    expect(html).toContain("<td>Non</td>");
  });
  it("le relevé du client n'affiche une mention que si le choix a été fait, jamais pour un remboursement", () => {
    const pdf = read("server/utils/paymentStatementPdf.ts");
    expect(pdf).toContain('"Remboursable : oui"');
    expect(pdf).toContain('"Remboursable : non"');
    expect(pdf).toContain("line.refund ? null");
    const service = read("server/services/paymentStatement.ts");
    expect(service).toContain("refundPolicy: dossier.refundPolicy");
    expect(service).toContain("refundPolicy: entry.refundPolicy");
  });
});

describe("fenêtre « Reçu et protocole » lisible et choix direct depuis le pilotage", () => {
  it("les champs de la fenêtre passent sur deux colonnes au plus, la mode de paiement prend toute la largeur et la fenêtre s'adapte à l'écran", () => {
    const editor = read("client/src/components/AdminReceiptProtocolEditor.tsx");
    expect(editor).toContain('data-testid="receipt-fields-grid"');
    expect(editor).not.toContain("sm:col-span-3");
    expect(editor).toContain("w-[calc(100vw-1rem)]");
    expect(editor).toContain("sm:max-w-4xl"); // le composant de fenêtre impose sm:max-w-lg : sans cette classe la fenêtre restait à 512 px sur ordinateur
    expect(editor).toMatch(/<div className="sm:col-span-2">\s*<Label htmlFor="receipt-method">/);
  });
  it("chaque ligne « Remboursabilité à préciser » porte les identifiants du choix direct, et l'écran propose les deux boutons", () => {
    expect(read("server/services/pilotageCenter.ts")).toContain("refund: { candidateId: row.ref, entryId: row.entry.id }");
    const dialog = read("client/src/components/PilotageCenterDialog.tsx");
    for (const id of ["pilotage-refund-choice", "pilotage-refund-yes", "pilotage-refund-no"]) expect(dialog).toContain(id);
    expect(dialog).toContain("adminPaymentLedger.setRefundPolicy"); // même procédure tracée que dans le dossier
  });
});
