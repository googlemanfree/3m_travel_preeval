import { describe, expect, it } from "vitest";
import { confirmedTotalOf, onlinePaymentClosedReason, payableTotalOf, quotedTotalOf, refuseConfirmedTotal, withConfirmedTotal, withoutServerFareKeys } from "../shared/flightAmounts";
import { airlineOptions, clampPassengers, durationBounds, matchesTimeFilters, passengerParam, slotOf } from "../client/src/data/flightFilters";

describe("montant d'une réservation de vol", () => {
  it("le montant confirmé l'emporte sur le tarif relevé, sans l'effacer", () => {
    const flight = withConfirmedTotal({ totalPrice: 100_000, quotedTotalPrice: 565_435 }, 590_000, new Date("2026-12-29T10:00:00Z"));
    expect(payableTotalOf(flight)).toBe(590_000);
    expect(quotedTotalOf(flight)).toBe(565_435);
    expect(confirmedTotalOf({ quotedTotalPrice: 565_435 })).toBeNull();
  });
  it("le montant réglé est toujours un multiple de 5, jamais inférieur au tarif relevé", () => {
    expect(payableTotalOf({ quotedTotalPrice: 565_431 })).toBe(565_435);
    expect(payableTotalOf({ totalPrice: 0.2 })).toBeNull();
  });
  it("un navigateur ne peut pas fixer lui-même le montant confirmé", () => {
    expect(withoutServerFareKeys({ totalPrice: 5, confirmedTotalPrice: 5, confirmedTotalAt: "x" })).toEqual({ totalPrice: 5 });
  });
  it("refuse un zéro de trop, un zéro oublié ou un montant que CinetPay rejetterait", () => {
    expect(refuseConfirmedTotal(5_654_350, 565_435)).toMatch(/zéro/);
    expect(refuseConfirmedTotal(56_545, 565_435)).toMatch(/zéro/);
    expect(refuseConfirmedTotal(565_432, 565_435)).toMatch(/multiple de 5/);
    expect(refuseConfirmedTotal(600_000, 565_435)).toBeNull();
  });
  it("le paiement en ligne n'ouvre qu'après la confirmation du tarif, et se ferme dès qu'un paiement est connu", () => {
    for (const status of ["pending_review", "assigned", "needs_info", "issued", "cancelled"]) expect(onlinePaymentClosedReason({ status }), status).not.toBeNull();
    for (const status of ["revalidated", "awaiting_payment"]) {
      expect(onlinePaymentClosedReason({ status })).toBeNull();
      expect(onlinePaymentClosedReason({ status, clientValidated: true })).toMatch(/seconde fois/);
      expect(onlinePaymentClosedReason({ status, onlinePaymentStatus: "SUCCESS" })).toMatch(/déjà réglée/);
    }
  });
});

describe("filtres des résultats de vols", () => {
  const flight = (code: string, departureTime: string, durationMinutes: number, totalPrice: number) => ({ airline: { code, name: code }, departureTime, durationMinutes, stops: 1, totalPrice });
  it("range chaque départ dans son créneau, jamais au hasard", () => {
    expect(["00:10", "06:00", "12:00", "23:59", "", "99:00"].map(slotOf)).toEqual(["night", "morning", "afternoon", "evening", null, null]);
  });
  it("filtre par créneau et par durée ; un vol sans durée connue est écarté d'un filtre de durée", () => {
    const evening = flight("SN", "21:25", 545, 1);
    expect(matchesTimeFilters(evening, { slots: ["evening"], maxHours: 10 })).toBe(true);
    expect(matchesTimeFilters(evening, { slots: ["morning"], maxHours: null })).toBe(false);
    expect(matchesTimeFilters(evening, { slots: [], maxHours: 9 })).toBe(false);
    expect(matchesTimeFilters(flight("SN", "21:25", 0, 1), { slots: [], maxHours: 30 })).toBe(false);
  });
  it("compagnies : tarif le plus bas de chacune, de la moins chère à la plus chère", () => {
    expect(airlineOptions([flight("AF", "10:00", 1, 900), flight("SN", "10:00", 1, 700), flight("AF", "11:00", 1, 600)]).map(({ code, lowest, count }) => [code, lowest, count])).toEqual([["AF", 600, 2], ["SN", 700, 1]]);
  });
  it("pas de curseur de durée quand il n'y a rien à départager", () => {
    expect(durationBounds([{ durationMinutes: 545 }])).toBeNull();
    expect(durationBounds([{ durationMinutes: 545 }, { durationMinutes: 1500 }])).toEqual({ min: 10, max: 25 });
  });
  it("voyageurs : neuf au plus, un bébé par adulte, valeurs d'adresse aberrantes ramenées aux limites", () => {
    expect(clampPassengers({ adults: 1, children: 0, infants: 3 })).toMatchObject({ adults: 1, infants: 1 });
    expect(clampPassengers({ adults: 8, children: 5, infants: 2 })).toMatchObject({ adults: 8, children: 1, infants: 0 });
    expect([passengerParam("2", 0, 8), passengerParam("-4", 0, 8), passengerParam("99", 1, 9), passengerParam("abc", 1, 9)]).toEqual([2, 0, 9, 1]);
  });
});
