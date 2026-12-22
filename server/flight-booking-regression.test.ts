import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const projectRoot = resolve(import.meta.dirname, "..");
const readProjectFile = (relativePath: string) =>
  readFileSync(resolve(projectRoot, relativePath), "utf8");

describe("flight booking regression contracts", () => {
  it("persists the selected flight before opening checkout", () => {
    const flightsPage = readProjectFile("client/src/pages/Flights.tsx");

    expect(flightsPage).toContain('sessionStorage.setItem("3m-selected-flight"');
    expect(flightsPage).toContain("selectedAt: Date.now()");
    expect(flightsPage).toContain('onClick={handleOpenCheckout}');
  });

  it("does not show a hardcoded price when checkout has no selected flight", () => {
    const checkout = readProjectFile("client/src/pages/FlightBookingCheckout.tsx");

    expect(checkout).toContain('sessionStorage.getItem("3m-selected-flight")');
    expect(checkout).toContain("parsed.flight?.id === params?.flightId");
    expect(checkout).toContain("selectedFlight ? formatXaf(quotedTotalPrice ?? selectedFlight.totalPrice)");
    expect(checkout).toContain("Aucun vol sélectionné");
    expect(checkout).not.toContain("450 000 FCFA");
  });

  it("generates a real PDF from the selected flight and prevents duplicate clicks", () => {
    const checkout = readProjectFile("client/src/pages/FlightBookingCheckout.tsx");

    expect(checkout).toContain('await import("jspdf")');
    // Une demande n'est pas un billet : le nom du fichier non plus.
    expect(checkout).toContain('pdf.save(`Demande_vol_3M_${dossierRef}.pdf`)');
    expect(checkout).not.toContain("Billet_3M_Travel_");
    expect(checkout).toContain("isTicketExporting");
    expect(checkout).toContain('toast({ title: "PDF téléchargé"');
    expect(checkout).toContain("calendarRange(selectedFlight)");
    expect(checkout).not.toContain("20260901T100000Z");
  });

  it("garde le statut du fournisseur explicite et n'affiche jamais un tarif de démonstration", () => {
    const flightsRouter = readProjectFile("server/routers/flights.ts");
    const flightsPage = readProjectFile("client/src/pages/Flights.tsx");

    expect(flightsRouter).toContain("providerStatus: \"live\"");
    expect(flightsRouter).not.toContain("isDemo: true");
    expect(flightsPage).not.toContain("Tarif indicatif — Simulation");
    expect(flightsPage).toContain('data-testid="fare-provenance"');
  });

  it("expose la file opérationnelle des réservations dans le tableau de bord administrateur", () => {
    const adminDashboard = readProjectFile("client/src/pages/AdminDashboard.tsx");
    const flightQueue = readProjectFile("client/src/pages/FlightAgentDashboard.tsx");

    expect(adminDashboard).toContain('import FlightAgentDashboard from "@/pages/FlightAgentDashboard"');
    expect(adminDashboard).toContain('<TabsContent value="flights"');
    expect(adminDashboard).toContain("Réservations vols");
    expect(adminDashboard).toContain("flightBooking.getQueueSummary");
    expect(flightQueue).toContain("flightBooking.getQueue.useQuery");
    expect(flightQueue).toContain("Demandes de réservation");
  });
});
