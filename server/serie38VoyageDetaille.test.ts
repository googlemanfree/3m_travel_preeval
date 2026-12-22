import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ rows: new Map<any, any[]>(), emails: [] as any[], notified: [] as any[], whatsapp: [] as any[], nextId: 100 }));

vi.mock("./db", () => ({
  getDb: async () => ({
    select: () => ({ from: (table: any) => { const chain: any = { where: () => chain, orderBy: () => chain, limit: () => chain, offset: () => chain, then: (done: (rows: any[]) => unknown) => done(state.rows.get(table) ?? []) }; return chain; } }),
    insert: (table: any) => ({ values: async (values: any) => { state.rows.set(table, [...(state.rows.get(table) ?? []), { id: state.nextId++, createdAt: new Date(NOW), ...values }]); return [{ insertId: state.nextId - 1 }]; } }),
  }),
}));
vi.mock("./routers/adminAuth", () => ({ requireValidAdminSession: async (token: string) => { if (token !== "t") throw new Error("session"); return { email: "agent@3mtravelagency.com" }; } }));
vi.mock("./_core/email", () => ({ sendEmail: async (message: any) => { state.emails.push(message); } }));
vi.mock("./routers/adminNotifications", () => ({ notifyAdmins: async (input: any) => { state.notified.push(input); } }));
vi.mock("./services/stageWhatsApp", () => ({ sendStageChangeWhatsApp: async (_db: any, input: any) => { state.whatsapp.push(input); return { sent: true, reason: null }; } }));

import { flightBookingRequestHistory, flightBookingRequests } from "../drizzle/schema";
import { HISTORY, type HistoryRow } from "../shared/flightFollowUps";
import { arrivalDateOf, baggageLines, buildFlightIcs, calendarRange, itinerarySteps, legroomLabel, mergeBaggage, publicLeg, readBaggage, readSegmentExtras } from "../shared/flightItinerary";
import { collectFlightUpdates, currentFlightInfo, departuresToCheck, isTripPaid, planTripReminder, refuseFlightUpdate, type FlightUpdateInput } from "../shared/flightUpdates";
import { flightFollowUpRouter } from "./routers/flightFollowUp";
import { runFlightFollowUps } from "./scheduled/flightFollowUps";
import { buildPreDepartureEmail } from "./services/flightFollowUpEmails";
import { flightWhatsAppText } from "./services/flightWhatsApp";

const NOW = new Date("2027-01-18T10:00:00Z");
const hours = (count: number) => new Date(NOW.getTime() + count * 3_600_000);
const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const css = read("client/src/styles/carnetSerie38.css");

const flight = {
  airline: { name: "Royal Air Maroc" }, flightNumber: "AT 281", origin: "NSI", originCity: "Yaoundé", destination: "CDG", destinationCity: "Paris",
  departureDate: "2027-01-19", departureTime: "23:05", arrivalTime: "16:25", duration: "17h20", stops: 1, cabinClass: "ECONOMY", totalPrice: 500_000, departureToken: "secret-token",
  stopDetails: [{ airport: "CMN", airportName: "Casablanca", duration: "8h05", durationMinutes: 485 }],
  segments: [
    { airline: { name: "Royal Air Maroc" }, flightNumber: "AT 281", origin: "NSI", destination: "CMN", departureDate: "2027-01-19", departureTime: "23:05", arrivalDate: "2027-01-20", arrivalTime: "05:15", aircraft: "Boeing 737", overnight: true },
    { airline: { name: "Royal Air Maroc" }, flightNumber: "AT 780", origin: "CMN", destination: "CDG", departureDate: "2027-01-20", departureTime: "13:20", arrivalDate: "2027-01-20", arrivalTime: "16:25" },
  ],
  returnFlight: { airline: { name: "Royal Air Maroc" }, flightNumber: "AT 789", origin: "CDG", originCity: "Paris", destination: "NSI", destinationCity: "Yaoundé", departureDate: "2027-02-02", departureTime: "17:35", arrivalTime: "04:05", duration: "10h30", stops: 1 },
};
const booking = (overrides: Record<string, unknown> = {}) => ({ id: 5, requestRef: "3M-FL-TEST", candidateEmail: "client@example.com", candidatePhone: "+237694000000", status: "issued", clientValidated: true, onlinePaymentStatus: null, pnrReference: "ABC123", issuedPdfUrl: null, flightData: flight, passengerData: [{ travelerDetails: [{ fullName: "Aïcha Nkolo", passportNumber: "CE123456", passportExpiry: "2031-05-01", dateOfBirth: "1994-03-12" }] }], createdAt: hours(-200), ...overrides });
const historyRow = (action: string, newValue: string | null, at: Date, id = 1): HistoryRow => ({ id, requestId: 5, action, newValue, createdAt: at });
const update = (values: Partial<FlightUpdateInput>): FlightUpdateInput => ({ leg: "outbound", kind: "confirmed", date: null, time: null, terminal: null, note: "", ...values });
const published = (values: Partial<FlightUpdateInput>, at: Date, id = 1) => historyRow(HISTORY.flightUpdate, JSON.stringify(update(values)), at, id);
const api = () => flightFollowUpRouter.createCaller({ req: { headers: {}, socket: { remoteAddress: "10.0.0.38" } } } as any);
const history = () => state.rows.get(flightBookingRequestHistory) ?? [];
const db = async () => (await (await import("./db")).getDb())!;

