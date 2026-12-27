import { jsPDF } from "jspdf";
import { applyLetterhead, frenchDateLabel, letterheadLayout, type LetterheadOptions } from "../../shared/brandLetterhead";
import { configuredMobileMoney, isBankConfigured, OPERATOR_LABELS, type PaymentInstructions } from "../../shared/paymentMethods";
import { formatPercent } from "../../shared/visaPartners";
import { loadBrandLogo } from "../utils/brandLogo";
import { formatPaymentAmount } from "../utils/paymentReceipt";
import { partnershipProvider } from "./partnershipProtocol";
import type { VisaInvoiceRow } from "./visaPartnerStore";

const safe = (value: unknown) => String(value ?? "").replace(/[\u0000-\u001F]/g, " ").replace(/[\u00A0\u202F]/g, " ").trim();
const money = (amount: number) => formatPaymentAmount(amount, "XAF");

/** Moyens de règlement réellement configurés dans l'administration : aucun compte n'est inventé. */
export function invoicePaymentLines(instructions: PaymentInstructions): string[] {
  const lines: string[] = [];
  if (isBankConfigured(instructions)) {
    const bank = instructions.bankTransfer;
    lines.push(`Virement : ${[bank.bankName, bank.accountHolder, bank.iban && `IBAN ${bank.iban}`, bank.accountNumber && `compte ${bank.accountNumber}`, bank.bic && `BIC ${bank.bic}`].filter(Boolean).join(" · ")}`);
  }
  for (const account of configuredMobileMoney(instructions)) lines.push(`${OPERATOR_LABELS[account.operator]} : ${account.number} (${account.accountName})`);
  return lines.length > 0 ? lines : ["Coordonnées de règlement communiquées par 3M sur demande, à hello@3mtravelagency.com."];
}

export type InvoicePdfInput = Pick<VisaInvoiceRow, "number" | "issuedAt" | "dueAt" | "buyer" | "lines" | "totals" | "note"> & { instructions: PaymentInstructions; /** Aperçu avant émission : sans numéro ni valeur comptable. */ preview?: boolean };

