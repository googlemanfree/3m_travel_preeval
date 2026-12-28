// @vitest-environment jsdom
import React from "react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

(globalThis as any).React = React;

let handlers: { onSuccess?: () => void; onError?: () => void } = {};
const mutate = vi.fn();
vi.mock("@/lib/trpc", () => ({
  trpc: {
    contact: { sendContactEmail: { useMutation: (options: typeof handlers) => { handlers = options; return { mutate, isPending: false }; } } },
    flights: {
      priceAlertStatus: { useQuery: () => ({ data: { automatic: true } }) },
      createPriceAlert: { useMutation: () => ({ mutate: vi.fn(), isPending: false }) },
    },
  },
}));

import { FareHighlights } from "../client/src/components/FlightFareTools";
import { FlightQuoteRequest } from "../client/src/components/FlightQuoteRequest";
import { averagePerTraveler, fareHighlights } from "../client/src/data/flightFares";
import { buildQuoteMessage, prefillFromOffer, prefillFromSearch, priceGaps, quoteReference, travelersText, type QuotedFlight } from "../client/src/data/flightQuote";
import { downloadFlightFareSheet, fareSheetRows } from "../client/src/lib/flightFareSheetPdf";

afterEach(cleanup);
beforeEach(() => mutate.mockClear());

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");
const flight = (id: string, totalPrice: number, extra: Partial<QuotedFlight> = {}): QuotedFlight => ({
  id, airline: `Compagnie ${id}`, flightNumber: `${id} 100`, origin: "Yaoundé (NSI)", destination: "Paris (CDG)", departureDate: "2027-03-10",
  departureTime: "21:25", arrivalTime: "07:30 (+1 j)", duration: "9h05", stops: 1, totalPrice, ...extra,
});
const search = { tripType: "ROUND_TRIP" as const, origin: "NSI", destination: "CDG", departureDate: "2027-03-10", returnDate: "2027-03-24", passengers: { adults: 2, children: 1, infants: 0, cabinClass: "BUSINESS" }, retrievedAt: "2027-02-01T10:00:00Z" };
const change = (name: string, value: string) => fireEvent.change(document.querySelector(`[name=${name}]`)!, { target: { value } });
const fillContact = () => { change("quoteName", "Awa Test"); change("quotePhone", "699000000"); change("quoteEmail", "awa@example.com"); };
const submit = () => fireEvent.submit(document.querySelector("form")!);

describe("repères de prix", () => {
  const candidate = (id: string, totalPrice: number, durationMinutes: number, stops: number) => ({ id, totalPrice, durationMinutes, stops, duration: `${durationMinutes} min`, airline: { name: id } });

  it("désigne le tarif le plus bas, le trajet le plus court et le direct le moins cher, sans répéter un vol", () => {
    const flights = [candidate("a", 500, 900, 2), candidate("b", 700, 400, 0), candidate("c", 650, 420, 0)];
    expect(fareHighlights(flights).map(({ view, flight: { id } }) => [view, id])).toEqual([["cheapest", "a"], ["fastest", "b"], ["direct", "c"]]);
    expect(fareHighlights([candidate("a", 500, 400, 0), candidate("b", 700, 900, 1)]).map(({ view }) => view)).toEqual(["cheapest"]);
  });

  it("ne dit rien d'un vol seul, d'un prix absent ou d'une durée inconnue", () => {
    expect(fareHighlights([candidate("a", 500, 400, 0)])).toEqual([]);
    expect(fareHighlights([candidate("a", 0, 400, 0), candidate("b", 700, 900, 1)])).toEqual([]);
    expect(fareHighlights([candidate("a", 500, 0, 1), candidate("b", 700, 900, 1)]).map(({ view, flight: { id } }) => [view, id])).toEqual([["cheapest", "a"], ["fastest", "b"]]);
    expect(averagePerTraveler(900_000, 1)).toBeNull();
    expect(averagePerTraveler(900_000, 3)).toBe(300_000);
  });

  it("un appui demande le classement correspondant", () => {
    const onView = vi.fn();
    render(<FareHighlights flights={[candidate("a", 500, 900, 2), candidate("b", 700, 400, 0)]} active="cheapest" onView={onView} />);
    expect(screen.getByTestId("fare-highlight-cheapest").getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByTestId("fare-highlight-fastest"));
    expect(onView).toHaveBeenCalledWith("fastest");
  });
});

