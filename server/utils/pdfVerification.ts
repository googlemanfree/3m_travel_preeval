import type { jsPDF } from "jspdf";

export type PdfVerification = { code: string; url: string; qrDataUri: string };

/** QR code + code de vérification, en bas du document (la page publique « Vérifier un document » confirme son authenticité). */
export function drawVerificationBlock(pdf: jsPDF, x: number, y: number, verification: PdfVerification): number {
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
