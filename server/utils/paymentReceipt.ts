import { jsPDF } from "jspdf";
import { paymentReceiptCopyForVisa } from "../../shared/agreementProtocolCountryTemplates";
import { applyLetterhead, BRAND, letterheadLayout, renderBrandedEmailHtml, serviceFocusLabel, type LetterheadOptions } from "../../shared/brandLetterhead";
import { loadBrandLogo } from "./brandLogo";
import { drawVerificationCorner, type PdfVerification } from "./pdfVerification";
import { PAYMENT_NATURE_LABELS, paymentNatureSentence, type PaymentNature } from "../../shared/paymentNature";

const AGENCY = {
  name: BRAND.legalName,
  address: "Yaoundé, Cameroun",
  phone: "+237 698 104 832",
  email: BRAND.email,
  registration: `RCCM : ${BRAND.rccm} · NIU : ${BRAND.niu}`,
  logoUrl: BRAND.logoUrl,
};

export interface PaymentReceiptInput {
  dossierNumber: string;
  fullName: string;
  email: string;
  amount: number;
  currency: string;
  paymentDate: Date;
  paymentMethod: string;
  paymentReference?: string | null;
  validatedBy: string;
  destination?: string | null;
  visaType?: string | null;
  receiptApprovedAt?: Date | null;
  receiptSignatureLabel?: string | null;
  receiptSignatureHash?: string | null;
  /** Frais déposés : somme totale ou avance (mention sur le reçu). */
  paymentNature?: PaymentNature | null;
  balanceDue?: number | null;
  /** « Remboursable : OUI/NON (précision). » : imprimé seulement si l'équipe l'a précisé, sinon null. */
  refundMention?: string | null;
  /** Reçu complémentaire : versement n°N après le premier reçu, avec la situation du règlement (total versé, reste à payer). */
  complement?: { number: number; situation: string; /** Autre objet que les frais d'ouverture : le reçu porte cet objet, pas le texte des frais d'ouverture. */ purpose?: string | null };
  /** Code et QR code de vérification d'authenticité (page publique « Vérifier un document »). */
  verification?: PdfVerification | null;
  /** Numéro de reçu séquentiel (REC-2026-0001), affiché avec la référence du dossier. */
  receiptNumber?: string | null;
  /** Reçu rectificatif : annule et remplace le reçu déjà envoyé (n° de la rectification, date du reçu remplacé). */
  rectification?: { number: number; replacesSentAt: Date } | null;
}

