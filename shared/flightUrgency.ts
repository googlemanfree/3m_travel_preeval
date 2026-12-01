/**
 * Urgence d'un départ de vol : calculée sur la date de départ RÉELLE.
 * Date absente, illisible ou déjà passée : aucune urgence (jamais « dans 0 h »). Une demande à traiter pour un vol passé n'est pas une urgence de départ.
 */
export const URGENT_WITHIN_HOURS = 48;
export const HIGH_WITHIN_HOURS = 7 * 24;
export const LOW_AFTER_HOURS = 45 * 24;

export type FlightTimingData = Record<string, unknown>;

/** Moment du départ, ou null si la date est absente ou illisible. L'heure manquante vaut 23:59 (hypothèse prudente, la plus tardive du jour). */
export function flightDepartureAt(flightData: FlightTimingData | null | undefined): Date | null {
  const data = flightData && typeof flightData === "object" ? flightData : {};
  const date = typeof data.departureDate === "string" ? data.departureDate.trim() : "";
  if (!/^\d{4}-\d{2}-\d{2}/.test(date)) return null;
  const time = typeof data.departureTime === "string" && /^\d{1,2}:\d{2}/.test(data.departureTime.trim()) ? data.departureTime.trim().slice(0, 5).padStart(5, "0") : "23:59";
  const at = new Date(`${date.slice(0, 10)}T${time}`);
  return Number.isNaN(at.getTime()) ? null : at;
}

/** Heures avant le départ (négatif si passé), ou null si la date est inconnue. */
export function hoursUntilDeparture(flightData: FlightTimingData | null | undefined, now: Date = new Date()): number | null {
  const at = flightDepartureAt(flightData);
  return at ? (at.getTime() - now.getTime()) / 3_600_000 : null;
}

/** Urgence de départ à afficher : seulement pour un départ à venir dans les 48 prochaines heures. */
export function departureUrgency(flightData: FlightTimingData | null | undefined, now: Date = new Date()): { urgent: boolean; hours: number | null } {
  const hours = hoursUntilDeparture(flightData, now);
  if (hours === null || hours <= 0) return { urgent: false, hours: null };
  return { urgent: hours <= URGENT_WITHIN_HOURS, hours: Math.max(1, Math.ceil(hours)) };
}

/** Priorité automatique à la création : un vol passé ou sans date n'est jamais « urgent ». */
export function automaticFlightPriority(flightData: FlightTimingData | null | undefined, now: Date = new Date()): "low" | "normal" | "high" | "urgent" {
  const hours = hoursUntilDeparture(flightData, now);
  if (hours === null || hours <= 0) return "normal";
  if (hours <= URGENT_WITHIN_HOURS) return "urgent";
  if (hours <= HIGH_WITHIN_HOURS) return "high";
  if (hours >= LOW_AFTER_HOURS) return "low";
  return "normal";
}

/** Nombre de passagers d'une demande (tableau de voyageurs, ou compteur adultes + enfants + bébés). */
export function passengerCount(passengerData: unknown, flightData?: FlightTimingData | null): number | null {
  if (Array.isArray(passengerData)) return passengerData.length || null;
  if (passengerData && typeof passengerData === "object") {
    const data = passengerData as Record<string, unknown>;
    if (Array.isArray(data.passengers)) return data.passengers.length || null;
    if (Array.isArray(data.travelers)) return data.travelers.length || null;
  }
  const flight = flightData ?? {};
  const sum = ["adults", "children", "infants"].reduce((total, key) => total + (Number(flight[key]) || 0), 0);
  return sum > 0 ? sum : null;
}

/** « 10:35 (heure locale du départ) » : l'heure saisie est celle de l'aéroport de départ, le fuseau n'est pas converti. */
export function departureLabel(flightData: FlightTimingData | null | undefined): string | null {
  const at = flightDepartureAt(flightData);
  if (!at) return null;
  const data = flightData as FlightTimingData;
  const date = String(data.departureDate).slice(0, 10).split("-").reverse().join("/");
  const hasTime = typeof data.departureTime === "string" && /^\d{1,2}:\d{2}/.test(data.departureTime.trim());
  const zone = typeof data.departureTimeZone === "string" && data.departureTimeZone.trim() ? ` ${data.departureTimeZone.trim()}` : " (heure locale du départ)";
  return hasTime ? `${date} · ${String(data.departureTime).trim().slice(0, 5)}${zone}` : `${date} · heure à confirmer`;
}
