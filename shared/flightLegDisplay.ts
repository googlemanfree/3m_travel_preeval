/**
 * Affichage d'un vol (aller ou retour) : un seul jeu de formats pour le récapitulatif du tunnel de réservation, le choix du vol retour
 * et l'e-mail de confirmation. Les champs absents restent « à confirmer » : rien n'est déduit.
 */

const CABINS: Record<string, string> = { ECONOMY: "Économique", PREMIUM_ECONOMY: "Éco Premium", BUSINESS: "Affaires", FIRST: "Première" };
const MONTHS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
const DAYS = ["dim.", "lun.", "mar.", "mer.", "jeu.", "ven.", "sam."];

/** « ECONOMY » → « Économique » ; une valeur inconnue est renvoyée telle quelle, une valeur absente devient « à confirmer ». */
export function cabinLabelFr(cabin: string | null | undefined): string {
  const key = (cabin ?? "").trim();
  return key ? (CABINS[key.toUpperCase()] ?? key) : "à confirmer";
}

/** « 2026-12-19 » → « ven. 19 déc. 2026 » (sans passer par le fuseau de l'appareil). Une date illisible est renvoyée telle quelle. */
export function formatFlightDateFr(iso: string | null | undefined): string {
  const value = (iso ?? "").trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return value || "date à confirmer";
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  if (month < 1 || month > 12 || day < 1 || day > 31) return value;
  const weekday = DAYS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()];
  return `${weekday} ${day} ${MONTHS[month - 1]} ${year}`;
}

export function stopsLabelFr(stops: number | null | undefined): string {
  if (typeof stops !== "number" || !Number.isFinite(stops)) return "escales à confirmer";
  return stops === 0 ? "Vol direct" : `${stops} escale${stops > 1 ? "s" : ""}`;
}

/** « 24h55 » → 1495 ; « 11h » → 660 ; une durée illisible donne null. */
export function parseDurationMinutes(duration: string | null | undefined): number | null {
  const match = /^\s*(?:(\d+)\s*h)?\s*(?:(\d+)\s*(?:m|min)?)?\s*$/i.exec(duration ?? "");
  if (!match || (match[1] === undefined && match[2] === undefined)) return null;
  const hours = Number(match[1] ?? 0);
  const minutes = Number(match[2] ?? 0);
  return hours * 60 + minutes;
}

const clockMinutes = (time: string | null | undefined): number | null => {
  const match = /^(\d{1,2}):(\d{2})/.exec((time ?? "").trim());
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
};

/**
 * Nombre de jours entre le départ et l'arrivée, sans connaître les fuseaux : départ + durée − heure d'arrivée affichée vaut le décalage
 * horaire (moins de 12 h) plus un nombre entier de jours. Renvoie 0 si une donnée manque ou si le résultat est incohérent.
 */
export function arrivalDayOffset(departureTime: string | null | undefined, arrivalTime: string | null | undefined, duration: string | null | undefined): number {
  const departure = clockMinutes(departureTime);
  const arrival = clockMinutes(arrivalTime);
  const minutes = parseDurationMinutes(duration);
  if (departure === null || arrival === null || minutes === null) return 0;
  const days = Math.round((departure + minutes - arrival) / 1440);
  return days > 0 && days <= 3 ? days : 0;
}

/** « +1 jour », « +2 jours », ou une chaîne vide quand l'arrivée a lieu le jour du départ. */
export function arrivalDayLabel(leg: { departureTime?: string | null; arrivalTime?: string | null; duration?: string | null }): string {
  const days = arrivalDayOffset(leg.departureTime, leg.arrivalTime, leg.duration);
  return days > 0 ? `+${days} jour${days > 1 ? "s" : ""}` : "";
}

export type FlightLegLike = {
  airline?: { name?: string | null } | null;
  flightNumber?: string | null;
  origin?: string | null;
  originCity?: string | null;
  destination?: string | null;
  destinationCity?: string | null;
  departureDate?: string | null;
  departureTime?: string | null;
  arrivalTime?: string | null;
  duration?: string | null;
  stops?: number | null;
};

const place = (city: string | null | undefined, code: string | null | undefined) => (city && code ? `${city} (${code})` : city || code || "à confirmer");

/** Les lignes d'un vol, prêtes à afficher : trajet, jour et heures, compagnie et numéro, escales et durée. */
export function describeFlightLeg(leg: FlightLegLike): { route: string; when: string; carrier: string; details: string } {
  const times = [leg.departureTime, leg.arrivalTime].filter((time): time is string => Boolean(time && time.trim()));
  return {
    route: `${place(leg.originCity, leg.origin)} → ${place(leg.destinationCity, leg.destination)}`,
    when: `${formatFlightDateFr(leg.departureDate)}${times.length === 2 ? ` · ${times[0]} → ${times[1]}${arrivalDayLabel(leg) ? ` (${arrivalDayLabel(leg)})` : ""}` : times.length === 1 ? ` · ${times[0]}` : ""}`,
    carrier: [leg.airline?.name, leg.flightNumber].filter(Boolean).join(" · ") || "compagnie à confirmer",
    details: [stopsLabelFr(leg.stops), leg.duration ? `durée ${leg.duration}` : ""].filter(Boolean).join(" · "),
  };
}
