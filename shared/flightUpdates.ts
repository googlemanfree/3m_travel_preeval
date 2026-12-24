/**
 * Informations de vol publiées par le comptoir (horaire confirmé, retard, changement d'horaire, terminal, vol annulé).
 * Aucune source automatique de statut n'est branchée : chaque information est relevée par un conseiller auprès de la compagnie,
 * datée, et gardée dans l'historique de la demande (action `flight_update_published`, sans migration). Fonctions pures.
 */
import { HISTORY, planPreDepartureReminder, departureAtOf, type HistoryRow } from "./flightFollowUps";
import { formatFlightDateFr } from "./flightLegDisplay";

export const FLIGHT_UPDATE_KINDS = ["confirmed", "delayed", "schedule_change", "terminal", "cancelled"] as const;
export type FlightUpdateKind = (typeof FLIGHT_UPDATE_KINDS)[number];
export const FLIGHT_UPDATE_LABELS: Record<FlightUpdateKind, string> = {
  confirmed: "Horaire confirmé",
  delayed: "Vol retardé",
  schedule_change: "Horaire modifié",
  terminal: "Terminal communiqué",
  cancelled: "Vol annulé par la compagnie",
};
export const FLIGHT_UPDATE_TONES: Record<FlightUpdateKind, "ok" | "warning" | "danger" | "info"> = { confirmed: "ok", delayed: "warning", schedule_change: "warning", terminal: "info", cancelled: "danger" };

export const FLIGHT_LEGS = ["outbound", "inbound"] as const;
export type FlightLegKey = (typeof FLIGHT_LEGS)[number];
export const FLIGHT_LEG_LABELS: Record<FlightLegKey, string> = { outbound: "Vol aller", inbound: "Vol retour" };

export type FlightUpdateInput = { leg: FlightLegKey; kind: FlightUpdateKind; date: string | null; time: string | null; terminal: string | null; note: string };
export type FlightUpdate = FlightUpdateInput & { id: number; publishedAt: string };

const record = (value: unknown): Record<string, unknown> => (value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {});
const isoDate = (value: unknown): string | null => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value ? value : null;
};
const clock = (value: unknown): string | null => (typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value) ? value : null);

/** Ce qui manque pour publier, en une phrase ; null si l'information est complète. */
export function refuseFlightUpdate(input: FlightUpdateInput, flightData: unknown): string | null {
  if (input.leg === "inbound" && Object.keys(record(record(flightData).returnFlight)).length === 0) return "Cette réservation n’a pas de vol retour.";
  if (input.date && !isoDate(input.date)) return "Date du vol invalide.";
  if (input.time && !clock(input.time)) return "Heure du vol invalide.";
  if ((input.kind === "delayed" || input.kind === "schedule_change") && !input.time) return "Indiquez la nouvelle heure de départ.";
  if (input.kind === "terminal" && !input.terminal?.trim()) return "Indiquez le terminal.";
  return null;
}

/** Informations publiées, la plus récente d'abord. Une ligne illisible est ignorée. */
export function collectFlightUpdates(rows: HistoryRow[]): FlightUpdate[] {
  return rows.flatMap((row): FlightUpdate[] => {
    if (row.action !== HISTORY.flightUpdate) return [];
    let raw: Record<string, unknown> = {};
    try { raw = record(JSON.parse(row.newValue ?? "")); } catch { return []; }
    const kind = FLIGHT_UPDATE_KINDS.find((value) => value === raw.kind);
    if (!kind) return [];
    return [{
      id: row.id ?? 0,
      leg: raw.leg === "inbound" ? "inbound" : "outbound",
      kind,
      date: isoDate(raw.date),
      time: clock(raw.time),
      terminal: typeof raw.terminal === "string" && raw.terminal.trim() ? raw.terminal.trim().slice(0, 20) : null,
      note: typeof raw.note === "string" ? raw.note.slice(0, 500) : "",
      publishedAt: row.createdAt.toISOString(),
    }];
  }).sort((a, b) => b.publishedAt.localeCompare(a.publishedAt) || b.id - a.id);
}

/** « Nouveau départ : mar. 19 janv. 2027 à 23:50 · terminal 2E ». Chaîne vide s'il n'y a que le titre. */
export function flightUpdateLine(update: Pick<FlightUpdateInput, "kind" | "date" | "time" | "terminal">): string {
  const moment = [update.date ? formatFlightDateFr(update.date) : "", update.time ? (update.date ? `à ${update.time}` : update.time) : ""].filter(Boolean).join(" ");
  const departure = moment ? `${update.kind === "delayed" || update.kind === "schedule_change" ? "Nouveau départ" : "Départ"} : ${moment}` : "";
  return [departure, update.terminal ? `terminal ${update.terminal}` : ""].filter(Boolean).join(" · ");
}

