/**
 * Rendez-vous de consultation avec créneaux réservables : configuration, génération des créneaux libres, fichier calendrier (.ics),
 * fenêtre de rappel. Module pur (navigateur, serveur et tests). Les heures de la configuration sont des heures LOCALES du bureau
 * (décalage fixe par rapport à UTC : Cameroun = UTC+1, sans changement d'heure).
 */

export type SlotsConfig = {
  enabled: boolean;
  /** Décalage de l'heure locale du bureau par rapport à UTC, en minutes (Cameroun : 60). */
  utcOffsetMinutes: number;
  slotMinutes: number;
  horizonDays: number;
  maxPerSlot: number;
  minNoticeHours: number;
  /** Heures de début par jour de la semaine (0 = dimanche … 6 = samedi), au format « HH:MM ». */
  weekly: Record<string, string[]>;
};

export const DEFAULT_SLOTS_CONFIG: SlotsConfig = { enabled: false, utcOffsetMinutes: 60, slotMinutes: 30, horizonDays: 14, maxPerSlot: 1, minNoticeHours: 12, weekly: {} };

const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;
const MIN_PER_DAY = 24 * 60;

/** Message d'erreur lisible si la configuration est invalide, sinon null. */
export function validateSlotsConfig(config: SlotsConfig): string | null {
  if (!Number.isInteger(config.slotMinutes) || config.slotMinutes < 15 || config.slotMinutes > 120) return "La durée d'un créneau doit être comprise entre 15 et 120 minutes.";
  if (!Number.isInteger(config.horizonDays) || config.horizonDays < 1 || config.horizonDays > 30) return "L'horizon de réservation doit être de 1 à 30 jours.";
  if (!Number.isInteger(config.maxPerSlot) || config.maxPerSlot < 1 || config.maxPerSlot > 5) return "Le nombre de rendez-vous simultanés doit être compris entre 1 et 5.";
  if (!Number.isInteger(config.minNoticeHours) || config.minNoticeHours < 0 || config.minNoticeHours > 168) return "Le délai de prévenance doit être de 0 à 168 heures.";
  if (!Number.isInteger(config.utcOffsetMinutes) || config.utcOffsetMinutes < -720 || config.utcOffsetMinutes > 840) return "Le décalage horaire est invalide.";
  for (const [day, times] of Object.entries(config.weekly)) {
    if (!/^[0-6]$/.test(day)) return `Jour de la semaine invalide : « ${day} ».`;
    if (times.length > 24) return "Trop de créneaux pour une même journée (24 au plus).";
    const minutes: number[] = [];
    for (const time of times) {
      const match = TIME.exec(time);
      if (!match) return `Heure invalide : « ${time} » (format HH:MM).`;
      minutes.push(Number(match[1]) * 60 + Number(match[2]));
    }
    const sorted = [...minutes].sort((a, b) => a - b);
    for (let i = 1; i < sorted.length; i += 1) if (sorted[i] === sorted[i - 1]) return `Deux créneaux identiques le même jour (${times[minutes.indexOf(sorted[i])]}).`;
    for (let i = 1; i < sorted.length; i += 1) if (sorted[i] - sorted[i - 1] < config.slotMinutes) return "Deux créneaux d'une même journée se chevauchent : espacez-les d'au moins la durée d'un créneau.";
    if (sorted.length && sorted[sorted.length - 1] + config.slotMinutes > MIN_PER_DAY) return "Un créneau ne peut pas dépasser minuit.";
  }
  return null;
}

/** Texte « 09:00, 10:30 » → heures valides triées et sans doublon (les morceaux invalides sont gardés tels quels pour que la validation les signale). */
export function parseTimesInput(value: string): string[] {
  return Array.from(new Set(value.split(/[\s,;]+/).map((part) => part.trim()).filter(Boolean))).sort();
}

export type Slot = { startsAt: string; /** AAAA-MM-JJ local */ date: string; time: string };

const pad = (n: number) => String(n).padStart(2, "0");
/** Clé stable d'un créneau (UTC, à la minute) : sert de préfixe aux réservations. */
export const slotKey = (startsAt: string) => `consult_slot:${new Date(startsAt).toISOString().slice(0, 16).replace(/[-:]/g, "")}`;

