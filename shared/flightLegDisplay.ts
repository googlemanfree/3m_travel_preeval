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
    when: `${formatFlightDateFr(leg.departureDate)}${times.length === 2 ? ` · ${times[0]} → ${times[1]}` : times.length === 1 ? ` · ${times[0]}` : ""}`,
    carrier: [leg.airline?.name, leg.flightNumber].filter(Boolean).join(" · ") || "compagnie à confirmer",
    details: [stopsLabelFr(leg.stops), leg.duration ? `durée ${leg.duration}` : ""].filter(Boolean).join(" · "),
  };
}