describe("demande de devis", () => {
  it("depuis la recherche : voyageurs, classe et vols choisis sont repris et transmis avec leurs prix", () => {
    render(<FlightQuoteRequest prefill={prefillFromSearch(search, [flight("AF", 565435), flight("ET", 520000)], 1)} />);
    expect(screen.getByTestId("quote-slip").textContent).toContain("2 adultes, 1 enfant");
    expect(screen.getAllByTestId("quote-option-gap").map((node) => node.textContent)).toEqual(["+ 45 435 FCFA", "Le moins cher des vols choisis"]);
    fillContact();
    submit();
    const payload = mutate.mock.calls[0][0];
    expect(payload.phone).toBe("699000000");
    expect(payload.message).toContain("Passagers : 2 adultes, 1 enfant");
    expect(payload.message).toContain("Classe : Affaires");
    expect(payload.message).toContain("Option 1 : Compagnie AF AF 100");
    expect(payload.message).toContain("565 435 FCFA aller-retour");
    expect(payload.message).toMatch(/Repère : DV-\d{6}-[2-9A-Z]{4}/);
    expect(payload.message.length).toBeLessThan(5000);
  });

  it("voyage modifié : les tarifs relevés ne sont plus joints, et la page le dit", () => {
    render(<FlightQuoteRequest prefill={prefillFromSearch(search, [flight("AF", 565435)], 2)} />);
    change("quoteDeparture", "2027-04-02");
    expect(screen.queryByTestId("quote-options")).toBeNull();
    expect(screen.queryByTestId("quote-prefill-note")).toBeNull();
    expect(screen.getByTestId("quote-slip").textContent).toContain("ne seront pas joints");
    fillContact();
    submit();
    expect(mutate.mock.calls[0][0].message).not.toMatch(/Option 1|Google Flights/);
  });

  it("offre suivie puis modifiée : l'alerte automatique de l'ancien parcours n'est plus proposée", () => {
    const offer = { tripType: "ROUND_TRIP" as const, from: { iata: "NSI", city: "Yaoundé" }, to: { iata: "CDG", city: "Paris" }, departureDate: "2027-03-10", returnDate: "2027-03-24", priceXaf: 457020, airline: "Air France", stops: 1 };
    render(<FlightQuoteRequest prefill={prefillFromOffer(offer, "watch", 3)} />);
    expect(screen.getByTestId("alert-consent")).toBeTruthy();
    change("quoteReturn", "2027-03-30");
    expect(screen.queryByTestId("alert-consent")).toBeNull();
  });

  it("plusieurs étapes : chaque étape part de la précédente et toutes sont transmises", () => {
    render(<FlightQuoteRequest prefill={prefillFromSearch({ ...search, tripType: "MULTI" }, [], 4)} />);
    expect(screen.getAllByTestId("quote-leg")).toHaveLength(2);
    expect((document.querySelector("[name=quoteOrigin2]") as HTMLInputElement).value).toBe("Paris (CDG)");
    change("quoteDestination2", "Village sans aéroport");
    fireEvent.blur(document.querySelector("[name=quoteDestination2]")!);
    change("quoteDeparture2", "2027-03-18");
    fillContact();
    submit();
    expect(mutate.mock.calls[0][0].message).toContain("1. Yaoundé (NSI) → Paris (CDG), le 2027-03-10");
    expect(mutate.mock.calls[0][0].message).toContain("2. Paris (CDG) → Village sans aéroport, le 2027-03-18");
  });

  it("départ et arrivée identiques : rien n'est envoyé", () => {
    render(<FlightQuoteRequest prefill={prefillFromSearch({ ...search, destination: "NSI" }, [], 5)} />);
    fillContact();
    submit();
    expect(mutate).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toContain("deux villes différentes");
  });

  it("après l'envoi : repère identique à celui reçu par l'agence, et WhatsApp en lien (jamais une fenêtre ouverte d'office)", () => {
    const { rerender } = render(<FlightQuoteRequest />);
    change("quoteOrigin", "Douala (DLA)");
    change("quoteDestination", "Paris (CDG)");
    fillContact();
    submit();
    React.act(() => handlers.onSuccess?.());
    rerender(<FlightQuoteRequest />);
    const reference = screen.getByTestId("quote-reference").textContent!;
    expect(mutate.mock.calls[0][0].message).toContain(reference);
    expect(decodeURIComponent(screen.getByTestId("quote-whatsapp").getAttribute("href")!)).toContain(reference);
    expect(read("client/src/components/FlightQuoteRequest.tsx")).not.toContain("window.open");
  });

  it("envoi en échec : la saisie reste en place et WhatsApp transmet la même demande", () => {
    render(<FlightQuoteRequest />);
    change("quoteOrigin", "Douala (DLA)");
    change("quoteDestination", "Paris (CDG)");
    fillContact();
    submit();
    React.act(() => handlers.onError?.());
    expect(screen.queryByTestId("quote-sent")).toBeNull();
    expect((document.querySelector("[name=quoteName]") as HTMLInputElement).value).toBe("Awa Test");
    expect(decodeURIComponent(screen.getByTestId("quote-failed").querySelector("a")!.getAttribute("href")!)).toContain("Itinéraire : Douala (DLA) → Paris (CDG)");
  });
});

