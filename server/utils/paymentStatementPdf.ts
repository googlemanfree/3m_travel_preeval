import { jsPDF } from "jspdf";
import { formatDestinationLabel } from "../../shared/dossierStages";
import { applyLetterhead, letterheadLayout, type LetterheadOptions } from "../../shared/brandLetterhead";
import { loadBrandLogo } from "./brandLogo";
import type { Statement } from "../../shared/paymentStatement";

// Le signe est écrit à la main : l'espace fine et le « − » typographique de toLocaleString ne s'impriment pas dans ce PDF.
const money = (amount: number, currency: string) => `${amount < 0 ? "-" : ""}${Math.round(Math.abs(amount)).toLocaleString("fr-FR").replace(/[\u00a0\u202f]/g, " ")} ${currency}`;

/** Relevé de paiements en PDF (papier à en-tête de l'agence), sur une ou plusieurs pages. */
export async function buildPaymentStatementPdf(input: { dossierNumber: string; fullName: string; destination?: string | null; statement: Statement; generatedAt?: Date }): Promise<Buffer> {
  const logo = await loadBrandLogo();
  const generatedAt = input.generatedAt ?? new Date();
  const letterhead: LetterheadOptions = {
    logoDataUri: logo?.dataUri, logoFormat: logo?.format,
    documentKind: "Relevé de paiements",
    reference: input.dossierNumber,
    dateLabel: generatedAt.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Douala" }),
    recipient: input.fullName,
  };
  const layout = letterheadLayout(letterhead);
  const pdf = new jsPDF({ unit: "mm", format: "a4" });
  const margin = layout.marginLeft;
  const width = layout.contentWidth;
  const cols = { number: margin, date: margin + 36, label: margin + 62, method: margin + 112, amount: margin + width };
  let y = layout.firstPageTop;
  const ink = () => pdf.setTextColor(30, 41, 59);
  const header = () => {
    ink(); pdf.setFont("helvetica", "bold"); pdf.setFontSize(8.5);
    pdf.text("N° de reçu", cols.number, y); pdf.text("Date", cols.date, y); pdf.text("Objet", cols.label, y); pdf.text("Mode", cols.method, y); pdf.text("Montant", cols.amount, y, { align: "right" });
    pdf.setDrawColor(148, 163, 184); pdf.line(margin, y + 1.8, margin + width, y + 1.8);
    y += 6.5;
  };
  ink(); pdf.setFont("helvetica", "normal"); pdf.setFontSize(9.5);
  const intro = `Récapitulatif des paiements reçus pour le dossier ${input.dossierNumber}${input.destination ? ` (${formatDestinationLabel(input.destination)})` : ""}, établi le ${generatedAt.toLocaleDateString("fr-FR", { timeZone: "Africa/Douala" })}. Un paiement annulé sans remboursement n'y figure pas ; un paiement remboursé y figure, avec son remboursement.`;
  for (const line of pdf.splitTextToSize(intro, width) as string[]) { pdf.text(line, margin, y); y += 4.6; }
  y += 3;
  header();
  pdf.setFont("helvetica", "normal"); pdf.setFontSize(8.5);
  if (input.statement.lines.length === 0) { pdf.text("Aucun paiement enregistré pour ce dossier.", margin, y); y += 6; }
  for (const line of input.statement.lines) {
    const label = pdf.splitTextToSize(line.label, 47) as string[];
    const mention = line.refund ? null : line.refundPolicy === "refundable" ? "Remboursable : oui" : line.refundPolicy === "non_refundable" ? "Remboursable : non" : null;
    const rowHeight = (Math.max(label.length, 1) + (mention ? 1 : 0)) * 4.2 + 1.8;
    if (y + rowHeight > layout.contentBottom - 28) { pdf.addPage(); y = layout.nextPageTop; header(); pdf.setFont("helvetica", "normal"); pdf.setFontSize(8.5); }
    ink();
    pdf.text(line.receiptNumber ?? "—", cols.number, y);
    pdf.text(new Date(line.at).toLocaleDateString("fr-FR", { timeZone: "Africa/Douala" }), cols.date, y);
    label.forEach((part, index) => pdf.text(part, cols.label, y + index * 4.2));
    if (mention) { pdf.setFontSize(7.5); pdf.text(mention, cols.label, y + label.length * 4.2); pdf.setFontSize(8.5); }
    pdf.text((pdf.splitTextToSize(line.method, 38) as string[])[0] ?? "", cols.method, y);
    pdf.text(money(line.amount, line.currency), cols.amount, y, { align: "right" });
    y += rowHeight;
  }
  y += 2;
  pdf.setDrawColor(148, 163, 184); pdf.line(margin, y, margin + width, y); y += 6;
  pdf.setFont("helvetica", "bold"); pdf.setFontSize(10);
  for (const total of input.statement.totals) {
    if (y > layout.contentBottom - 12) { pdf.addPage(); y = layout.nextPageTop; }
    pdf.text(total.refunded ? `Total versé net (${total.currency}) : ${money(total.total, total.currency)} en ${total.count} paiement(s), après remboursement de ${money(total.refunded, total.currency)}` : `Total versé (${total.currency}) : ${money(total.total, total.currency)} en ${total.count} paiement(s)`, margin, y);
    y += 6;
  }
  y += 3;
  pdf.setFont("helvetica", "normal"); pdf.setFontSize(7.5); pdf.setTextColor(71, 85, 105);
  for (const line of pdf.splitTextToSize("Document informatif établi à partir des reçus délivrés par l'agence ; en cas de différence, le reçu signé fait foi. Il ne constitue ni une facture ni un engagement de résultat.", width) as string[]) { pdf.text(line, margin, y); y += 3.6; }
  applyLetterhead(pdf, letterhead);
  return Buffer.from(pdf.output("arraybuffer"));
}
