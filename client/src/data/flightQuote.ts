/**
 * Demande d'accompagnement pour un vol (devis ou suivi de tarif). Aucun tarif n'est inventé : la note et les vols joints reprennent
 * uniquement les relevés du fournisseur affichés sur la page, en précisant qu'ils restent à confirmer par un conseiller.
 */
import { airportLabel } from "@shared/airports";

export type QuoteIntent = "quote" | "watch";
export type QuoteTripType = "ROUND_TRIP" | "ONE_WAY" | "MULTI";

export type QuoteOffer = {
  tripType: "ROUND_TRIP" | "ONE_WAY";
  from: { iata: string; city: string };
  to: { iata: string; city: string };
  departureDate: string;
  returnDate: string | null;
  priceXaf: number;
  airline: string;
  stops: number;
};

export type QuotePassengers = { adults: number; children: number; infants: number; cabinClass: string };

/** Vol relevé joint à une demande de devis : ce que la carte de résultat affichait, sans rien ajouter. */
export type QuotedFlight = {
  id: string;
  airline: string;
  flightNumber: string;
  origin: string;
  destination: string;
  departureDate: string;
  departureTime: string;
  arrivalTime: string;
  duration: string;
  stops: number;
  totalPrice: number;
};

export type QuoteAlert = { origin: string; destination: string; tripType: "ROUND_TRIP" | "ONE_WAY"; departureDate: string; returnDate: string; baselinePriceXaf: number };

export type QuotePrefill = {
  intent: QuoteIntent;
  tripType: QuoteTripType;
  origin: string;
  destination: string;
  departureDate: string;
  returnDate: string;
  note: string;
  passengers?: QuotePassengers;
  /** Vols choisis dans les résultats, à comparer par le conseiller. */
  options?: QuotedFlight[];
  /** Heure du relevé des vols joints. */
  retrievedAt?: string | null;
  /** Données de l'alerte automatique (codes IATA, dates, tarif affiché sur la carte) : offres seulement. */
  alert?: QuoteAlert;
  /** Change à chaque demande : le formulaire est réinitialisé avec les nouvelles valeurs. */
  nonce: number;
};

export type QuoteFields = {
  name: string;
  phone: string;
  origin: string;
  destination: string;
  departure: string;
  returnDate: string;
  travelers: string;
  cabin: string;
  budget: string;
};

export type QuoteLeg = { origin: string; destination: string; date: string };

export type QuoteExtras = {
  reference?: string;
  /** Voyage à plusieurs étapes : remplace l'itinéraire simple. */
  legs?: QuoteLeg[];
  flexibility?: string;
  baggage?: string;
  contact?: string;
  details?: string;
  options?: QuotedFlight[];
  roundTrip?: boolean;
};

export const MAX_QUOTED_FLIGHTS = 3;
export const MAX_QUOTE_LEGS = 5;

/** Espaces ordinaires : les espaces fines d'Intl deviennent des caractères parasites dans un PDF ou certains téléphones. */
export const formatXaf = (amount: number) => `${new Intl.NumberFormat("fr-FR").format(Math.round(amount)).replace(/\s/g, " ")} FCFA`;
export const stopsText = (stops: number) => (stops === 0 ? "direct" : stops === 1 ? "1 escale" : `${stops} escales`);

/** « 2027-01-15 » → « 15/01/2027 » ; toute autre valeur est rendue telle quelle. */
export const formatDay = (iso: string) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : iso;
};

export const quoteSubject = (intent: QuoteIntent) => (intent === "watch" ? "Suivi de tarif vol" : "Demande de devis vol");

const countLabel = (count: number, one: string, many: string) => `${count} ${count > 1 ? many : one}`;

export function travelersText({ adults, children, infants }: Pick<QuotePassengers, "adults" | "children" | "infants">): string {
  return [
    countLabel(adults, "adulte", "adultes"),
    children > 0 ? countLabel(children, "enfant", "enfants") : "",
    infants > 0 ? countLabel(infants, "bébé", "bébés") : "",
  ].filter(Boolean).join(", ");
}

/** Repère de la demande, à rappeler au conseiller (« DV-270115-K7QF »). Sans lettres ni chiffres qui se confondent (0/O, 1/I). */
export function quoteReference(now = new Date(), random: () => number = Math.random): string {
  const alphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
  const suffix = Array.from({ length: 4 }, () => alphabet[Math.floor(random() * alphabet.length)]).join("");
  return `DV-${now.toISOString().slice(2, 10).replace(/-/g, "")}-${suffix}`;
}

