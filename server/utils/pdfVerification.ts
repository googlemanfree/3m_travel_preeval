import type { jsPDF } from "jspdf";

export type PdfVerification = { code: string; url: string; qrDataUri: string; /** Aperçu : emplacement visible, sans code (il est généré à l'envoi). */ preview?: boolean };

export const PREVIEW_VERIFICATION: PdfVerification = { code: "", url: "", qrDataUri: "", preview: true };

/** QR code + code de vérification, en bas du document (la page publique « Vérifier un document » confirme son authenticité). */
export function drawVerificationBlock(pdf: jsPDF, x: number, y: number, verification: PdfVerification): number {
  if (verification.preview) {
    pdf.setDrawColor(148, 163, 184);
    pdf.setLineDashPattern([1.5, 1.5], 0);
    pdf.rect(x, y, 22, 22);
    pdf.setLineDashPattern([], 0);
    pdf.setTextColor(100, 116, 139);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(7);
    pdf.text("QR code", x + 11, y + 11, { align: "center" });
    pdf.setFont("helvetica", "normal");
    pdf.text("à l'envoi", x + 11, y + 15, { align: "center" });
    pdf.setTextColor(30, 41, 59);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(8.5);
    pdf.text("Vérifier l’authenticité de ce document", x + 26, y + 6);
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(8);
    pdf.text("Le QR code et le code de vérification sont générés à l’envoi du document.", x + 26, y + 11);
    return y + 24;
  }
  try {
    pdf.addImage(verification.qrDataUri, "PNG", x, y, 22, 22);
  } catch (error) {
    console.warn("[pdfVerification] QR code non intégré", error instanceof Error ? error.message : error);
  }
  pdf.setTextColor(30, 41, 59);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(8.5);
  pdf.text("Vérifier l’authenticité de ce document", x + 26, y + 6);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(8);
  pdf.text(`Code : ${verification.code}`, x + 26, y + 11);
  pdf.text("Scannez le QR code ou saisissez le code sur www.3mtravelagency.com/verifier-document", x + 26, y + 16);
  return y + 24;
}

/**
 * QR code en haut à droite de la PREMIÈRE page (jamais relégué en fin de document, où une page supplémentaire le rend invisible) :
 * carré de 22 mm, code et adresse de vérification dessous. Renvoie la hauteur occupée (mm).
 */
export function drawVerificationCorner(pdf: jsPDF, xRight: number, y: number, verification: PdfVerification, size = 22): number {
  const x = xRight - size;
  if (verification.preview) {
    pdf.setDrawColor(148, 163, 184);
    pdf.setLineDashPattern([1.5, 1.5], 0);
    pdf.rect(x, y, size, size);
    pdf.setLineDashPattern([], 0);
    pdf.setTextColor(100, 116, 139);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(7);
    pdf.text("QR code", x + size / 2, y + size / 2 - 1, { align: "center" });
    pdf.setFont("helvetica", "normal");
    pdf.text("généré à l'envoi", x + size / 2, y + size / 2 + 3, { align: "center" });
    pdf.setFontSize(6);
    pdf.text("Vérification d'authenticité", x + size / 2, y + size + 3.5, { align: "center" });
    return size + 6;
  }
  try {
    pdf.addImage(verification.qrDataUri, "PNG", x, y, size, size);
  } catch (error) {
    console.warn("[pdfVerification] QR code non intégré", error instanceof Error ? error.message : error);
  }
  pdf.setTextColor(30, 41, 59);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(7);
  pdf.text(verification.code, x + size / 2, y + size + 3.2, { align: "center" });
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(5.5);
  pdf.text("Vérifier : 3mtravelagency.com/verifier-document", x + size / 2, y + size + 6.2, { align: "center" });
  return size + 8;
}
