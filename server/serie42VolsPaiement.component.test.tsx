// @vitest-environment jsdom
import React from "react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CinetPaySheet } from "../client/src/components/CinetPaySheet";
import { flightPhrase } from "../client/src/i18n/flightPhrases";
import { ActiveFilterChips, DayStepper } from "../client/src/components/FlightResultsTools";

const read = (path: string) => readFileSync(resolve(import.meta.dirname, "..", path), "utf8");
afterEach(cleanup);

describe("série 42 : reprise d'un paiement et résultats de vols", () => {
  const sheet = (props: Record<string, unknown>) => render(<CinetPaySheet title="Paiement du vol" referenceLabel="Réservation" reference="R" amount="1" lines={[]} errorMessage={null} successMessage="ok" payLabel="Payer" onPay={vi.fn()} onVerifyAgain={vi.fn()} status="idle" {...props as any} />);

  it("un paiement déjà ouvert propose d'abord de vérifier ; repayer reste un choix explicite", () => {
    const onVerifyAgain = vi.fn(); const onPay = vi.fn();
    sheet({ status: "resume", onVerifyAgain, onPay });
    expect(screen.getByTestId("payment-resume").textContent).toContain("déjà été ouvert");
    fireEvent.click(screen.getByTestId("payment-check"));
    expect(onVerifyAgain).toHaveBeenCalledTimes(1);
    expect(onPay).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("payment-restart"));
    expect(onPay).toHaveBeenCalledTimes(1);
  });

  it("guichet fermé sans réponse : le client peut sortir de l'attente", () => {
    const onLeaveWaiting = vi.fn();
    sheet({ status: "waiting", onLeaveWaiting });
    fireEvent.click(screen.getByTestId("payment-left"));
    expect(onLeaveWaiting).toHaveBeenCalled();
  });

  it("jour précédent indisponible s'il est passé ; jour suivant relance une seule recherche, au clic", () => {
    const onPick = vi.fn();
    render(<DayStepper date="2027-01-18" previous={null} next="2027-01-19" onPick={onPick} />);
    expect((screen.getByTestId("day-previous") as HTMLButtonElement).disabled).toBe(true);
    expect(onPick).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("day-next"));
    expect(onPick).toHaveBeenCalledWith("2027-01-19");
  });

  it("chaque filtre en cours se retire seul", () => {
    const onRemove = vi.fn();
    render(<ActiveFilterChips chips={[{ id: "a", label: "Soir", onRemove }]} onReset={vi.fn()} />);
    fireEvent.click(screen.getByTestId("filter-chip"));
    expect(onRemove).toHaveBeenCalled();
  });

  it("le numéro de passeport n'est jamais gardé dans le brouillon, ni l'e-mail dans l'adresse de paiement du suivi", () => {
    const checkout = read("client/src/pages/FlightBookingCheckout.tsx");
    const fields = checkout.slice(checkout.indexOf("const DRAFT_FIELDS"), checkout.indexOf("function readBookingDraft"));
    expect(fields).not.toMatch(/passport|dateOfBirth/);
    expect(read("client/src/pages/SuiviVol.tsx")).toContain("flightPaymentHref(");
  });

  it("les liens partagés gardent enfants et bébés, et le choix du retour passe au-dessus de l'en-tête", () => {
    const page = read("client/src/pages/Flights.tsx");
    expect(page).toContain('params.set("children"');
    expect(page).toContain('params.set("infants"');
    expect(page).toContain("return createPortal(");
  });

  it("en anglais, les phrases à valeurs variables sont traduites en entier ou laissées telles quelles", () => {
    expect(flightPhrase("lun. 1 févr. 2027, vol AT 761")).toBe("Mon 1 Feb 2027, flight AT 761");
    expect(flightPhrase("dim. 17 janv. 2027")).toBe("Sun 17 Jan 2027");
    expect(flightPhrase("2h30 d’attente à Casablanca")).toBe("2h30 layover in Casablanca");
    expect(flightPhrase("Bagage cabine : 1 compris · Bagage en soute : en supplément")).toBe("Cabin baggage: 1 included · Checked baggage: at extra cost");
    expect(flightPhrase("+ 34 500 FCFA par rapport au total le plus bas")).toBe("+ 34 500 FCFA compared with the lowest total");
    expect(flightPhrase("2 adultes, 1 enfant")).toBe("2 adults, 1 child");
    expect(flightPhrase("2 escales max")).toBe("2 stops max");
    expect(flightPhrase("Bagage cabine : inconnu · Bagage en soute : compris")).toBeNull();
    expect(flightPhrase("mar. 3 brumaire 2027")).toBeNull();
  });
});