describe("textes et relevé PDF", () => {
  it("voyageurs, écarts et repère", () => {
    expect(travelersText({ adults: 1, children: 0, infants: 0 })).toBe("1 adulte");
    expect(travelersText({ adults: 2, children: 2, infants: 1 })).toBe("2 adultes, 2 enfants, 1 bébé");
    expect(priceGaps([flight("a", 300), flight("b", 250)])).toEqual([50, 0]);
    expect(quoteReference(new Date("2027-01-15T10:00:00Z"), () => 0)).toBe("DV-270115-2222");
  });

  it("le message reste celui d'avant quand rien n'est ajouté", () => {
    const fields = { name: "A", phone: "6", origin: "X", destination: "Y", departure: "d", returnDate: "", travelers: "1", cabin: "Économique", budget: "" };
    expect(buildQuoteMessage("quote", fields, "").split("\n")).toHaveLength(8);
  });

  it("les lignes du PDF n'ont ni flèche ni espace fine, que ses polices ne savent pas écrire", async () => {
    const options = [flight("AF", 565435), flight("ET", 1520000)];
    const text = JSON.stringify(fareSheetRows({ options, roundTrip: true }));
    expect(text).not.toMatch(/→|\u202f|\u00a0/);
    expect(text).toContain("+ 954 565 FCFA");
    expect(read("client/src/lib/flightFareSheetPdf.ts")).toContain("n'est ni un devis ferme, ni une réservation, ni un billet");
    expect(downloadFlightFareSheet).toBeTypeOf("function");
  });
});

describe("page de vols", () => {
  const page = read("client/src/pages/Flights.tsx");
  const css = read("client/src/styles/carnetSerie40.css");

  it("« Multi-destinations » mène au devis et ne lance plus une recherche d'aller simple", () => {
    expect(page).toContain('const searchEnabled = searchRequested && tripType !== "MULTI";');
    expect(page).toContain('data-testid="flight-multi-quote"');
  });

  it("le filtre d'alliance trie les vols reçus, sans nouvelle recherche payante", () => {
    expect(page).not.toMatch(/alliance: selectedAlliance/);
    expect(page).toContain('selectedAlliance === "ALL" ||');
  });

  it("mouvements courts, jamais en boucle, coupés par les deux réglages de réduction", () => {
    expect(css).not.toMatch(/infinite|backdrop-filter|scale\(1\./);
    expect(css).toContain("@media (prefers-reduced-motion: no-preference)");
    expect(css).toContain("html.motion-disabled .quote-sent__stamp { animation: none; }");
  });
});
