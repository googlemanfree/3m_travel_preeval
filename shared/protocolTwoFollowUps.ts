/**
 * Suivi du second protocole d'accord (N°02) pour l'équipe : signatures récentes (à connaître) et propositions restées sans signature
 * depuis 7 jours (à relancer, message prérédigé, envoi manuel). Fonctions pures ; la lecture est dans services/protocolTwoFollowUps.ts.
 */
export const PROTOCOL_TWO_WAITING_DAYS = 7;
export const PROTOCOL_TWO_RECENT_DAYS = 14;

export type ProtocolTwoRow = {
  ref: string;
  fullName: string;
  phone: string | null;
  employer: string;
  position: string;
  /** ISO 8601 */
  readyAt: string;
  signedAt: string | null;
};

const DAY = 86_400_000;
const time = (value: string) => new Date(value).getTime();

export function classifyProtocolTwo(rows: ProtocolTwoRow[], now = new Date()) {
  const recentlySigned = rows
    .filter((row) => row.signedAt && Number.isFinite(time(row.signedAt)) && now.getTime() - time(row.signedAt) <= PROTOCOL_TWO_RECENT_DAYS * DAY)
    .sort((a, b) => String(b.signedAt).localeCompare(String(a.signedAt)));
  const waiting = rows
    .filter((row) => !row.signedAt && Number.isFinite(time(row.readyAt)) && now.getTime() - time(row.readyAt) >= PROTOCOL_TWO_WAITING_DAYS * DAY)
    .sort((a, b) => a.readyAt.localeCompare(b.readyAt));
  return { recentlySigned, waiting };
}

export function daysSince(value: string, now = new Date()): number {
  return Math.max(0, Math.floor((now.getTime() - time(value)) / DAY));
}

/** Rappel factuel au candidat : sans promesse de visa, d'emploi ni de délai. */
export function buildProtocolTwoReminderMessage(input: { fullName: string; employer: string; position: string; url: string }): string {
  const first = input.fullName.trim().split(/\s+/)[0];
  const hello = first ? `Bonjour ${first},` : "Bonjour,";
  return `${hello}\n\nVotre sélection pour le poste « ${input.position} » chez « ${input.employer} » a été confirmée : le Protocole d’accord N°02 vous attend dans votre espace candidat. Connectez-vous pour le lire et le signer.\nLien : ${input.url}\n\nLes décisions finales restent celles des autorités et des partenaires. Merci, l’équipe 3M TRAVEL AGENCY.`;
}
