/**
 * Relances automatiques des candidats inactifs : réglages communs et décision par canal (module pur, testé sans base).
 *
 * Quatre relances existent déjà et gardent leur propre calendrier :
 *  - pièces manquantes (server/scheduled/documentReminderJob.ts : J+3, J+7, J+14 après la dernière activité) ;
 *  - solde des frais d'ouverture (server/scheduled/balanceDueReminders.ts : J-3, J, J+7, J+14 autour de l'échéance saisie) ;
 *  - rendez-vous de consultation (server/services/consultationSlots.ts : la veille, une seule fois) ;
 *  - message du conseiller non lu (server/scheduled/messageFollowUps.ts : une seule fois, après 2 jours).
 * Ce module ajoute par-dessus : un interrupteur général, un interrupteur par type et par canal, un plafond de relances par
 * candidat sur 7 jours glissants (tous types confondus), et la même règle partout pour WhatsApp (refus du candidat, heures
 * de silence). Rien ici ne crée de relance : une relance n'existe que si une pièce, un solde ou un rendez-vous réels l'exigent.
 */

export const RELANCE_KINDS = ["documents", "paiement", "rendez_vous", "message"] as const;
export type RelanceKind = (typeof RELANCE_KINDS)[number];
export const RELANCE_KIND_LABELS: Record<RelanceKind, string> = { documents: "Pièces manquantes", paiement: "Solde à régler", rendez_vous: "Rendez-vous", message: "Message non lu" };

export const RELANCE_CHANNELS = ["email", "whatsapp"] as const;
export type RelanceChannel = (typeof RELANCE_CHANNELS)[number];
export const RELANCE_CHANNEL_LABELS: Record<RelanceChannel, string> = { email: "E-mail", whatsapp: "WhatsApp" };

export type RelanceSettings = {
  /** Interrupteur général : coupé, aucune relance automatique ne part (les envois manuels restent possibles). */
  enabled: boolean;
  kinds: Record<RelanceKind, boolean>;
  channels: Record<RelanceChannel, boolean>;
  /** Relances au plus par candidat sur 7 jours glissants, tous types confondus (une relance = e-mail et WhatsApp du même rappel). */
  maxPerWeek: number;
  /** Pièces manquantes : jours d'inactivité avant chaque relance (3 relances au plus). */
  documentScheduleDays: number[];
  /** Pièces manquantes : écart minimal entre deux relances. */
  minDaysBetween: number;
};

export const DEFAULT_RELANCE_SETTINGS: RelanceSettings = {
  enabled: true,
  // « message » reste coupé tant que la direction ne l'active pas : rien de nouveau ne part à la mise en ligne.
  kinds: { documents: true, paiement: true, rendez_vous: true, message: false },
  channels: { email: true, whatsapp: true },
  maxPerWeek: 2,
  documentScheduleDays: [3, 7, 14],
  minDaysBetween: 3,
};

export const RELANCE_LIMITS = { maxPerWeek: { min: 1, max: 5 }, scheduleDay: { min: 1, max: 60 }, minDaysBetween: { min: 1, max: 14 }, scheduleLength: 3 } as const;

const clampInt = (value: unknown, min: number, max: number, fallback: number): number => {
  const number = Math.round(Number(value));
  return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback;
};
const bool = (value: unknown, fallback: boolean): boolean => (typeof value === "boolean" ? value : fallback);

/** Réglages lus en base (JSON libre) ramenés à des valeurs sûres ; tout champ absent garde sa valeur par défaut. */
export function sanitizeRelanceSettings(raw: unknown): RelanceSettings {
  const input = raw && typeof raw === "object" ? (raw as Partial<Record<keyof RelanceSettings, unknown>>) : {};
  const kinds = (input.kinds && typeof input.kinds === "object" ? input.kinds : {}) as Partial<Record<RelanceKind, unknown>>;
  const channels = (input.channels && typeof input.channels === "object" ? input.channels : {}) as Partial<Record<RelanceChannel, unknown>>;
  const rawDays = Array.isArray(input.documentScheduleDays) ? input.documentScheduleDays : DEFAULT_RELANCE_SETTINGS.documentScheduleDays;
  const days = Array.from(new Set(rawDays.map(Number).filter((day) => Number.isFinite(day) && day >= 1).map((day) => clampInt(day, RELANCE_LIMITS.scheduleDay.min, RELANCE_LIMITS.scheduleDay.max, 0))))
    .sort((a, b) => a - b)
    .slice(0, RELANCE_LIMITS.scheduleLength);
  return {
    enabled: bool(input.enabled, DEFAULT_RELANCE_SETTINGS.enabled),
    kinds: Object.fromEntries(RELANCE_KINDS.map((kind) => [kind, bool(kinds[kind], DEFAULT_RELANCE_SETTINGS.kinds[kind])])) as Record<RelanceKind, boolean>,
    channels: Object.fromEntries(RELANCE_CHANNELS.map((channel) => [channel, bool(channels[channel], DEFAULT_RELANCE_SETTINGS.channels[channel])])) as Record<RelanceChannel, boolean>,
    maxPerWeek: clampInt(input.maxPerWeek, RELANCE_LIMITS.maxPerWeek.min, RELANCE_LIMITS.maxPerWeek.max, DEFAULT_RELANCE_SETTINGS.maxPerWeek),
    documentScheduleDays: days.length ? days : [...DEFAULT_RELANCE_SETTINGS.documentScheduleDays],
    minDaysBetween: clampInt(input.minDaysBetween, RELANCE_LIMITS.minDaysBetween.min, RELANCE_LIMITS.minDaysBetween.max, DEFAULT_RELANCE_SETTINGS.minDaysBetween),
  };
}

