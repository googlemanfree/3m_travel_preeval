/**
 * Détails d'un vol lus chez le fournisseur : étapes volées, attente en escale, avion, bagages compris dans le tarif relevé.
 * Une donnée que le fournisseur ne donne pas reste absente : elle n'est jamais déduite ni complétée. Fonctions pures.
 */
import { arrivalDayOffset, describeFlightLeg, formatFlightDateFr, type FlightLegLike } from "./flightLegDisplay";

export type BagRule = "included" | "fee" | "unknown";
export type FlightBaggage = { carryOn: BagRule; carryOnCount: number | null; checked: BagRule; checkedCount: number | null };

export type ItinerarySegment = {
  airline?: { name?: string | null } | null;
  flightNumber?: string | null;
  origin?: string | null;
  originName?: string | null;
  destination?: string | null;
  destinationName?: string | null;
  departureDate?: string | null;
  departureTime?: string | null;
  arrivalDate?: string | null;
  arrivalTime?: string | null;
  durationMinutes?: number | null;
  aircraft?: string | null;
  legroom?: string | null;
  overnight?: boolean;
  oftenDelayed?: boolean;
};
export type ItineraryStop = { airport?: string | null; airportName?: string | null; duration?: string | null; durationMinutes?: number | null; overnight?: boolean };
export type ItineraryLeg = FlightLegLike & { arrivalDate?: string | null; segments?: ItinerarySegment[] | null; stopDetails?: ItineraryStop[] | null; baggage?: FlightBaggage | null; cabinClass?: string | null };

/** Attentes qui méritent d'être signalées avant de réserver (repères d'affichage, pas des règles de compagnie). */
export const SHORT_LAYOVER_MINUTES = 75;
export const LONG_LAYOVER_MINUTES = 6 * 60;

const text = (value: unknown, max = 60): string | null => (typeof value === "string" && value.trim() ? value.replace(/\s+/g, " ").trim().slice(0, max) : null);
const minutesOf = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.round(value) : null);

export function minutesLabel(minutes: number | null | undefined): string {
  if (typeof minutes !== "number" || !Number.isFinite(minutes) || minutes <= 0) return "";
  const hours = Math.floor(minutes / 60);
  const rest = Math.round(minutes % 60);
  return hours === 0 ? `${rest} min` : `${hours}h${String(rest).padStart(2, "0")}`;
}

/** « 31 in » → « 79 cm entre les sièges » ; toute autre écriture donne null. */
export function legroomLabel(legroom: string | null | undefined): string | null {
  const match = /^(\d{2})\s*(?:in|inches)$/i.exec((legroom ?? "").trim());
  return match ? `${Math.round(Number(match[1]) * 2.54)} cm entre les sièges` : null;
}

/** Détails d'une étape (SearchAPI et SerpApi nomment différemment les mêmes champs) ; seules les valeurs fournies sont gardées. */
export function readSegmentExtras(leg: any): Pick<ItinerarySegment, "arrivalDate" | "durationMinutes" | "aircraft" | "legroom" | "overnight" | "oftenDelayed"> {
  const arrivalDate = text(leg?.arrival_airport?.date, 10);
  const durationMinutes = minutesOf(leg?.duration);
  const aircraft = text(leg?.airplane);
  const legroom = text(leg?.detected_extensions?.legroom_short ?? leg?.legroom, 20);
  return {
    ...(arrivalDate ? { arrivalDate } : {}),
    ...(durationMinutes ? { durationMinutes } : {}),
    ...(aircraft ? { aircraft } : {}),
    ...(legroom ? { legroom } : {}),
    ...(leg?.is_overnight === true || leg?.overnight === true ? { overnight: true } : {}),
    ...(leg?.is_often_delayed === true || leg?.often_delayed_by_over_30_min === true ? { oftenDelayed: true } : {}),
  };
}

const rule = (value: unknown): BagRule => {
  const label = typeof value === "string" ? value.toLowerCase() : "";
  if (/not included|for (?:a )?fee/.test(label)) return "fee";
  return /included/.test(label) ? "included" : "unknown";
};
const bagCount = (value: unknown): number | null => (typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 9 ? value : null);

/** Bagages annoncés avec le tarif relevé ; null quand le fournisseur n'en dit rien. */
export function readBaggage(item: any): FlightBaggage | null {
  const extensions: string[] = Array.isArray(item?.extensions) ? item.extensions.filter((entry: unknown): entry is string => typeof entry === "string") : [];
  const carryOn = rule(item?.baggage?.carry_on_bag ?? extensions.find((entry) => /carry-on/i.test(entry)));
  const checked = rule(item?.baggage?.checked_bag ?? extensions.find((entry) => /checked bag/i.test(entry)));
  if (carryOn === "unknown" && checked === "unknown") return null;
  return { carryOn, carryOnCount: bagCount(item?.baggage?.carry_on_bags_included), checked, checkedCount: bagCount(item?.baggage?.checked_bags_included) };
}