/** Terminal, heure et état retenus pour un vol : la dernière valeur connue de chaque champ ; « annulé » seulement si c'est la dernière nouvelle. */
export function currentFlightInfo(updates: FlightUpdate[], leg: FlightLegKey): { terminal: string | null; date: string | null; time: string | null; cancelled: boolean; checkedAt: string | null } {
  const own = updates.filter((update) => update.leg === leg);
  const status = own.find((update) => update.kind !== "terminal");
  const timed = own.find((update) => update.time);
  return { terminal: own.find((update) => update.terminal)?.terminal ?? null, date: timed?.date ?? null, time: timed?.time ?? null, cancelled: status?.kind === "cancelled", checkedAt: own[0]?.publishedAt ?? null };
}

/** Heure de départ d'un vol, corrigée par la dernière information publiée. null si le vol n'existe pas ou si sa date est illisible. */
export function effectiveDeparture(flightData: unknown, updates: FlightUpdate[], leg: FlightLegKey): Date | null {
  const flight = record(leg === "outbound" ? flightData : record(flightData).returnFlight);
  const info = currentFlightInfo(updates, leg);
  return departureAtOf({ departureDate: info.date ?? flight.departureDate, departureTime: info.time ?? flight.departureTime });
}

const HOUR = 3_600_000;
export const EVE_REMINDER_HOURS = 36;
export const RETURN_REMINDER_HOURS = 48;
/** Heures avant le départ à partir desquelles le comptoir doit avoir relevé l'horaire et le terminal. */
export const DEPARTURE_CHECK_HOURS = 48;

export type TripReminderStage = "1" | "2" | "retour";

/**
 * Rappel de voyage dû aujourd'hui (billet émis) : « 1 » dans les 3 jours avant le départ, « 2 » la veille, « retour » avant le vol retour.
 * Chacun une seule fois, au moins 20 h entre deux, et jamais pour un vol annulé par la compagnie.
 */
export function planTripReminder(input: { status: string; flightData: unknown; updates: FlightUpdate[]; sent: Array<{ stage: string; at: Date }>; now: Date }): TripReminderStage | null {
  if (input.status !== "issued") return null;
  const now = input.now.getTime();
  if (input.sent.some((entry) => now - entry.at.getTime() < 20 * HOUR)) return null;
  const done = (stage: TripReminderStage) => input.sent.some((entry) => entry.stage === stage);
  const departureAt = effectiveDeparture(input.flightData, input.updates, "outbound");
  if (!currentFlightInfo(input.updates, "outbound").cancelled) {
    if (planPreDepartureReminder({ status: input.status, departureAt, alreadySent: done("1") || done("2"), now: input.now })) return "1";
    const left = departureAt ? departureAt.getTime() - now : -1;
    if (left > 0 && left <= EVE_REMINDER_HOURS * HOUR && !done("2")) return "2";
  }
  const returnAt = effectiveDeparture(input.flightData, input.updates, "inbound");
  const left = returnAt ? returnAt.getTime() - now : -1;
  return left > 0 && left <= RETURN_REMINDER_HOURS * HOUR && !done("retour") && !currentFlightInfo(input.updates, "inbound").cancelled ? "retour" : null;
}

/** Vols émis qui partent bientôt sans information relevée depuis moins de 48 h : le comptoir doit vérifier l'horaire et le terminal. */
export function departuresToCheck(input: { status: string; flightData: unknown; updates: FlightUpdate[]; now: Date }): Array<{ leg: FlightLegKey; departureAt: Date }> {
  if (input.status !== "issued") return [];
  return FLIGHT_LEGS.flatMap((leg) => {
    const departureAt = effectiveDeparture(input.flightData, input.updates, leg);
    const left = departureAt ? departureAt.getTime() - input.now.getTime() : -1;
    if (!departureAt || left <= 0 || left > DEPARTURE_CHECK_HOURS * HOUR) return [];
    const checkedAt = currentFlightInfo(input.updates, leg).checkedAt;
    return checkedAt && input.now.getTime() - new Date(checkedAt).getTime() <= DEPARTURE_CHECK_HOURS * HOUR ? [] : [{ leg, departureAt }];
  });
}

/** Carte de voyage disponible : billet émis, paiement en ligne confirmé par le serveur, ou paiement confirmé par le comptoir (dernière décision). */
export function isTripPaid(request: { status: string; onlinePaymentStatus?: string | null }, history: HistoryRow[]): boolean {
  if (request.status === "cancelled") return false;
  if (request.status === "issued" || request.onlinePaymentStatus === "SUCCESS") return true;
  const decision = history.filter((row) => row.action === "payment_approved" || row.action === "payment_rejected").sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || (b.id ?? 0) - (a.id ?? 0))[0];
  return decision?.action === "payment_approved";
}
