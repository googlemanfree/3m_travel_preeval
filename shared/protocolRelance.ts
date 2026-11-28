/**
 * Relance automatique du protocole d'accord envoyé mais pas encore signé.
 * Calculs purs : le service charge les dossiers, ce module décide qui relancer, à quelle étape, avec quel message.
 *
 * Cadence : J+2, J+5 puis J+10 après l'envoi du protocole (ou son dernier renvoi), 3 relances au maximum, 48 h minimum entre deux
 * relances (manuelles ou automatiques). On s'arrête dès que le protocole est signé. Au-delà de 45 jours, un conseiller reprend la main.
 */

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

export const PROTOCOL_RELANCE_DAYS = [2, 5, 10] as const;
export const PROTOCOL_RELANCE_MAX = PROTOCOL_RELANCE_DAYS.length;
export const PROTOCOL_RELANCE_MIN_GAP_HOURS = 48;
export const PROTOCOL_RELANCE_MAX_AGE_DAYS = 45;

export type ProtocolReminderState = { at?: string; count?: number };

export type ProtocolRelanceRow = {
  /** Date d'envoi (ou de dernier renvoi) du lot reçu + protocole. */
  packageSentAt: string | null;
  signed: boolean;
  paymentConfirmed: boolean;
  /** Au moins un canal joignable (e-mail, espace client ou WhatsApp). */
  reachable: boolean;
};

export type ProtocolRelancePlan =
  | { due: true; step: 1 | 2 | 3 }
  | { due: false; reason: "not_paid" | "not_sent" | "signed" | "unreachable" | "too_old" | "max_reached" | "too_early" | "cooldown" };

export function planProtocolRelance(row: ProtocolRelanceRow, reminder: ProtocolReminderState | undefined, now: Date = new Date()): ProtocolRelancePlan {
  if (!row.paymentConfirmed) return { due: false, reason: "not_paid" };
  if (!row.packageSentAt) return { due: false, reason: "not_sent" };
  if (row.signed) return { due: false, reason: "signed" };
  if (!row.reachable) return { due: false, reason: "unreachable" };
  const age = now.getTime() - new Date(row.packageSentAt).getTime();
  if (age > PROTOCOL_RELANCE_MAX_AGE_DAYS * DAY) return { due: false, reason: "too_old" };
  const done = reminder?.count ?? 0;
  if (done >= PROTOCOL_RELANCE_MAX) return { due: false, reason: "max_reached" };
  if (age < PROTOCOL_RELANCE_DAYS[done] * DAY) return { due: false, reason: "too_early" };
  if (reminder?.at && now.getTime() - new Date(reminder.at).getTime() < PROTOCOL_RELANCE_MIN_GAP_HOURS * HOUR) return { due: false, reason: "cooldown" };
  return { due: true, step: (done + 1) as 1 | 2 | 3 };
}

export type ProtocolRelanceMessage = { title: string; body: string; whatsapp: string };

const DISCLAIMER = "Le protocole précise le cadre de l'accompagnement ; il ne garantit aucune décision des autorités.";

export function buildProtocolRelanceMessage(input: { step: 1 | 2 | 3; firstName: string; dossierNumber: string; signUrl: string }): ProtocolRelanceMessage {
  const hello = input.firstName.trim() ? `Bonjour ${input.firstName.trim()}` : "Bonjour";
  const ref = input.dossierNumber ? ` (dossier ${input.dossierNumber})` : "";
  if (input.step === 1) {
    const title = "Votre protocole d'accord est à signer";
    const lead = `${hello}, votre paiement est confirmé et le protocole d'accord N°01${ref} vous attend dans votre espace client.`;
    return {
      title,
      body: `${lead} Lisez-le puis signez-le en ligne : le traitement de votre dossier se poursuit dès la signature. ${DISCLAIMER}`,
      whatsapp: `${lead} Lisez-le puis signez-le en ligne : ${input.signUrl}\n\n3M TRAVEL AGENCY`,
    };
  }
  if (input.step === 2) {
    const title = "Rappel : protocole d'accord à signer";
    const lead = `${hello}, nous revenons vers vous : le protocole d'accord N°01${ref} n'est pas encore signé.`;
    return {
      title,
      body: `${lead} Une question sur une clause ? Répondez à ce message : un conseiller vous l'explique avant la signature. ${DISCLAIMER}`,
      whatsapp: `${lead} Une question ? Répondez ici, un conseiller vous répond. Pour signer : ${input.signUrl}\n\n3M TRAVEL AGENCY`,
    };
  }
  const title = "Dernier rappel : protocole d'accord";
  const lead = `${hello}, c'est notre dernier message automatique : le protocole d'accord N°01${ref} reste à signer.`;
  return {
    title,
    body: `${lead} Si un point vous bloque, dites-le-nous : un conseiller peut en discuter avec vous. Sans réponse de votre part, nous ne vous relancerons plus automatiquement. ${DISCLAIMER}`,
    whatsapp: `${lead} Un point vous bloque ? Répondez ici. Pour signer : ${input.signUrl}\n\n3M TRAVEL AGENCY`,
  };
}