export type BaggageLine = { key: "cabin" | "checked"; label: string; value: string; known: boolean };

/** Deux lignes, toujours : bagage cabine et bagage en soute. Ce que la source ne dit pas est annoncé « à confirmer ». */
export function baggageLines(baggage: FlightBaggage | null | undefined): BaggageLine[] {
  const value = (state: BagRule | undefined, count: number | null | undefined): string => {
    if (state === "included") return count && count > 0 ? `${count} compris` : "compris";
    if (state === "fee") return "en supplément";
    return "à confirmer";
  };
  return [
    { key: "cabin", label: "Bagage cabine", value: value(baggage?.carryOn, baggage?.carryOnCount), known: Boolean(baggage && baggage.carryOn !== "unknown") },
    { key: "checked", label: "Bagage en soute", value: value(baggage?.checked, baggage?.checkedCount), known: Boolean(baggage && baggage.checked !== "unknown") },
  ];
}

/** Aller-retour : on n'annonce « compris » que si les deux vols le disent ; un supplément sur l'un des deux l'emporte. */
export function mergeBaggage(outbound: FlightBaggage | null | undefined, inbound: FlightBaggage | null | undefined, roundTrip: boolean): FlightBaggage | null {
  if (!roundTrip) return outbound ?? null;
  const merge = (a: BagRule = "unknown", b: BagRule = "unknown"): BagRule => (a === "fee" || b === "fee" ? "fee" : a === "included" && b === "included" ? "included" : "unknown");
  const least = (a?: number | null, b?: number | null): number | null => (typeof a === "number" && typeof b === "number" ? Math.min(a, b) : null);
  const merged = { carryOn: merge(outbound?.carryOn, inbound?.carryOn), carryOnCount: least(outbound?.carryOnCount, inbound?.carryOnCount), checked: merge(outbound?.checked, inbound?.checked), checkedCount: least(outbound?.checkedCount, inbound?.checkedCount) };
  return merged.carryOn === "unknown" && merged.checked === "unknown" ? null : merged;
}

export type ItineraryStep =
  | { type: "flight"; from: string; to: string; departure: string; arrival: string; date: string; arrivalDate: string | null; carrier: string; notes: string[] }
  | { type: "layover"; place: string; duration: string; alert: "short" | "long" | "overnight" | null };

const airport = (name: string | null | undefined, code: string | null | undefined): string => (name && code ? `${name} (${code})` : name || code || "à confirmer");

/** Vol par vol avec les attentes entre deux ; liste vide si le fournisseur n'a pas donné le détail des étapes. */
export function itinerarySteps(leg: ItineraryLeg): ItineraryStep[] {
  const segments = Array.isArray(leg.segments) ? leg.segments : [];
  const stops = Array.isArray(leg.stopDetails) ? leg.stopDetails : [];
  return segments.flatMap((segment, index): ItineraryStep[] => {
    const flight: ItineraryStep = {
      type: "flight",
      from: airport(segment.originName, segment.origin),
      to: airport(segment.destinationName, segment.destination),
      departure: segment.departureTime || "--:--",
      arrival: segment.arrivalTime || "--:--",
      date: formatFlightDateFr(segment.departureDate),
      arrivalDate: segment.arrivalDate && segment.arrivalDate !== segment.departureDate ? formatFlightDateFr(segment.arrivalDate) : null,
      carrier: [segment.airline?.name, segment.flightNumber].filter(Boolean).join(" · ") || "compagnie à confirmer",
      notes: [
        segment.durationMinutes ? `${minutesLabel(segment.durationMinutes)} de vol` : "",
        segment.aircraft ?? "",
        legroomLabel(segment.legroom) ?? "",
        segment.overnight ? "vol de nuit" : "",
        segment.oftenDelayed ? "souvent en retard de plus de 30 min" : "",
      ].filter(Boolean),
    };
    const stop = stops[index];
    if (index === segments.length - 1 || !stop) return [flight];
    const minutes = minutesOf(stop.durationMinutes);
    return [flight, {
      type: "layover",
      place: airport(stop.airportName, stop.airport),
      duration: stop.duration || minutesLabel(minutes) || "durée à confirmer",
      alert: stop.overnight ? "overnight" : minutes !== null && minutes < SHORT_LAYOVER_MINUTES ? "short" : minutes !== null && minutes >= LONG_LAYOVER_MINUTES ? "long" : null,
    }];
  });
}

export const LAYOVER_ALERT_LABELS = {
  short: "Correspondance courte : à vérifier avec le conseiller.",
  long: "Longue attente : vérifiez si un visa de transit est demandé pour sortir de l’aéroport.",
  overnight: "Escale de nuit : vérifiez l’hébergement et le visa de transit.",
} as const;

