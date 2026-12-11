/**
 * WhatsApp automatique au changement d'étape d'un dossier : mêmes règles que les rappels existants
 * (pièces manquantes, passeport, relevé bancaire) : on écrit sauf refus explicite du candidat
 * (candidate_notification_prefs.whatsapp_opt_in = 0), jamais pendant ses heures de silence, et seulement si Twilio
 * est configuré (aucun faux « envoyé » en simulation). Une même étape d'un même dossier n'est envoyée qu'une fois par 24 h.
 */
export type StageWhatsAppSkipReason = "refus_candidat" | "heures_de_silence" | "twilio_non_configure" | "numero_invalide" | "deja_envoye" | "non_demande";

export const STAGE_WHATSAPP_SKIP_LABELS: Record<StageWhatsAppSkipReason, string> = {
  refus_candidat: "le candidat a refusé les messages WhatsApp",
  heures_de_silence: "heures de silence choisies par le candidat",
  twilio_non_configure: "WhatsApp (Twilio) n'est pas configuré",
  numero_invalide: "numéro WhatsApp manquant ou invalide",
  deja_envoye: "cette étape lui a déjà été envoyée dans les dernières 24 h",
  non_demande: "prévenir le client n'était pas coché",
};

export const STAGE_WHATSAPP_DEDUP_MS = 24 * 60 * 60 * 1000;

/** Heures de silence (heure de Douala, 0-23) ; plage vide ou incomplète = aucune. Gère le passage de minuit. */
export function inQuietHours(from: number | null | undefined, to: number | null | undefined, hour: number): boolean {
  if (from === null || from === undefined || to === null || to === undefined || from === to) return false;
  return from < to ? hour >= from && hour < to : hour >= from || hour < to;
}

/** Heure de Douala (UTC+1, sans heure d'été). */
export const doualaHour = (now: Date) => (now.getUTCHours() + 1) % 24;

export type StageWhatsAppInput = {
  notifyRequested: boolean;
  /** null = pas de choix exprimé ; 0 = refus ; 1 = accord. */
  whatsappOptIn: number | null | undefined;
  quietFrom?: number | null;
  quietTo?: number | null;
  twilioConfigured: boolean;
  phoneValid: boolean;
  lastSentAt?: Date | string | null;
  now?: Date;
};

export function decideStageWhatsApp(input: StageWhatsAppInput): { send: true } | { send: false; reason: StageWhatsAppSkipReason } {
  const now = input.now ?? new Date();
  if (!input.notifyRequested) return { send: false, reason: "non_demande" };
  if (input.whatsappOptIn === 0) return { send: false, reason: "refus_candidat" };
  if (!input.twilioConfigured) return { send: false, reason: "twilio_non_configure" };
  if (!input.phoneValid) return { send: false, reason: "numero_invalide" };
  if (inQuietHours(input.quietFrom, input.quietTo, doualaHour(now))) return { send: false, reason: "heures_de_silence" };
  if (input.lastSentAt) {
    const last = new Date(input.lastSentAt).getTime();
    if (Number.isFinite(last) && now.getTime() - last < STAGE_WHATSAPP_DEDUP_MS) return { send: false, reason: "deja_envoye" };
  }
  return { send: true };
}
