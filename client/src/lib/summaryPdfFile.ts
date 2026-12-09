/**
 * Ouvre la fiche synthèse renvoyée par le serveur : lien signé (PDF français validé) ou PDF produit à la demande
 * (version anglaise, en base64). Un onglet sur une URL « data: » est bloqué par les navigateurs : on passe par un Blob.
 */
export type SummaryPdfFile = { url: string | null; pdfBase64: string | null; filename: string };

export function openSummaryPdfFile(file: SummaryPdfFile): void {
  if (file.url) {
    window.open(file.url, "_blank", "noopener,noreferrer");
    return;
  }
  if (!file.pdfBase64) return;
  const bytes = Uint8Array.from(atob(file.pdfBase64), (character) => character.charCodeAt(0));
  const blobUrl = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
  const link = document.createElement("a");
  link.href = blobUrl;
  link.download = file.filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
}
