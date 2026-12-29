/**
 * Montant d'une réservation de vol. Deux valeurs, jamais confondues :
 * - le tarif RELEVÉ sur le site au moment de la demande (`quotedTotalPrice`, sinon `totalPrice`), envoyé par le navigateur et indicatif ;
 * - le montant CONFIRMÉ par un conseiller (`confirmedTotalPrice`), écrit uniquement par le serveur : c'est lui que le client règle.
 */
import { flightPaymentExpected } from "./flightRequestStatus";

/** Champs que seul le serveur écrit : retirés de toute demande envoyée par un navigateur. */
export const SERVER_ONLY_FARE_KEYS = ["confirmedTotalPrice", "confirmedTotalAt"] as const;

const record = (value: unknown): Record<string, unknown> => (value && typeof value === "object" ? (value as Record<string, unknown>) : {});
const positive = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) && value > 0 ? value : null);

/** CinetPay refuse tout montant en francs CFA qui n'est pas un multiple de 5 (documentation « checkout / initialisation »). */
export const roundUpToFive = (amount: number): number => Math.ceil(Math.round(amount) / 5) * 5;

export function quotedTotalOf(flightData: unknown): number | null {
  const flight = record(flightData);
  const amount = typeof flight.quotedTotalPrice === "number" ? flight.quotedTotalPrice : flight.totalPrice;
  const valid = positive(amount);
  return valid === null ? null : Math.round(valid);
}

export function confirmedTotalOf(flightData: unknown): number | null {
  const valid = positive(record(flightData).confirmedTotalPrice);
  return valid === null ? null : roundUpToFive(valid);
}

/** Montant à régler : celui confirmé par le conseiller, sinon le tarif relevé, ramené au multiple de 5 supérieur. */
export function payableTotalOf(flightData: unknown): number | null {
  const confirmed = confirmedTotalOf(flightData);
  if (confirmed !== null) return confirmed;
  const quoted = quotedTotalOf(flightData);
  return quoted === null || quoted < 1 ? null : roundUpToFive(quoted);
}

export function withoutServerFareKeys(flightData: Record<string, unknown>): Record<string, unknown> {
  const copy = { ...flightData };
  for (const key of SERVER_ONLY_FARE_KEYS) delete copy[key];
  return copy;
}

export function withConfirmedTotal(flightData: unknown, amount: number, at: Date): Record<string, unknown> {
  return { ...record(flightData), confirmedTotalPrice: roundUpToFive(amount), confirmedTotalAt: at.toISOString() };
}

/** Un montant confirmé très éloigné du tarif relevé est presque toujours une faute de frappe (un zéro en trop ou en moins). */
export function refuseConfirmedTotal(amount: number, quoted: number | null): string | null {
  if (!Number.isInteger(amount) || amount <= 0) return "Saisissez un montant en francs CFA, sans décimale.";
  if (amount % 5 !== 0) return "Le montant doit être un multiple de 5 : CinetPay refuse les autres.";
  if (quoted !== null && (amount > quoted * 3 || amount < quoted / 3)) return "Ce montant est trop éloigné du tarif relevé : vérifiez qu’il ne manque pas un zéro.";
  return null;
}

/** Pourquoi le paiement en ligne n'est pas (ou plus) ouvert pour cette réservation ; null quand le client peut payer. */
export function onlinePaymentClosedReason(request: { status?: string | null; clientValidated?: boolean | null; onlinePaymentStatus?: string | null }): string | null {
  if (request.status === "issued") return "Le billet est déjà émis : aucun paiement n’est attendu.";
  if (request.status === "cancelled") return "Cette réservation est annulée : aucun paiement en ligne n’est possible.";
  if (request.onlinePaymentStatus === "SUCCESS") return "Cette réservation est déjà réglée en ligne.";
  if (request.clientValidated) return "Un paiement est déjà déclaré pour cette réservation : l’agence le vérifie. Ne payez pas une seconde fois.";
  if (!flightPaymentExpected(request.status)) return "Un conseiller doit d’abord confirmer le tarif et la disponibilité. Aucun paiement n’est attendu pour le moment.";
  return null;
}
