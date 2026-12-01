import { and, eq, gte, isNotNull, lte, notInArray } from "drizzle-orm";
import { flightBookingRequests, tourismServiceRequests } from "../../drizzle/schema";
import { departureLabel, flightDepartureAt, passengerCount } from "../../shared/flightUrgency";
import { buildAgenda, type AgendaEvent } from "../../shared/unifiedAgenda";
import type { getDb } from "../db";
import { readFlightTestIds } from "./flightTestMarkers";
import { listUpcomingAppointments } from "./consultationSlots";
import { loadPassportAlerts } from "./passportAlerts";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

const day = (value: unknown): string => (value instanceof Date ? value.toISOString().slice(0, 10) : String(value ?? "").slice(0, 10));

/** Événements des `days` prochains jours. Les demandes de test sont exclues ; aucune donnée n'est modifiée. */
export async function loadUnifiedAgenda(db: Db, from: string, to: string, now = new Date()): Promise<AgendaEvent[]> {
  const events: AgendaEvent[] = [];

  const stays = await db.select({ id: tourismServiceRequests.id, reference: tourismServiceRequests.reference, fullName: tourismServiceRequests.fullName, destination: tourismServiceRequests.destination, departureDate: tourismServiceRequests.departureDate, returnDate: tourismServiceRequests.returnDate, travelers: tourismServiceRequests.travelersCount })
    .from(tourismServiceRequests)
    .where(and(eq(tourismServiceRequests.status, "confirmed"), isNotNull(tourismServiceRequests.departureDate), gte(tourismServiceRequests.departureDate, new Date(`${from}T00:00:00Z`)), lte(tourismServiceRequests.departureDate, new Date(`${to}T00:00:00Z`)))).limit(500);
  for (const stay of stays) {
    events.push({ id: `stay:${stay.id}`, kind: "stay", at: day(stay.departureDate), hasTime: false, title: `${stay.fullName} → ${stay.destination}`, detail: `${stay.reference} · ${stay.travelers} voyageur(s)${stay.returnDate ? ` · retour le ${day(stay.returnDate)}` : ""}` });
  }

  const testIds = new Set(await readFlightTestIds(db));
  const flights = await db.select({ id: flightBookingRequests.id, requestRef: flightBookingRequests.requestRef, flightData: flightBookingRequests.flightData, passengerData: flightBookingRequests.passengerData, status: flightBookingRequests.status })
    .from(flightBookingRequests).where(notInArray(flightBookingRequests.status, ["cancelled"])).limit(2000);
  for (const flight of flights) {
    if (testIds.has(flight.id)) continue;
    const data = flight.flightData as Record<string, unknown>;
    if (!flightDepartureAt(data)) continue;
    const label = departureLabel(data);
    const iso = String(data.departureDate).slice(0, 10);
    const time = typeof data.departureTime === "string" && /^\d{1,2}:\d{2}/.test(data.departureTime.trim()) ? data.departureTime.trim().slice(0, 5).padStart(5, "0") : null;
    const travelers = passengerCount(flight.passengerData, data);
    events.push({ id: `flight:${flight.id}`, kind: "flight", at: time ? `${iso}T${time}` : iso, hasTime: Boolean(time), title: `${String(data.origin ?? "")} → ${String(data.destination ?? "")}`.trim(), detail: `${flight.requestRef} · ${travelers ?? "?"} passager(s) · ${label ?? "date à confirmer"}` });
  }

  for (const appointment of await listUpcomingAppointments(db, now, 24 * 90).catch(() => [])) {
    events.push({ id: `appointment:${appointment.requestId}`, kind: "appointment", at: appointment.startsAt, hasTime: true, title: `Consultation : ${appointment.fullName}`, detail: `${appointment.label}${appointment.targetCountry ? ` · ${appointment.targetCountry}` : ""}` });
  }

  for (const alert of await loadPassportAlerts(db, now).catch(() => [])) {
    events.push({ id: `passport:${alert.candidateId}`, kind: "passport", at: alert.expiryDate, hasTime: false, title: `Passeport de ${alert.fullName}`, detail: alert.message, href: `/admin?open=account_${alert.candidateId}` });
  }

  return buildAgenda(events, from, to);
}