export function prefillFromOffer(offer: QuoteOffer, intent: QuoteIntent, nonce: number): QuotePrefill & { alert: QuoteAlert } {
  const returnDate = offer.tripType === "ROUND_TRIP" && offer.returnDate ? offer.returnDate : "";
  return {
    intent,
    tripType: offer.tripType,
    origin: `${offer.from.city} (${offer.from.iata})`,
    destination: `${offer.to.city} (${offer.to.iata})`,
    departureDate: offer.departureDate,
    returnDate,
    note: `Tarif relevé sur Google Flights : ${formatXaf(offer.priceXaf)} pour 1 adulte en classe économique (${offer.airline}, ${stopsText(offer.stops)}). Relevé indicatif, à confirmer par un conseiller.`,
    alert: {
      origin: offer.from.iata,
      destination: offer.to.iata,
      tripType: offer.tripType,
      departureDate: offer.departureDate,
      returnDate,
      baselinePriceXaf: Math.round(offer.priceXaf),
    },
    nonce,
  };
}

/** Devis depuis la recherche en cours, avec les vols retenus s'il y en a. */
export function prefillFromSearch(
  search: { tripType: QuoteTripType; origin: string; destination: string; departureDate: string; returnDate: string; passengers: QuotePassengers; retrievedAt?: string | null },
  options: QuotedFlight[],
  nonce: number,
): QuotePrefill {
  return {
    intent: "quote",
    tripType: search.tripType,
    origin: airportLabel(search.origin),
    destination: airportLabel(search.destination),
    departureDate: search.departureDate,
    returnDate: search.tripType === "ROUND_TRIP" ? search.returnDate : "",
    passengers: search.passengers,
    options: options.slice(0, MAX_QUOTED_FLIGHTS),
    retrievedAt: search.retrievedAt ?? null,
    note: options.length > 0 ? "Tarifs relevés sur Google Flights. Relevés indicatifs, à confirmer par un conseiller." : "",
    nonce,
  };
}

/** Écart avec l'option la moins chère de la sélection (0 pour celle-ci). */
export function priceGaps(options: Array<Pick<QuotedFlight, "totalPrice">>): number[] {
  const lowest = Math.min(...options.map((option) => option.totalPrice));
  return options.map((option) => Math.round(option.totalPrice - lowest));
}

export const quotedFlightLine = (flight: QuotedFlight, index: number, roundTrip = false) =>
  `Option ${index + 1} : ${flight.airline} ${flight.flightNumber}, ${flight.origin} → ${flight.destination}, ${formatDay(flight.departureDate)} ${flight.departureTime} → ${flight.arrivalTime}, ${flight.duration}, ${stopsText(flight.stops)}, ${formatXaf(flight.totalPrice)}${roundTrip ? " aller-retour" : ""}`;

export function buildQuoteMessage(intent: QuoteIntent, fields: QuoteFields, note: string, extras: QuoteExtras = {}): string {
  const lines = [
    intent === "watch" ? "Nouvelle demande de suivi de tarif vol" : "Nouvelle demande de devis vol",
    ...(extras.reference ? [`Repère : ${extras.reference}`] : []),
    `Client : ${fields.name}`,
    `WhatsApp : ${fields.phone}`,
    ...(extras.legs
      ? ["Itinéraire à plusieurs étapes :", ...extras.legs.map((leg, index) => `  ${index + 1}. ${leg.origin} → ${leg.destination}, le ${leg.date}`)]
      : [`Itinéraire : ${fields.origin} → ${fields.destination}`, `Dates : aller ${fields.departure} ; retour ${fields.returnDate || "aller simple"}`]),
    ...(extras.flexibility ? [`Souplesse des dates : ${extras.flexibility}`] : []),
    `Passagers : ${fields.travelers}`,
    `Classe : ${fields.cabin}`,
    ...(extras.baggage ? [`Bagages : ${extras.baggage}`] : []),
    `${intent === "watch" ? "Tarif cible" : "Budget approximatif"} : ${fields.budget || "non précisé"}`,
    ...(extras.contact ? [`Réponse souhaitée par : ${extras.contact}`] : []),
    ...(extras.details ? [`Précisions : ${extras.details}`] : []),
  ];
  if (intent === "watch") lines.push("Souhait : être prévenu par un conseiller si le tarif baisse pour ce parcours.");
  if (extras.options?.length) lines.push("Vols à coter :", ...extras.options.map((option, index) => quotedFlightLine(option, index, extras.roundTrip)));
  if (note) lines.push(note);
  return lines.join("\n");
}
