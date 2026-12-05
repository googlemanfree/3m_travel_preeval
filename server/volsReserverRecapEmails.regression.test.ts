import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cabinLabelFr, describeFlightLeg, formatFlightDateFr, stopsLabelFr } from "../shared/flightLegDisplay";
import { buildBookingConfirmationEmail, renderFlightLegsHtml } from "./services/flightBookingConfirmation";

const read = (path: string) => readFileSync(path, "utf8");
const outbound = { airline: { name: "Royal Air Maroc" }, flightNumber: "AT 286", origin: "NSI", originCity: "Yaoundé", destination: "CDG", destinationCity: "Paris", departureDate: "2026-12-19", departureTime: "05:05", arrivalTime: "16:25", duration: "11h20", stops: 1 };
const inbound = { airline: { name: "Royal Air Maroc" }, flightNumber: "AT 789", origin: "CDG", originCity: "Paris", destination: "NSI", destinationCity: "Yaoundé", departureDate: "2027-01-02", departureTime: "17:35", arrivalTime: "04:05", duration: "34h30", stops: 1 };

describe("affichage d'un vol : formats français partagés", () => {
  it("dates, cabines et escales sont lisibles ; rien n'est inventé quand une donnée manque", () => {
    expect(formatFlightDateFr("2026-12-19")).toBe("sam. 19 déc. 2026");
    expect(formatFlightDateFr("2027-01-02")).toBe("sam. 2 janv. 2027");
    expect(formatFlightDateFr("n'importe quoi")).toBe("n'importe quoi");
    expect(formatFlightDateFr(null)).toBe("date à confirmer");
    expect(cabinLabelFr("ECONOMY")).toBe("Économique");
    expect(cabinLabelFr("BUSINESS")).toBe("Affaires");
    expect(cabinLabelFr(undefined)).toBe("à confirmer");
    expect(stopsLabelFr(0)).toBe("Vol direct");
    expect(stopsLabelFr(2)).toBe("2 escales");
    expect(stopsLabelFr(undefined)).toBe("escales à confirmer");
    const leg = describeFlightLeg(outbound);
    expect(leg.route).toBe("Yaoundé (NSI) → Paris (CDG)");
    expect(leg.when).toBe("sam. 19 déc. 2026 · 05:05 → 16:25");
    expect(leg.carrier).toBe("Royal Air Maroc · AT 286");
    expect(leg.details).toBe("1 escale · durée 11h20");
    expect(describeFlightLeg({}).carrier).toBe("compagnie à confirmer");
  });
});

describe("e-mails de réservation : aller, retour, cabine et voyageurs", () => {
  const base = { requestRef: "3M-FL-ABC123", fullName: "Aïcha Ndiaye", origin: "Yaoundé", destination: "Paris", airline: "Royal Air Maroc", departure: "2026-12-19" };

  it("la réception détaille l'aller ET le retour (compagnie, numéro, jour, heures), la cabine en français et le nombre de voyageurs", () => {
    const { html } = buildBookingConfirmationEmail({ ...base, returnDeparture: "2027-01-02", quotedTotalPrice: 548249, outbound, inbound, cabin: "ECONOMY", travelers: 2 });
    for (const needle of ["Vol aller", "Vol retour", "AT 286", "AT 789", "sam. 19 déc. 2026", "sam. 2 janv. 2027", "17:35 → 04:05", "Économique", "Voyageurs :</strong> 2", "Tarif relevé aller-retour"]) expect(html, needle).toContain(needle);
    expect(html).not.toContain("ECONOMY");
  });

  it("sans détail de vol, l'ancien format reste produit", () => {
    const { html } = buildBookingConfirmationEmail({ ...base, returnDeparture: "2027-01-02" });
    expect(html).toContain("<strong>Départ :</strong> 2026-12-19");
    expect(html).not.toContain("Vol aller");
  });

  it("les textes de vol sont échappés", () => {
    expect(renderFlightLegsHtml({ outbound: { ...outbound, airline: { name: "<script>alert(1)</script>" } } })).not.toContain("<script>");
    expect(renderFlightLegsHtml({ outbound: null })).toBe("");
  });

  it("l'e-mail d'émission du billet nomme le voyageur, détaille le trajet et n'expose plus l'identifiant interne du vol", () => {
    const router = read("server/routers/flightBooking.ts");
    expect(router).not.toContain("Vol ID");
    expect(router).toContain("${issuedLegs}");
    expect(router).toContain('Bonjour${issuedName ? ` ${esc(issuedName)}` : ""},');
    expect(router).toContain("inbound: input.flightData.returnFlight");
  });
});

describe("parcours de réservation : bouton Réserver et récapitulatif cohérent", () => {
  it("la carte d'un aller-retour porte le bouton « Réserver » et annonce l'étape suivante ; chaque vol retour a son propre bouton Réserver", () => {
    const page = read("client/src/pages/Flights.tsx");
    expect(page).toContain('data-testid="choose-return-flight"');
    expect(page).toMatch(/<Plane className="w-4 h-4 mr-1" \/> Réserver\s*<\/Button>/);
    expect(page).toContain('data-testid="flight-reserve-step"');
    expect(page).toContain("Étape 1 sur 2 : vous choisissez ensuite votre vol retour.");
    expect(page).toContain('data-testid="reserve-with-return-flight"');
    expect(page).toContain("Total aller-retour : {formatXAF(option.totalPrice)}");
    expect(page).toContain("{formatFlightDateFr(option.departureDate)}");
  });

  it("la fenêtre du vol retour est une vraie boîte de dialogue : titre relié, focus à l'ouverture et au retour", () => {
    const page = read("client/src/pages/Flights.tsx");
    expect(page).toContain('aria-labelledby="return-flight-title"');
    expect(page).toContain('id="return-flight-title"');
    expect(page).toContain("ref={panelRef} tabIndex={-1}");
    expect(page).toContain("return () => opener?.focus();");
  });

  it("le récapitulatif détaille aller et retour au même niveau, la classe en français et les voyageurs", () => {
    const checkout = read("client/src/pages/FlightBookingCheckout.tsx");
    for (const needle of ['title="Vol aller"', 'title="Vol retour"', 'testId="checkout-return-leg"', "cabinLabelFr(selectedFlight.cabinClass)", 'data-testid="checkout-passengers"']) expect(checkout, needle).toContain(needle);
    expect(checkout).not.toContain("{selectedFlight?.cabinClass || \"À confirmer\"}");
  });

  it("une demande non émise ne se présente plus comme un billet électronique et n'offre plus de pass portefeuille inutilisable", () => {
    const checkout = read("client/src/pages/FlightBookingCheckout.tsx");
    expect(checkout).toContain("Télécharger mon récapitulatif de demande (PDF)");
    expect(checkout).not.toContain("Télécharger mon billet électronique (PDF)");
    expect(checkout).not.toMatch(/Apple Wallet|Google Wallet/);
  });
});