/** Jour d'arrivée réel d'un vol : celui du fournisseur, sinon calculé à partir de la durée. null si la date de départ est illisible. */
export function arrivalDateOf(leg: ItineraryLeg): string | null {
  const last = Array.isArray(leg.segments) ? leg.segments[leg.segments.length - 1]?.arrivalDate : null;
  for (const value of [leg.arrivalDate, last]) if (value && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(leg.departureDate ?? "")) return null;
  const date = new Date(`${leg.departureDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + arrivalDayOffset(leg.departureTime, leg.arrivalTime, leg.duration));
  return date.toISOString().slice(0, 10);
}

/** Vol réduit à ce que le client peut revoir (suivi public, carte de voyage) : jamais les jetons ni le tarif du fournisseur. */
export function publicLeg(value: unknown): ItineraryLeg | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value as Record<string, any>;
  const segments = Array.isArray(raw.segments) ? raw.segments.slice(0, 6) : [];
  const stops = Array.isArray(raw.stopDetails) ? raw.stopDetails.slice(0, 5) : [];
  const bag = raw.baggage && typeof raw.baggage === "object" ? raw.baggage : null;
  const known = (state: unknown): BagRule => (state === "included" || state === "fee" ? state : "unknown");
  return {
    airline: { name: text(raw.airline?.name) },
    flightNumber: text(raw.flightNumber, 20),
    origin: text(raw.origin, 8), originCity: text(raw.originCity), destination: text(raw.destination, 8), destinationCity: text(raw.destinationCity),
    departureDate: text(raw.departureDate, 10), departureTime: text(raw.departureTime, 10), arrivalTime: text(raw.arrivalTime, 10), arrivalDate: text(raw.arrivalDate, 10),
    duration: text(raw.duration, 12), stops: typeof raw.stops === "number" ? raw.stops : null, cabinClass: text(raw.cabinClass, 20),
    segments: segments.map((segment: any) => ({
      airline: { name: text(segment?.airline?.name) }, flightNumber: text(segment?.flightNumber, 20),
      origin: text(segment?.origin, 8), originName: text(segment?.originName), destination: text(segment?.destination, 8), destinationName: text(segment?.destinationName),
      departureDate: text(segment?.departureDate, 10), departureTime: text(segment?.departureTime, 10), arrivalDate: text(segment?.arrivalDate, 10), arrivalTime: text(segment?.arrivalTime, 10),
      durationMinutes: minutesOf(segment?.durationMinutes), aircraft: text(segment?.aircraft), legroom: text(segment?.legroom, 20),
      ...(segment?.overnight === true ? { overnight: true } : {}), ...(segment?.oftenDelayed === true ? { oftenDelayed: true } : {}),
    })),
    stopDetails: stops.map((stop: any) => ({ airport: text(stop?.airport, 8), airportName: text(stop?.airportName), duration: text(stop?.duration, 12), durationMinutes: minutesOf(stop?.durationMinutes), ...(stop?.overnight === true ? { overnight: true } : {}) })),
    baggage: bag ? { carryOn: known(bag.carryOn), carryOnCount: bagCount(bag.carryOnCount), checked: known(bag.checked), checkedCount: bagCount(bag.checkedCount) } : null,
  };
}

const icsText = (value: string): string => value.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const stamp = (date: string, time: string | null | undefined): string => `${date.replace(/-/g, "")}T${(/^\d{1,2}:\d{2}/.exec(time ?? "")?.[0] ?? "00:00").replace(":", "").padStart(4, "0")}00`;

/** Début et fin d'un vol pour un agenda, aux heures locales affichées ; la fin tient compte d'une arrivée le lendemain. */
export function calendarRange(leg: ItineraryLeg): { start: string; end: string } | null {
  const arrival = arrivalDateOf(leg);
  if (!leg.departureDate || !arrival) return null;
  return { start: stamp(leg.departureDate, leg.departureTime), end: stamp(arrival, leg.arrivalTime) };
}

/** Agenda .ics : un événement par vol (aller et retour). Aucun numéro de passeport : ces fichiers sont souvent partagés. */
export function buildFlightIcs(input: { reference: string; legs: ItineraryLeg[]; now: Date }): string {
  const created = `${input.now.toISOString().slice(0, 19).replace(/[-:]/g, "")}Z`;
  const events = input.legs.flatMap((leg, index) => {
    const range = calendarRange(leg);
    if (!range) return [];
    const label = describeFlightLeg(leg);
    return [
      "BEGIN:VEVENT",
      `UID:${input.reference || "vol"}-${index + 1}@3mtravelagency.com`,
      `DTSTAMP:${created}`,
      `SUMMARY:${icsText(`Vol ${label.carrier}`)}`,
      `DESCRIPTION:${icsText(`Demande de réservation ${input.reference}, à confirmer par 3M TRAVEL AGENCY. ${label.details}. Heures locales de chaque aéroport.`)}`,
      `LOCATION:${icsText(label.route)}`,
      `DTSTART:${range.start}`,
      `DTEND:${range.end}`,
      "END:VEVENT",
    ];
  });
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//3M TRAVEL AGENCY//Demande de vol//FR", ...events, "END:VCALENDAR"].join("\r\n");
}