beforeEach(() => { state.rows = new Map([[flightBookingRequests, [booking()]]]); state.emails = []; state.notified = []; state.whatsapp = []; });

describe("détails donnés par le fournisseur", () => {
  it("lit les deux écritures (SearchAPI et SerpApi) et n'ajoute aucun champ absent", () => {
    expect(readSegmentExtras({ duration: 425, airplane: "Airbus A330", is_overnight: true, detected_extensions: { legroom_short: "31 in" }, arrival_airport: { date: "2027-01-20" } })).toEqual({ arrivalDate: "2027-01-20", durationMinutes: 425, aircraft: "Airbus A330", legroom: "31 in", overnight: true });
    expect(readSegmentExtras({ overnight: true, often_delayed_by_over_30_min: true, legroom: "32 in" })).toEqual({ legroom: "32 in", overnight: true, oftenDelayed: true });
    expect(readSegmentExtras({})).toEqual({});
    expect(legroomLabel("31 in")).toBe("79 cm entre les sièges");
    expect(legroomLabel("large")).toBeNull();
  });

  it("bagages : compris, en supplément ou inconnus, jamais supposés", () => {
    expect(readBaggage({ baggage: { carry_on_bag: "included", carry_on_bags_included: 1, checked_bag: "for fee", checked_bags_included: 0 } })).toEqual({ carryOn: "included", carryOnCount: 1, checked: "fee", checkedCount: 0 });
    expect(readBaggage({ extensions: ["Checked baggage for a fee"] })).toMatchObject({ carryOn: "unknown", checked: "fee" });
    expect(readBaggage({ extensions: ["Carry-on bag not included"] })).toMatchObject({ carryOn: "fee" });
    expect(readBaggage({ extensions: ["Bag and fare conditions depend on the return flight"] })).toBeNull();
    expect(readBaggage({})).toBeNull();
    expect(baggageLines(null).map((line) => line.value)).toEqual(["à confirmer", "à confirmer"]);
  });

  it("aller-retour : « compris » seulement si les deux vols le disent", () => {
    const included = { carryOn: "included", carryOnCount: 1, checked: "included", checkedCount: 2 } as const;
    expect(mergeBaggage(included, { ...included, checkedCount: 1 }, true)).toEqual({ ...included, checkedCount: 1 });
    expect(mergeBaggage(included, null, true)).toBeNull();
    expect(mergeBaggage(included, { ...included, checked: "fee" }, true)?.checked).toBe("fee");
    expect(mergeBaggage(included, null, false)).toEqual(included);
  });

  it("vol par vol : l'attente est placée entre deux vols et une longue escale rappelle le visa de transit", () => {
    const steps = itinerarySteps(flight);
    expect(steps.map((step) => step.type)).toEqual(["flight", "layover", "flight"]);
    expect(steps[1]).toMatchObject({ place: "Casablanca (CMN)", duration: "8h05", alert: "long" });
    expect(itinerarySteps({ ...flight, segments: undefined })).toEqual([]);
  });

  it("le suivi public ne renvoie ni tarif ni jeton du fournisseur", () => {
    const text = JSON.stringify(publicLeg(flight));
    expect(text).not.toMatch(/secret-token|totalPrice|500000/);
    expect(publicLeg(undefined)).toBeNull();
  });
});