/** Raisons de non-envoi, telles qu'écrites dans le journal des relances. */
export const RELANCE_SKIP_REASONS = [
  "relances_coupees", "type_coupe", "canal_coupe", "plafond_hebdo", "refus_candidat", "emails_coupes", "heures_de_silence", "numero_invalide", "whatsapp_non_configure", "desinscrit",
] as const;
export type RelanceSkipReason = (typeof RELANCE_SKIP_REASONS)[number];
export const RELANCE_SKIP_LABELS: Record<RelanceSkipReason, string> = {
  relances_coupees: "relances automatiques coupées",
  type_coupe: "ce type de relance est coupé",
  canal_coupe: "ce canal est coupé",
  plafond_hebdo: "plafond de relances de la semaine atteint",
  refus_candidat: "le candidat refuse les messages WhatsApp",
  emails_coupes: "le candidat a coupé les e-mails non indispensables",
  heures_de_silence: "heures de silence du candidat",
  numero_invalide: "numéro WhatsApp manquant ou invalide",
  whatsapp_non_configure: "WhatsApp (Twilio) n'est pas configuré",
  desinscrit: "le candidat s'est désinscrit des rappels",
};

/** Préférences du candidat (candidate_notification_prefs) ; null = aucune préférence enregistrée. */
export type RelancePrefs = {
  emailEnabled?: number | null;
  /** null = pas de choix exprimé ; 0 = refus ; 1 = accord. */
  whatsappOptIn?: number | null;
  quietFrom?: number | null;
  quietTo?: number | null;
  /** Désinscription par le lien signé des e-mails de rappel (pièces manquantes). */
  stopLink?: boolean;
} | null;

export type ChannelDecision = { send: true; reason?: undefined } | { send: false; reason: RelanceSkipReason };
export type RelanceDecision = { email: ChannelDecision; whatsapp: ChannelDecision; /** false : rien ne part, la relance n'est pas comptée. */ any: boolean };

export function inQuietHours(from: number | null | undefined, to: number | null | undefined, hour: number): boolean {
  if (from === null || from === undefined || to === null || to === undefined || from === to) return false;
  return from < to ? hour >= from && hour < to : hour >= from || hour < to;
}

/** Heure de Douala (UTC+1, sans heure d'été). */
export const doualaHour = (now: Date): number => (now.getUTCHours() + 1) % 24;

/**
 * Canaux à utiliser pour une relance due (la relance elle-même — pièce, solde, rendez-vous — est décidée par son job).
 * Le refus WhatsApp du candidat (PR 361 : whatsapp_opt_in = 0) et ses heures de silence passent toujours avant les réglages.
 */
