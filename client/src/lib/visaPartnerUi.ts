import { VISA_UPLOAD, type InvoiceState, type VisaDossierStatus } from "@shared/visaPartners";

export const DOSSIER_TONE: Record<VisaDossierStatus, string> = { submitted: "bg-blue-100 text-blue-950", needs_info: "bg-amber-100 text-amber-950", in_progress: "bg-violet-100 text-violet-950", delivered: "bg-emerald-100 text-emerald-900", closed: "bg-slate-200 text-slate-800", declined: "bg-rose-100 text-rose-900" };
export const INVOICE_TONE: Record<InvoiceState, string> = { cancelled: "bg-slate-200 text-slate-800", paid: "bg-emerald-100 text-emerald-900", partial: "bg-amber-100 text-amber-950", overdue: "bg-rose-100 text-rose-900", due: "bg-blue-100 text-blue-950" };

/** Fichier choisi → base64 pour l'envoi ; le poids est vérifié avant, pour ne pas faire patienter sur un envoi voué au refus. */
export function readVisaFile(file: File): Promise<{ fileName: string; base64: string }> {
  if (file.size > VISA_UPLOAD.maxBytes) return Promise.reject(new Error(`« ${file.name} » dépasse 10 Mo.`));
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(`« ${file.name} » n'a pas pu être lu.`));
    reader.onload = () => resolve({ fileName: file.name.slice(0, 255), base64: String(reader.result).split(",")[1] ?? "" });
    reader.readAsDataURL(file);
  });
}
export const VISA_FILE_ACCEPT = "application/pdf,image/jpeg,image/png";

/** Affiche un PDF reçu en base64 (aperçu non enregistré). */
export function openBase64Pdf(base64: string, fileName: string): void {
  const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** L'onglet est ouvert tout de suite, pendant le geste : après l'attente du serveur, un téléphone bloquerait la fenêtre. */
export async function openSignedUrl(load: () => Promise<{ url: string }>): Promise<void> {
  const tab = window.open("about:blank", "_blank");
  try {
    const { url } = await load();
    if (tab) { tab.opener = null; tab.location.href = url; } else window.location.href = url;
  } catch (error) {
    tab?.close();
    throw error;
  }
}
