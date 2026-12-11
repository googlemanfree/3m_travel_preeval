import { downloadHrefFor, storageKeyFromStoredUrl } from "../../shared/storedFileUrl";
import { storageGetSignedUrl } from "../storage";

/**
 * Pièce jointe d'un message conseiller → candidat (fiche 360).
 *  - l'e-mail contient le fichier lui-même (quand il est lisible dans notre stockage) ET un lien de téléchargement absolu ;
 *  - la messagerie de l'espace candidat affiche un bouton « Télécharger » (voir ClientMessagesPanel).
 */

export const EMAIL_ATTACHMENT_MAX_BYTES = 15 * 1024 * 1024;

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char] as string));

export function siteBaseUrl(): string {
  return (process.env.SITE_URL || "https://www.3mtravelagency.com").replace(/\/+$/, "");
}

/** Lien absolu de téléchargement (relais « ?download=1 » pour notre stockage, https inchangé, sinon null). */
export function absoluteAttachmentHref(url: string | null | undefined, name?: string | null, base = siteBaseUrl()): string | null {
  if (!url) return null;
  if (/^https?:\/\//i.test(url)) return url;
  if (storageKeyFromStoredUrl(url) === null) return null;
  return `${base}${downloadHrefFor(url, name)}`;
}

export function attachmentEmailHtml(url: string | null | undefined, name: string | null | undefined, base = siteBaseUrl()): string {
  const href = absoluteAttachmentHref(url, name, base);
  if (!href || !name) return "";
  return `<p><strong>Document joint :</strong> <a href="${escapeHtml(href)}" target="_blank" rel="noopener">${escapeHtml(name)}</a> (également joint à cet e-mail et disponible dans la messagerie de votre espace).</p>`;
}

/** Contenu du fichier pour le joindre à l'e-mail ; null si illisible ou trop lourd (le lien suffit alors). */
export async function loadAttachmentForEmail(url: string | null | undefined, name: string | null | undefined, mimeType?: string | null): Promise<{ filename: string; content: Buffer; contentType?: string } | null> {
  const key = storageKeyFromStoredUrl(url);
  if (!key || !name) return null;
  try {
    const signed = await storageGetSignedUrl(key);
    const response = await fetch(signed);
    if (!response.ok) return null;
    const length = Number(response.headers.get("content-length") || 0);
    if (length > EMAIL_ATTACHMENT_MAX_BYTES) return null;
    const content = Buffer.from(await response.arrayBuffer());
    if (content.length === 0 || content.length > EMAIL_ATTACHMENT_MAX_BYTES) return null;
    return { filename: name, content, contentType: mimeType || undefined };
  } catch (error) {
    console.warn("[CandidateMessageAttachment] fichier non joint à l'e-mail :", error instanceof Error ? error.message : error);
    return null;
  }
}

/** Notification (cloche) d'un message qui porte un document : le titre dit qu'il y a un document à ouvrir. */
export function attachmentNotification(name: string, messageBody: string): { type: string; title: string; body: string; actionUrl: string } {
  const excerpt = messageBody.length > 280 ? `${messageBody.slice(0, 277)}…` : messageBody;
  return {
    type: "admin_document_shared",
    title: "Nouveau document de 3M TRAVEL AGENCY",
    body: `Votre conseiller vous a envoyé « ${name} ». Ouvrez votre messagerie pour le télécharger.\n\n${excerpt}`,
    actionUrl: "/mon-espace?section=messages",
  };
}