export async function createVisaInvoicePdf(input: InvoicePdfInput): Promise<Buffer> {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const logo = await loadBrandLogo();
  const letterhead: LetterheadOptions = {
    logoDataUri: logo?.dataUri, logoFormat: logo?.format, documentKind: input.preview ? "Aperçu de facture" : "Facture", reference: safe(input.number), dateLabel: frenchDateLabel(input.issuedAt),
  };
  const layout = letterheadLayout(letterhead);
  const left = layout.marginLeft;
  const right = layout.marginLeft + layout.contentWidth;
  const half = layout.contentWidth / 2;
  let y = layout.firstPageTop + 2;
  const text = (bold: boolean, size: number, color: [number, number, number] = [31, 41, 55]) => { doc.setFont("helvetica", bold ? "bold" : "normal"); doc.setFontSize(size); doc.setTextColor(...color); };
  const room = (height: number) => { if (y + height > layout.contentBottom) { doc.addPage(); y = layout.nextPageTop + 2; return true; } return false; };

  // Vendeur et client : identités complètes, RCCM et NIU des deux parties (mentions obligatoires d'une facture au Cameroun).
  const provider = partnershipProvider();
  const party = (title: string, rows: Array<string | null>, x: number) => {
    text(true, 8.5, [23, 55, 94]);
    doc.text(title.toUpperCase(), x, y);
    let line = y + 5;
    rows.filter((row): row is string => Boolean(row)).forEach((row, index) => {
      text(index === 0, index === 0 ? 10 : 8.8);
      for (const part of doc.splitTextToSize(safe(row), half - 8) as string[]) { doc.text(part, x, line); line += 4.3; }
    });
    return line;
  };
  const sellerEnd = party("Prestataire", [provider.legalName, provider.addressLine, `RCCM : ${provider.registration}`, `NIU : ${provider.taxpayerId}`, provider.email], left);
  const buyerEnd = party("Client facturé", [input.buyer.name, input.buyer.address, input.buyer.legalRegistration ? `Registre du commerce : ${input.buyer.legalRegistration}` : null, `Identifiant fiscal : ${input.buyer.taxId || "non communiqué"}`, `À l'attention de ${input.buyer.contactName}`, input.buyer.email], left + half + 4);
  y = Math.max(sellerEnd, buyerEnd) + 3;

  doc.setFillColor(243, 246, 251);
  doc.roundedRect(left, y, layout.contentWidth, 10, 2, 2, "F");
  text(true, 9);
  doc.text(`Facture n° ${safe(input.number)}`, left + 4, y + 6.4);
  text(false, 9);
  doc.text(`Émise le ${frenchDateLabel(input.issuedAt)}`, left + layout.contentWidth / 2, y + 6.4, { align: "center" });
  text(true, 9);
  doc.text(`À régler le ${frenchDateLabel(input.dueAt)} au plus tard`, right - 4, y + 6.4, { align: "right" });
  y += 15.5;

  const tableHead = () => {
    doc.setFillColor(23, 55, 94);
    doc.rect(left, y - 4.8, layout.contentWidth, 7.4, "F");
    text(true, 8.8, [255, 255, 255]);
    doc.text("Prestation", left + 3, y);
    doc.text("Montant HT", right - 3, y, { align: "right" });
    y += 7.5;
  };
  tableHead();
  input.lines.forEach((line) => {
    text(true, 9.2);
    const label = doc.splitTextToSize(safe(line.label), layout.contentWidth - 48) as string[];
    text(false, 8.3);
    const detail = line.detail ? doc.splitTextToSize(safe(line.detail), layout.contentWidth - 48) as string[] : [];
    if (room(label.length * 4.4 + detail.length * 3.9 + 3)) { y += 3; tableHead(); }
    text(true, 9.2);
    doc.text(money(line.amountXaf), right - 3, y, { align: "right" });
    for (const part of label) { doc.text(part, left + 3, y); y += 4.4; }
    text(false, 8.3, [71, 85, 105]);
    for (const part of detail) { doc.text(part, left + 3, y); y += 3.9; }
    doc.setDrawColor(226, 232, 240);
    doc.line(left, y - 1.4, right, y - 1.4);
    y += 2.9;
  });

  const totals = input.totals;
  // Règlement à gauche des totaux : une facture courante tient sur une page.
  const payWidth = half - 14;
  text(false, 8.4);
  const payLines = [...invoicePaymentLines(input.instructions), `Rappelez le numéro ${safe(input.number)} avec votre paiement.`].flatMap((item) => doc.splitTextToSize(safe(item), payWidth) as string[]);
  room(Math.max(44, payLines.length * 4.1 + 6));
  y += 1;
  const blockTop = y;
  text(true, 9.2, [23, 55, 94]);
  doc.text("Règlement", left, y);
  text(false, 8.4);
  payLines.forEach((item, index) => doc.text(item, left, blockTop + 4.8 + index * 4.1));
  const row = (label: string, amount: string, strong = false) => {
    if (strong) { doc.setFillColor(23, 55, 94); doc.rect(left + half - 6, y - 5, half + 6, 8.4, "F"); }
    text(strong, strong ? 11 : 9.2, strong ? [255, 255, 255] : [31, 41, 55]);
    doc.text(label, left + half - 2, y + (strong ? 0.6 : 0));
    doc.text(amount, right - 3, y + (strong ? 0.6 : 0), { align: "right" });
    y += strong ? 10 : 5.4;
  };
  row(`Prestations (${totals.dossiers} dossier${totals.dossiers > 1 ? "s" : ""})`, money(totals.servicesXaf));
  if (totals.discountXaf > 0) row(`Remise de volume (${formatPercent(totals.discountBps)})`, `- ${money(totals.discountXaf)}`);
  if (totals.extrasXaf > 0) row("Frais avancés", money(totals.extrasXaf));
  row("Total hors taxes", money(totals.netXaf));
  row(`TVA (${formatPercent(totals.vatBps)})`, money(totals.vatXaf));
  y += 1.5;
  row("Total à payer", money(totals.totalXaf), true);
  y = Math.max(y, blockTop + payLines.length * 4.1 + 8);

  const block = (title: string, paragraphs: string[]) => {
    room(11);
    text(true, 8.6, [23, 55, 94]);
    doc.text(title, left, y);
    y += 4.2;
    for (const paragraph of paragraphs) {
      text(false, 7.8);
      for (const part of doc.splitTextToSize(safe(paragraph), layout.contentWidth) as string[]) { room(1); text(false, 7.8); doc.text(part, left, y); y += 3.6; }
    }
    y += 2.5;
  };
  if (input.note) block("Note", [input.note]);
  block("Conditions", [
    "Cette facture rémunère le travail d'assistance de 3M. Les droits consulaires, frais de visa, traductions et autres frais de tiers n'y sont compris que s'ils figurent en « Frais avancés ». La décision de visa appartient aux seules autorités compétentes.",
    ...(input.preview ? ["Aperçu sans valeur comptable : la facture n'existe qu'une fois émise et numérotée."] : []),
  ]);
  applyLetterhead(doc, letterhead);
  return Buffer.from(doc.output("arraybuffer"));
}
