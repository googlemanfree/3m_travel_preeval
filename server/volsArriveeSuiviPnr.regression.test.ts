import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { arrivalDayLabel, arrivalDayOffset, describeFlightLeg, parseDurationMinutes } from "../shared/flightLegDisplay";
import { flightTimeline } from "../shared/flightRequestStatus";
import { buildBookingConfirmationEmail } from "./services/flightBookingConfirmation";

const read = (path: string) => readFileSync(path, "utf8");

describe("jour d'arrivée : +1 jour quand le vol arrive le lendemain", () => {
  it("lit les durées", () => {
    expect(parseDurationMinutes("24h55")).toBe(1495);
    expect(parseDurationMinutes("11h20")).toBe(680);
    expect(parseDurationMinutes("9h")).toBe(540);
    expect(parseDurationMinutes("n/a")).toBeNull();
    expect(parseDurationMinutes(undefined)).toBeNull();
  });

  it("retrouve le nombre de jours sans connaître les fuseaux (cas mesurés sur NSI ↔ CDG)", () => {
    expect(arrivalDayOffset("05:05", "06:00", "24h55")).toBe(1);
    expect(arrivalDayOffset("17:35", "04:05", "34h30")).toBe(2);
    expect(arrivalDayOffset("05:05", "16:25", "11h20")).toBe(0);
    // Décalage horaire de 6 h (Paris → Montréal) : toujours le même jour.
    expect(arrivalDayOffset("10:00", "12:00", "8h")).toBe(0);
    // Donnée manquante ou incohérente : rien n'est affiché.
    expect(arrivalDayOffset(undefined, "06:00", "24h55")).toBe(0);
    expect(arrivalDayOffset("05:05", "06:00", "illisible")).toBe(0);
    expect(arrivalDayOffset("05:05", "06:00", "300h")).toBe(0);
    expect(arrivalDayLabel({ departureTime: "05:05", arrivalTime: "06:00", duration: "24h55" })).toBe("+1 jour");
    expect(arrivalDayLabel({ departureTime: "17:35", arrivalTime: "04:05", duration: "34h30" })).toBe("+2 jours");
    expect(arrivalDayLabel({ departureTime: "05:05", arrivalTime: "16:25", duration: "11h20" })).toBe("");
  });

  it("le jour d'arrivée figure dans le récapitulatif et les e-mails, et sur les cartes", () => {
    const leg = { airline: { name: "Royal Air Maroc" }, flightNumber: "AT 702", origin: "NSI", destination: "CDG", departureDate: "2026-12-19", departureTime: "05:05", arrivalTime: "06:00", duration: "24h55", stops: 1 };
    expect(describeFlightLeg(leg).when).toBe("sam. 19 déc. 2026 · 05:05 → 06:00 (+1 jour)");
    expect(buildBookingConfirmationEmail({ requestRef: "3M-FL-1", fullName: "A", origin: "Yaoundé", destination: "Paris", airline: "RAM", departure: "2026-12-19", outbound: leg }).html).toContain("06:00 (+1 jour)");
    const page = read("client/src/pages/Flights.tsx");
    expect(page).toContain('data-testid="flight-card-arrival-day"');
    expect(page).toContain("arrivalDayLabel(option)");
  });
});

describe("suivi client : étapes, PNR et vols détaillés", () => {
  it("les quatre étapes suivent le statut, sans date ni délai", () => {
    const states = (status: string, clientValidated = false) => flightTimeline({ status, clientValidated })?.map((step) => step.state);
    expect(states("pending_review")).toEqual(["current", "todo", "todo", "todo"]);
    expect(states("needs_info")).toEqual(["current", "todo", "todo", "todo"]);
    expect(states("revalidated")).toEqual(["done", "current", "todo", "todo"]);
    expect(states("awaiting_payment", true)).toEqual(["done", "done", "current", "todo"]);
    expect(states("issued", true)).toEqual(["done", "done", "done", "done"]);
    expect(flightTimeline({ status: "awaiting_payment", clientValidated: true })?.[2].label).toBe("Paiement déclaré, en cours de vérification");
    expect(flightTimeline({ status: "cancelled", clientValidated: false })).toBeNull();
  });

  it("le suivi public renvoie étapes, vols et PNR (PNR seulement une fois le billet émis) et la page les affiche", () => {
    const router = read("server/routers/flightFollowUp.ts");
    expect(router).toContain("timeline: flightTimeline({ status: request.status, clientValidated: request.clientValidated }),");
    expect(router).toContain('pnrReference: request.status === "issued" && request.pnrReference ? request.pnrReference.slice(0, 40) : null,');
    expect(router).toContain("outbound: describeFlightLeg(flight),");
    const page = read("client/src/pages/SuiviVol.tsx");
    for (const id of ["track-timeline", "track-pnr", "track-legs"]) expect(page).toContain(`data-testid="${id}"`);
  });
});
