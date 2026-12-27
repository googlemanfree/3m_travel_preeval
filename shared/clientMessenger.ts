/**
 * Messagerie clients de l'administration (présentation « WhatsApp ») : calculs purs, testés sans base.
 */

/** Fenêtre des alertes : un message plus ancien reste dans la conversation, mais ne fait plus clignoter la pastille. */
export const MESSENGER_ALERT_WINDOW_DAYS = 60;
export const MESSENGER_REPLY_MAX = 4000;
export const MESSENGER_FILTERS = ["all", "unread", "waiting"] as const;
export type MessengerFilter = (typeof MESSENGER_FILTERS)[number];
export const MESSENGER_FILTER_LABELS: Record<MessengerFilter, string> = { all: "Toutes", unread: "Non lues", waiting: "Sans réponse" };

/** Initiales pour la pastille du contact (« Aline Mbarga » → « AM »). */
export function contactInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return "?";
  return (words.length === 1 ? words[0].slice(0, 2) : words[0][0] + words[words.length - 1][0]).toUpperCase();
}

export function messageExcerpt(content: string, attachmentName?: string | null, max = 90): string {
  const text = content.replace(/\s+/g, " ").trim();
  const body = text === "Pièce jointe envoyée." && attachmentName ? "" : text;
  const label = attachmentName ? `📎 ${attachmentName}${body ? ` · ${body}` : ""}` : body;
  return label.length > max ? `${label.slice(0, max - 1).trimEnd()}…` : label;
}

const doualaDay = (date: Date) => date.toLocaleDateString("fr-CA", { timeZone: "Africa/Douala" });

/** Heure pour aujourd'hui, « Hier », puis la date courte : même lecture que dans une messagerie de téléphone. */
export function conversationTime(value: Date | string, now = new Date()): string {
  const date = new Date(value);
  const day = doualaDay(date);
  if (day === doualaDay(now)) return date.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Douala" });
  if (day === doualaDay(new Date(now.getTime() - 86_400_000))) return "Hier";
  return date.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "2-digit", timeZone: "Africa/Douala" });
}

export function daySeparator(value: Date | string, now = new Date()): string {
  const date = new Date(value);
  const day = doualaDay(date);
  if (day === doualaDay(now)) return "Aujourd'hui";
  if (day === doualaDay(new Date(now.getTime() - 86_400_000))) return "Hier";
  return date.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Douala" });
}

/** « Merci », « ok », « bien reçu » : le client clôt l'échange, il n'attend pas de réponse. */
export function isClosingMessage(content: string): boolean {
  const text = content.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z\s]/g, " ").replace(/\s+/g, " ").trim();
  return /^(ok|okay|d accord|entendu|parfait|bien recu|c est note|note|merci|thanks|thank you|super)( (ok|d accord|merci|beaucoup|bien|infiniment|a vous|pour (tout|votre reponse|votre retour)|monsieur|madame|bonne (journee|soiree)|very much|so much))*$/.test(text);
}

export type MessengerStage = "sent" | "read";
/** Coches de nos messages : ✓ déposé dans l'espace client, ✓✓ lu par le client. */
export const advisorMessageStage = (message: { senderRole?: string; isRead?: boolean }): MessengerStage | null => (message.senderRole !== "advisor" ? null : message.isRead ? "read" : "sent");