export function decideRelanceChannels(input: {
  settings: RelanceSettings;
  kind: RelanceKind;
  prefs: RelancePrefs;
  /** Relances déjà envoyées à ce candidat sur 7 jours glissants (tous types). */
  sentLast7Days: number;
  phoneValid: boolean;
  whatsappConfigured: boolean;
  now: Date;
}): RelanceDecision {
  const { settings, prefs } = input;
  const both = (reason: RelanceSkipReason): RelanceDecision => ({ email: { send: false, reason }, whatsapp: { send: false, reason }, any: false });
  if (!settings.enabled) return both("relances_coupees");
  if (!settings.kinds[input.kind]) return both("type_coupe");
  if (prefs?.stopLink) return both("desinscrit");
  if (input.sentLast7Days >= settings.maxPerWeek) return both("plafond_hebdo");
  const quiet = inQuietHours(prefs?.quietFrom, prefs?.quietTo, doualaHour(input.now));

  let email: ChannelDecision = { send: true };
  if (!settings.channels.email) email = { send: false, reason: "canal_coupe" };
  else if (prefs?.emailEnabled === 0) email = { send: false, reason: "emails_coupes" };
  else if (quiet) email = { send: false, reason: "heures_de_silence" };

  let whatsapp: ChannelDecision = { send: true };
  if (!settings.channels.whatsapp) whatsapp = { send: false, reason: "canal_coupe" };
  else if (prefs?.whatsappOptIn === 0) whatsapp = { send: false, reason: "refus_candidat" };
  else if (!input.whatsappConfigured) whatsapp = { send: false, reason: "whatsapp_non_configure" };
  else if (!input.phoneValid) whatsapp = { send: false, reason: "numero_invalide" };
  else if (quiet) whatsapp = { send: false, reason: "heures_de_silence" };

  return { email, whatsapp, any: email.send || whatsapp.send };
}

/** Message WhatsApp du rappel de solde : montant et échéance réels (saisis par un agent), jamais de pénalité inventée. */
export function buildBalanceReminderWhatsApp(input: { fullName: string; dossierNumber: string; balanceLabel: string; dueLabel: string | null; late: boolean; clientSpaceUrl: string }): string {
  const name = input.fullName.trim();
  const due = input.dueLabel ? (input.late ? ` (échéance du ${input.dueLabel} dépassée)` : ` (échéance : ${input.dueLabel})`) : "";
  return [
    `Bonjour${name ? ` ${name}` : ""},`,
    "",
    `Petit rappel pour votre dossier ${input.dossierNumber} : il reste ${input.balanceLabel} à régler sur les frais d'ouverture${due}.`,
    input.late ? "Si vous avez déjà réglé, envoyez-nous simplement la preuve de paiement. En cas de difficulté, votre conseiller peut convenir d'un nouvel échéancier avec vous." : "Répondez à ce message pour convenir du règlement.",
    `Vos reçus : ${input.clientSpaceUrl}`,
    "",
    "3M TRAVEL AGENCY",
  ].join("\n");
}

export const UNREAD_MESSAGE_AFTER_DAYS = 2;
/** Au-delà, le message est trop ancien pour un rappel automatique : le conseiller reprend contact lui-même. */
export const UNREAD_MESSAGE_MAX_AGE_DAYS = 10;

/** Le plus récent message non lu du conseiller a-t-il l'âge d'un rappel ? */
export function isUnreadReminderDue(newestUnreadAt: Date, now: Date): boolean {
  const days = (now.getTime() - newestUnreadAt.getTime()) / 86_400_000;
  return days >= UNREAD_MESSAGE_AFTER_DAYS && days <= UNREAD_MESSAGE_MAX_AGE_DAYS;
}

/** Rappel WhatsApp d'un message non lu : jamais le contenu du message, seulement le lien vers l'espace. */
export function buildUnreadMessageWhatsApp(input: { fullName: string; count: number; url: string }): string {
  const name = input.fullName.trim().split(/\s+/)[0] ?? "";
  return [`Bonjour${name ? ` ${name}` : ""},`, "", input.count > 1 ? `Votre conseiller vous a laissé ${input.count} messages dans votre espace client.` : "Votre conseiller vous a laissé un message dans votre espace client.", `Pour le lire et répondre : ${input.url}`, "", "3M TRAVEL AGENCY"].join("\n");
}

export type RelanceJournalStat = { kind: string; channel: string; status: string; count: number };

/** Résumé du journal sur la période : envoyés par type et canal, non envoyés par raison. */
export function summarizeRelanceJournal(stats: RelanceJournalStat[]) {
  const sent: Record<RelanceKind, Record<RelanceChannel, number>> = Object.fromEntries(RELANCE_KINDS.map((kind) => [kind, { email: 0, whatsapp: 0 }])) as Record<RelanceKind, Record<RelanceChannel, number>>;
  let failed = 0;
  let skipped = 0;
  for (const row of stats) {
    if (row.status === "sent" && (RELANCE_KINDS as readonly string[]).includes(row.kind) && (RELANCE_CHANNELS as readonly string[]).includes(row.channel)) sent[row.kind as RelanceKind][row.channel as RelanceChannel] += row.count;
    else if (row.status === "failed") failed += row.count;
    else if (row.status === "skipped") skipped += row.count;
  }
  const totalSent = RELANCE_KINDS.reduce((sum, kind) => sum + sent[kind].email + sent[kind].whatsapp, 0);
  return { sent, totalSent, failed, skipped };
}