function escapeHtml(value: unknown) {
  return String(value ?? "").replace(/[&<>\"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '\"': "&quot;", "'": "&#039;" })[character] ?? character);
}

/**
 * jsPDF/Helvetica can render French non-breaking grouping spaces inconsistently.
 * Normalize them to ordinary spaces so amounts such as 65 000 XAF remain readable.
 */
export function formatPaymentAmount(amount: number, currency: string) {
  const groupedAmount = new Intl.NumberFormat("fr-FR", { useGrouping: true }).format(amount).replace(/[\u00A0\u202F]/g, " ");
  return `${groupedAmount} ${currency}`;
}

/** Tailles testées, de la plus lisible à la plus compacte : le reçu garde la première qui tient sur UNE page. */
const RECEIPT_SCALES = [1, 0.93, 0.86, 0.8, 0.74] as const;

export async function buildPaymentReceiptPdf(input: PaymentReceiptInput) {
  const logo = await loadBrandLogo();
  const letterhead: LetterheadOptions = {
    logoDataUri: logo?.dataUri,
    logoFormat: logo?.format,
    documentKind: input.complement ? (input.complement.purpose ? `Reçu de paiement n°${input.complement.number}` : `Reçu complémentaire n°${input.complement.number}`) : input.rectification ? `Reçu rectificatif n°${input.rectification.number}` : "Reçu de confirmation de paiement",
    reference: input.receiptNumber ? `${input.dossierNumber} · ${input.receiptNumber}` : input.dossierNumber,
    dateLabel: input.paymentDate.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Douala" }),
    recipient: input.fullName,
    serviceFocus: serviceFocusLabel(input.visaType, input.destination),
  };
  // Un reçu tient sur UNE page : on essaie des tailles de plus en plus compactes ; si rien ne suffit (texte très long modifié à la main),
  // on garde la plus compacte, sans la liste d'étapes (la page ne déborde jamais pour un texte standard).
  for (const scale of RECEIPT_SCALES) {
    const attempt = drawReceipt(input, letterhead, scale, true);
    if (!attempt.overflow) return Buffer.from(attempt.pdf.output("arraybuffer"));
  }
  const compact = drawReceipt(input, letterhead, RECEIPT_SCALES[RECEIPT_SCALES.length - 1], false);
  return Buffer.from(compact.pdf.output("arraybuffer"));
}

/** Dessine le reçu sur UNE page ; `overflow` est vrai si le contenu dépasse la zone utile (alors on réessaie en plus compact). */
function drawReceipt(input: PaymentReceiptInput, letterhead: LetterheadOptions, k: number, withSteps: boolean): { pdf: jsPDF; overflow: boolean } {
  const pdf = new jsPDF({ unit: "mm", format: "a4" });
  const layout = letterheadLayout(letterhead);
  const margin = layout.marginLeft;
  const contentWidth = layout.contentWidth;
  const formattedAmount = formatPaymentAmount(input.amount, input.currency);
  const paymentDate = input.paymentDate.toLocaleString("fr-FR");
  const purpose = input.complement?.purpose?.trim() || null;
  const baseCopy = paymentReceiptCopyForVisa(input.visaType, input.destination);
  // Autre objet : le reçu décrit CE paiement (pas les frais d'ouverture) et n'engage aucun résultat.
  const copy = purpose
    ? { ...baseCopy, objectText: `Paiement reçu pour : ${purpose}.`, importantText: "Ce reçu atteste uniquement du paiement reçu pour l'objet indiqué. Il ne garantit ni visa, ni emploi, ni admission, ni délai, ni résultat, et ne modifie pas le solde des frais d'ouverture du dossier.", steps: [] as string[] }
    : baseCopy;
  const ink = () => pdf.setTextColor(30, 41, 59);
  const heading = (label: string, y: number) => { ink(); pdf.setFont("helvetica", "bold"); pdf.setFontSize(10.5 * k); pdf.text(label, margin, y); };
  const paragraph = (text: string, y: number, size: number, lineHeight: number): number => {
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(size * k);
    for (const line of pdf.splitTextToSize(text, contentWidth) as string[]) { pdf.text(line, margin, y); y += lineHeight * k; }
    return y;
  };

  let y = layout.firstPageTop + 2;
  // Cadre du dossier + QR code de vérification (première page, à droite).
  const boxHeight = (input.verification ? 34 : 26) * Math.max(k, 0.85);
  pdf.setFillColor(243, 246, 251);
  pdf.roundedRect(margin, y, contentWidth, boxHeight, 3, 3, "F");
  ink();
  const rowGap = 7 * Math.max(k, 0.85);
  pdf.setFontSize(9.5 * k);
  pdf.setFont("helvetica", "bold");
  pdf.text("Dossier", margin + 7, y + 7);
  pdf.text("Client", margin + 7, y + 7 + rowGap);
  pdf.text("Destination / projet", margin + 7, y + 7 + rowGap * 2);
  pdf.setFont("helvetica", "normal");
  pdf.text(input.dossierNumber, margin + 48, y + 7);
  pdf.text(input.fullName, margin + 48, y + 7 + rowGap);
  pdf.text(`${input.destination || "À préciser"} · ${input.visaType || "À préciser"}`, margin + 48, y + 7 + rowGap * 2);
  if (input.verification) drawVerificationCorner(pdf, margin + contentWidth - 4, y + 2.5, input.verification, 22);
  y += boxHeight + 4;

  const payHeight = 18 * Math.max(k, 0.85);
  pdf.setFillColor(236, 253, 245);
  pdf.setDrawColor(16, 185, 129);
  pdf.roundedRect(margin, y, contentWidth, payHeight, 3, 3, "FD");
  pdf.setTextColor(6, 95, 70);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(13 * k);
  pdf.text(`Paiement confirmé : ${formattedAmount}`, margin + 7, y + 7.5 * Math.max(k, 0.85));
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(8.5 * k);
  pdf.text(`Validé le ${paymentDate} · ${input.paymentMethod}`, margin + 7, y + 14 * Math.max(k, 0.85));
  y += payHeight + 5;

  if (input.complement) {
    heading(purpose ? `Reçu de paiement n°${input.complement.number}` : `Versement complémentaire n°${input.complement.number} — situation du règlement`, y);
    y = paragraph(input.complement.situation, y + 5 * k, 9, 4.2) + 2.5;
  }
  if (input.rectification) {
    pdf.setTextColor(120, 53, 15);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(9 * k);
    for (const line of pdf.splitTextToSize(`Ce reçu rectificatif n°${input.rectification.number} annule et remplace le reçu envoyé le ${input.rectification.replacesSentAt.toLocaleDateString("fr-FR", { timeZone: "Africa/Douala" })}. Seul le présent reçu fait foi.`, contentWidth) as string[]) { pdf.text(line, margin, y); y += 4.2 * k; }
    y += 2;
  }
  const natureText = paymentNatureSentence({ nature: input.paymentNature, amount: input.amount, currency: input.currency, balanceDue: input.balanceDue });
  if (!input.complement && input.paymentNature && natureText) {
    heading(`Nature du paiement : ${PAYMENT_NATURE_LABELS[input.paymentNature]}`, y);
    y = paragraph(natureText, y + 5 * k, 8.5, 4) + 2.5;
  }
  if (!input.complement && input.refundMention) {
    heading("Remboursement", y);
    y = paragraph(input.refundMention, y + 5 * k, 9, 4.3) + 2.5;
  }

  heading(purpose ? "Objet du paiement" : "Objet des frais", y);
  y = paragraph(copy.objectText, y + 5 * k, 9, 4.3) + 2.5;
  heading("Information importante", y);
  y = paragraph(copy.importantText, y + 5 * k, 8.5, 4) + 2.5;

  if (withSteps && copy.steps.length) {
    heading("Étapes de votre procédure", y);
    // Les étapes sur une seule ligne continue (au lieu d'une ligne par étape) : même information, trois fois moins de place.
    y = paragraph(copy.steps.map((label, index) => `${index + 1}. ${label}`).join("   ·   "), y + 5 * k, 8.5, 4) + 2.5;
  }

  heading("Traçabilité", y);
  y = paragraph(`Référence de paiement : ${input.paymentReference || "Validation manuelle / agence"}   ·   Conseiller validateur : ${input.validatedBy}`, y + 5 * k, 8, 4) + 1.5;
  if (input.receiptApprovedAt && input.receiptSignatureLabel && input.receiptSignatureHash) {
    const signHeight = 13 * Math.max(k, 0.85);
    pdf.setFillColor(239, 246, 255);
    pdf.setDrawColor(37, 99, 235);
    pdf.roundedRect(margin, y, contentWidth, signHeight, 3, 3, "FD");
    pdf.setTextColor(30, 64, 175);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(8 * k);
    pdf.text("Reçu validé électroniquement par l’agence", margin + 5, y + 4.8 * Math.max(k, 0.85));
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(7 * k);
    pdf.text(`${input.receiptSignatureLabel} · ${input.receiptApprovedAt.toLocaleString("fr-FR")} · Empreinte : ${input.receiptSignatureHash.slice(0, 24)}…`, margin + 5, y + 9.5 * Math.max(k, 0.85));
    y += signHeight + 3;
  }

  pdf.setTextColor(71, 85, 105);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(7 * k);
  pdf.text("Reçu administratif — à conserver avec les échanges et justificatifs du dossier. Les décisions d’employeurs, d’agences partenaires", margin, y);
  pdf.text("et d’autorités restent indépendantes de 3M TRAVEL AGENCY.", margin, y + 3.6 * k);

  const overflow = y + 3.6 * k + 2 > layout.contentBottom;
  applyLetterhead(pdf, letterhead);
  return { pdf, overflow };
}

export function buildPaymentReceiptEmailHtml(input: PaymentReceiptInput) {
  const formattedAmount = formatPaymentAmount(input.amount, input.currency);
  const paymentDate = input.paymentDate.toLocaleString("fr-FR");
  const purpose = input.complement?.purpose?.trim() || null;
  const baseCopy = paymentReceiptCopyForVisa(input.visaType, input.destination);
  const copy = purpose
    ? { ...baseCopy, emailFeesLine: `Paiement reçu pour : ${purpose}.`, emailImportant: "ce reçu atteste uniquement du paiement reçu pour l'objet indiqué ; il ne garantit aucun visa, emploi, admission, délai ou résultat et ne modifie pas le solde des frais d'ouverture.", steps: [] as string[] }
    : baseCopy;
  const natureText = paymentNatureSentence({ nature: input.paymentNature, amount: input.amount, currency: input.currency, balanceDue: input.balanceDue });
  const natureHtml = !input.complement && input.paymentNature && natureText
    ? `<p style="padding:12px;background:#eff6ff;border-left:4px solid #2563eb;font-size:13px"><strong>${escapeHtml(PAYMENT_NATURE_LABELS[input.paymentNature])}.</strong> ${escapeHtml(natureText)}</p>`
    : "";
  const refundHtml = !input.complement && input.refundMention
    ? `<p style="padding:12px;background:#f8fafc;border-left:4px solid #475569;font-size:13px"><strong>${escapeHtml(input.refundMention)}</strong></p>`
    : "";
  const rectificationHtml = input.rectification
    ? `<p style="padding:12px;background:#fff7ed;border-left:4px solid #c2410c;font-size:13px"><strong>Reçu rectificatif n°${input.rectification.number}.</strong> Il annule et remplace le reçu envoyé le ${escapeHtml(input.rectification.replacesSentAt.toLocaleDateString("fr-FR", { timeZone: "Africa/Douala" }))}. Seul le présent reçu fait foi.</p>`
    : "";
  const complementHtml = input.complement
    ? `<p style="padding:12px;background:#ecfdf5;border-left:4px solid #059669;font-size:13px"><strong>${input.complement.purpose ? "Reçu de paiement" : "Versement complémentaire"} n°${input.complement.number}.</strong> ${escapeHtml(input.complement.situation)}</p>`
    : "";
  const verificationHtml = input.verification
    ? `<p style="font-size:12px;color:#475569">Authenticité : code <strong>${escapeHtml(input.verification.code)}</strong> — vérifiable sur <a href="${escapeHtml(input.verification.url)}">www.3mtravelagency.com/verifier-document</a>.</p>`
    : "";
  const stepsHtml = copy.steps.length
    ? `<p style="font-size:13px;margin-bottom:4px"><strong>Étapes de votre procédure :</strong></p><ol style="font-size:13px;margin-top:0">${copy.steps.map((label) => `<li>${escapeHtml(label)}</li>`).join("")}</ol>`
    : "";
  const approvalHtml = input.receiptApprovedAt && input.receiptSignatureLabel && input.receiptSignatureHash
    ? `<div style="margin:18px 0;padding:14px;border:1px solid #93c5fd;border-radius:10px;background:#eff6ff;color:#1e3a8a"><strong>Reçu validé électroniquement par l’agence</strong><br/><span style="font-size:12px">${escapeHtml(input.receiptSignatureLabel)} · ${escapeHtml(input.receiptApprovedAt.toLocaleString("fr-FR"))}</span><br/><span style="font-size:11px">Empreinte : ${escapeHtml(input.receiptSignatureHash.slice(0, 24))}…</span></div>`
    : "";
  const body = `<p>Bonjour ${escapeHtml(input.fullName)},</p><p>Nous vous confirmons l’enregistrement de votre paiement de <strong>${formattedAmount}</strong> pour le dossier <strong>${escapeHtml(input.dossierNumber)}</strong>.</p><div style="margin:20px 0;padding:16px;border:1px solid #bbf7d0;border-radius:10px;background:#ecfdf5;color:#065f46"><strong>Frais concernés :</strong><br/>${escapeHtml(copy.emailFeesLine)}<br/><span style="font-size:13px">Paiement confirmé le ${paymentDate} · ${escapeHtml(input.paymentMethod)}</span></div>${rectificationHtml}${complementHtml}${natureHtml}${refundHtml}${stepsHtml}${verificationHtml}${purpose ? "" : "<p>Les diligences peuvent aboutir ou ne pas aboutir. Des démarches complémentaires ou une réorientation peuvent être envisagées avec vous jusqu’à l’aboutissement ou la clôture convenue du mandat, selon votre éligibilité et les conditions applicables.</p>"}<p style="padding:14px;background:#fff7ed;border-left:4px solid #d97706;font-size:13px"><strong>Information importante :</strong> ${escapeHtml(copy.emailImportant)}</p>${purpose ? "" : "<p>Les frais d’ouverture et de traitement sont non remboursables après le début des diligences administratives et de préparation, sauf disposition impérative contraire applicable au dossier. Un protocole d’accord distinct pourra être signé pour lancer la procédure complète selon votre type de visa.</p>"}${approvalHtml}<p>Votre dossier reste suivi par un conseiller 3M TRAVEL AGENCY. Consultez votre espace candidat pour les prochaines étapes et les documents disponibles.</p>`;
  return renderBrandedEmailHtml({
    title: input.complement ? (input.complement.purpose ? `Reçu de paiement n°${input.complement.number}` : `Reçu complémentaire n°${input.complement.number}`) : input.rectification ? `Reçu rectificatif n°${input.rectification.number}` : "Reçu de confirmation de paiement",
    preheader: `Paiement de ${formattedAmount} confirmé pour le dossier ${input.dossierNumber}`,
    reference: input.dossierNumber,
    serviceFocus: serviceFocusLabel(input.visaType, input.destination),
    bodyHtml: body,
    cta: { label: "Accéder à mon espace", url: "https://www.3mtravelagency.com/mon-espace?section=dossier" },
  });
}

export const PAYMENT_RECEIPT_AGENCY = AGENCY;