/** Créneaux libres : dans l'horizon, après le délai de prévenance, jamais plus de `maxPerSlot` réservations (`booked` : clé de créneau → nombre). */
export function generateSlots(config: SlotsConfig, now: Date, booked: ReadonlyMap<string, number> = new Map()): Slot[] {
  if (!config.enabled) return [];
  const earliest = now.getTime() + config.minNoticeHours * 3_600_000;
  const latest = now.getTime() + config.horizonDays * 86_400_000;
  const slots: Slot[] = [];
  // le jour LOCAL de chaque date : on part de minuit local de « aujourd'hui »
  const localNow = new Date(now.getTime() + config.utcOffsetMinutes * 60_000);
  const startDay = Date.UTC(localNow.getUTCFullYear(), localNow.getUTCMonth(), localNow.getUTCDate());
  for (let offset = 0; offset <= config.horizonDays; offset += 1) {
    const dayStart = startDay + offset * 86_400_000;
    const day = new Date(dayStart);
    for (const time of config.weekly[String(day.getUTCDay())] ?? []) {
      const match = TIME.exec(time);
      if (!match) continue;
      const startsMs = dayStart + (Number(match[1]) * 60 + Number(match[2]) - config.utcOffsetMinutes) * 60_000;
      if (startsMs < earliest || startsMs > latest) continue;
      const startsAt = new Date(startsMs).toISOString();
      if ((booked.get(slotKey(startsAt)) ?? 0) >= config.maxPerSlot) continue;
      slots.push({ startsAt, date: `${day.getUTCFullYear()}-${pad(day.getUTCMonth() + 1)}-${pad(day.getUTCDate())}`, time });
    }
  }
  return slots.sort((a, b) => a.startsAt.localeCompare(b.startsAt));
}

/** Ce créneau figure-t-il bien parmi les créneaux libres ? (jamais de créneau inventé par le navigateur) */
export const isOfferedSlot = (slots: Slot[], startsAt: string) => slots.some((slot) => slot.startsAt === new Date(startsAt).toISOString());

const icsDate = (date: Date) => date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const icsText = (value: string) => value.replace(/\\/g, "\\\\").replace(/;/g, "\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

/** Fichier calendrier (.ics) d'un rendez-vous, avec un rappel une heure avant. */
export function buildIcs(input: { uid: string; startsAt: string; durationMinutes: number; summary: string; description: string; location?: string }, now = new Date()): string {
  const start = new Date(input.startsAt);
  const end = new Date(start.getTime() + input.durationMinutes * 60_000);
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//3M TRAVEL AGENCY//Consultation//FR", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    "BEGIN:VEVENT", `UID:${input.uid}`, `DTSTAMP:${icsDate(now)}`, `DTSTART:${icsDate(start)}`, `DTEND:${icsDate(end)}`,
    `SUMMARY:${icsText(input.summary)}`, `DESCRIPTION:${icsText(input.description)}`, ...(input.location ? [`LOCATION:${icsText(input.location)}`] : []),
    "BEGIN:VALARM", "TRIGGER:-PT1H", "ACTION:DISPLAY", "DESCRIPTION:Consultation 3M TRAVEL AGENCY dans une heure", "END:VALARM",
    "END:VEVENT", "END:VCALENDAR",
  ].join("\r\n");
}

/** Rappel à envoyer : rendez-vous entre 20 h et 28 h à venir (le passage horaire ne le manque jamais, et il n'est envoyé qu'une fois). */
export function reminderDue(startsAt: string, now: Date): boolean {
  const ahead = new Date(startsAt).getTime() - now.getTime();
  return ahead >= 20 * 3_600_000 && ahead <= 28 * 3_600_000;
}

/**
 * Message WhatsApp de rappel d'un rendez-vous de consultation (l'agent relit puis envoie depuis son téléphone).
 * Heure du Cameroun précisée ; aucune promesse de résultat.
 */
export function buildAppointmentReminderMessage(input: { fullName: string; label: string }): string {
  const name = input.fullName.trim();
  return `Bonjour${name ? ` ${name}` : ""},\n\nNous vous rappelons votre rendez-vous de consultation avec 3M TRAVEL AGENCY : ${input.label} (heure du Cameroun).\n\nSi vous ne pouvez pas être disponible, répondez simplement à ce message pour le déplacer.\n\nÀ bientôt,\n3M TRAVEL AGENCY`;
}

/** Rendez-vous à rappeler : dans le futur et dans les prochaines `hours` heures. */
export function isUpcomingAppointment(startsAt: string, now: Date, hours = 72): boolean {
  const ahead = new Date(startsAt).getTime() - now.getTime();
  return ahead > -30 * 60_000 && ahead <= hours * 3_600_000;
}

const DAYS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
/** « jeudi 4 décembre à 10:00 » (heure locale du bureau). */
export function formatSlotLabel(startsAt: string, utcOffsetMinutes: number): string {
  const local = new Date(new Date(startsAt).getTime() + utcOffsetMinutes * 60_000);
  return `${DAYS[local.getUTCDay()]} ${local.getUTCDate()} ${MONTHS[local.getUTCMonth()]} à ${pad(local.getUTCHours())}:${pad(local.getUTCMinutes())}`;
}