describe("agenda", () => {
  it("une arrivée le lendemain se termine le lendemain ; le retour a son événement ; aucun numéro de passeport", () => {
    expect(arrivalDateOf(flight)).toBe("2027-01-20");
    expect(calendarRange(flight.returnFlight)).toEqual({ start: "20270202T173500", end: "20270203T040500" });
    const ics = buildFlightIcs({ reference: "3M-FL-TEST", legs: [flight, flight.returnFlight], now: NOW });
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(ics).toContain("DTEND:20270120T162500");
    const checkout = read("client/src/pages/FlightBookingCheckout.tsx");
    expect(checkout).not.toMatch(/Passeport: \$\{formData/);
  });
});

describe("rappels de voyage", () => {
  const plan = (now: Date, sent: Array<{ stage: string; at: Date }> = [], updates: HistoryRow[] = []) => planTripReminder({ status: "issued", flightData: flight, updates: collectFlightUpdates(updates), sent, now });
  it("trois jours avant, la veille, puis avant le retour, une seule fois chacun", () => {
    expect(plan(new Date("2027-01-17T10:00:00Z"))).toBe("1");
    const first = { stage: "1", at: new Date("2027-01-17T10:00:00Z") };
    expect(plan(new Date("2027-01-17T12:00:00Z"), [first])).toBeNull();
    expect(plan(new Date("2027-01-19T10:00:00Z"), [first])).toBe("2");
    const both = [first, { stage: "2", at: new Date("2027-01-19T10:00:00Z") }];
    expect(plan(new Date("2027-01-25T10:00:00Z"), both)).toBeNull();
    expect(plan(new Date("2027-02-01T10:00:00Z"), both)).toBe("retour");
    expect(plan(new Date("2027-02-02T10:00:00Z"), [...both, { stage: "retour", at: new Date("2027-02-01T10:00:00Z") }])).toBeNull();
  });
  it("aucun rappel pour un vol annulé, et un vol décalé garde son rappel à la nouvelle date", () => {
    expect(plan(NOW, [], [published({ kind: "cancelled" }, hours(-1))])).toBeNull();
    expect(plan(NOW, [], [published({ kind: "schedule_change", date: "2027-01-25", time: "10:00" }, hours(-1))])).toBeNull();
  });
  it("le message rappelle enregistrement, bagages et visa sans inventer d'horaire limite", () => {
    const { html } = buildPreDepartureEmail({ requestRef: "R-123456", route: "Yaoundé → Paris", departureDate: "2027-01-19", pnrReference: null, siteUrl: "https://x.test", stopUrl: "https://x.test/stop" });
    for (const word of ["Enregistrement", "Bagages", "Visa", "Passeport"]) expect(html).toContain(word);
    expect(html).not.toMatch(/#1d4ed8|garanti|\d+\s*h(eures)? avant/i);
  });
});

describe("informations de vol", () => {
  it("refuse une information incomplète", () => {
    expect(refuseFlightUpdate(update({ kind: "delayed" }), flight)).toMatch(/heure/);
    expect(refuseFlightUpdate(update({ kind: "terminal" }), flight)).toMatch(/terminal/);
    expect(refuseFlightUpdate(update({ kind: "delayed", time: "25:00" }), flight)).toMatch(/invalide/);
    expect(refuseFlightUpdate(update({ leg: "inbound" }), { ...flight, returnFlight: null })).toMatch(/retour/);
  });

  it("garde le dernier terminal et la dernière heure connus, et ignore une ligne illisible", () => {
    const updates = collectFlightUpdates([published({ kind: "terminal", terminal: "2E" }, hours(-5), 1), published({ kind: "delayed", time: "23:50" }, hours(-1), 2), historyRow(HISTORY.flightUpdate, "illisible", hours(0), 3)]);
    expect(updates.map((entry) => entry.id)).toEqual([2, 1]);
    expect(currentFlightInfo(updates, "outbound")).toMatchObject({ terminal: "2E", time: "23:50", cancelled: false });
  });

  it("publie, date, prévient le client par e-mail et WhatsApp, et le suivi l'affiche", async () => {
    const result = await api().publishFlightUpdate({ sessionToken: "t", requestId: 5, leg: "outbound", kind: "delayed", time: "23:50", terminal: "2E" });
    expect(result).toEqual({ success: true, emailed: true, whatsapp: true });
    expect(state.emails[0]).toMatchObject({ to: "client@example.com" });
    expect(state.emails[0].html).toContain("Nouveau départ : 23:50 · terminal 2E");
    expect(state.whatsapp[0].message).not.toMatch(/ABC123|CE123456/);
    const tracked = await api().track({ requestRef: "3M-FL-TEST", email: "client@example.com" });
    expect(tracked.flightUpdates[0]).toMatchObject({ kind: "delayed", time: "23:50", terminal: "2E" });
    expect(tracked.cardAvailable).toBe(true);
  });

  it("vol annulé : l'équipe est alertée ; billet non émis ou session invalide : refus sans message", async () => {
    await api().publishFlightUpdate({ sessionToken: "t", requestId: 5, leg: "outbound", kind: "cancelled", notifyClient: false });
    expect(state.notified).toHaveLength(1);
    expect(state.emails).toHaveLength(0);
    state.rows.set(flightBookingRequests, [booking({ status: "revalidated" })]);
    await expect(api().publishFlightUpdate({ sessionToken: "t", requestId: 5, leg: "outbound", kind: "confirmed" })).rejects.toThrow(/billet émis/);
    await expect(api().publishFlightUpdate({ sessionToken: "x", requestId: 5, leg: "outbound", kind: "confirmed" })).rejects.toThrow();
    expect(state.emails).toHaveLength(0);
  });

  it("le comptoir est alerté une fois d'un départ sous 48 h sans horaire relevé, pas si l'information est récente", async () => {
    expect(departuresToCheck({ status: "issued", flightData: flight, updates: [], now: NOW }).map((item) => item.leg)).toEqual(["outbound"]);
    expect(departuresToCheck({ status: "issued", flightData: flight, updates: collectFlightUpdates([published({}, hours(-2))]), now: NOW })).toEqual([]);
    const first = await runFlightFollowUps(await db(), { now: NOW });
    expect(first.map((outcome) => outcome.kind).sort()).toEqual(["departure_check", "pre_departure"]);
    expect(state.whatsapp).toHaveLength(1);
    expect(await runFlightFollowUps(await db(), { now: hours(1) })).toEqual([]);
    expect(history().filter((row) => row.action === HISTORY.departureCheck)).toHaveLength(1);
  });

  it("aperçu : rien n'est envoyé ni journalisé", async () => {
    const outcomes = await runFlightFollowUps(await db(), { now: NOW, dryRun: true });
    expect(outcomes).toHaveLength(2);
    expect([state.emails, state.whatsapp, history()]).toEqual([[], [], []]);
  });
});

describe("carte de voyage", () => {
  it("disponible après confirmation du paiement seulement ; un rejet ou une annulation la retire", () => {
    expect(isTripPaid({ status: "revalidated" }, [])).toBe(false);
    expect(isTripPaid({ status: "awaiting_payment", onlinePaymentStatus: "PENDING" }, [])).toBe(false);
    expect(isTripPaid({ status: "awaiting_payment", onlinePaymentStatus: "SUCCESS" }, [])).toBe(true);
    const approved = historyRow("payment_approved", null, hours(-5), 1);
    expect(isTripPaid({ status: "revalidated" }, [approved])).toBe(true);
    expect(isTripPaid({ status: "pending_review" }, [approved, historyRow("payment_rejected", null, hours(-1), 2)])).toBe(false);
    expect(isTripPaid({ status: "cancelled", onlinePaymentStatus: "SUCCESS" }, [approved])).toBe(false);
  });

  it("le suivi la délivre à la bonne adresse seulement, et la refuse avant paiement", async () => {
    const card = await api().trackTravelCard({ requestRef: "3M-FL-TEST", email: "client@example.com" });
    expect(card.filename).toBe("Carte-de-voyage-3M-FL-TEST.pdf");
    expect(Buffer.from(card.pdfBase64, "base64").subarray(0, 5).toString("latin1")).toBe("%PDF-");
    await expect(api().trackTravelCard({ requestRef: "3M-FL-TEST", email: "autre@example.com" })).rejects.toThrow(/Aucune réservation/);
    state.rows.set(flightBookingRequests, [booking({ status: "awaiting_payment", clientValidated: true })]);
    await expect(api().trackTravelCard({ requestRef: "3M-FL-TEST", email: "client@example.com" })).rejects.toThrow(/après confirmation du paiement/);
  });
});

describe("page et styles", () => {
  it("le trajet et le total restent visibles sur téléphone pendant la saisie", () => {
    const page = read("client/src/pages/FlightBookingCheckout.tsx");
    expect(page).toContain("<FlightTripBar");
    expect(page).toContain("<FlightTripDetails");
    expect(css).toMatch(/\.trip-bar \{\s*position: fixed/);
    expect(css).toMatch(/min-width: 768px\) \{\s*\.trip-bar \{ display: none; \}/);
  });
  it("aucun mouvement en boucle, et les deux réglages de réduction sont respectés", () => {
    expect(css).not.toMatch(/infinite|backdrop-filter|gradient/);
    expect(css).toMatch(/prefers-reduced-motion: no-preference/);
    expect(css).toContain("html.motion-disabled :is(.trip-bar, .leg-steps, .flight-notice) { animation: none; }");
  });
  it("les messages WhatsApp renvoient au suivi, sans donnée d'identité", () => {
    expect(flightWhatsAppText("3M-FL-TEST", { type: "received", route: "Yaoundé → Paris" }, "https://x.test/")).toContain("https://x.test/suivi-vol?ref=3M-FL-TEST");
  });
});
