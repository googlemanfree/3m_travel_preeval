import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const flights = readFileSync("client/src/pages/Flights.tsx", "utf8");

describe("Cartes de vols : badge « En direct de Google Flights » masqué", () => {
  it("n'affiche plus le badge bleu sur les cartes de résultats", () => {
    expect(flights).not.toMatch(/>\s*En direct de Google Flights\s*</);
  });
  it("garde le bandeau « Résultat en cache » uniquement quand le résultat vient du cache", () => {
    expect(flights).toMatch(/\{servedFromCache && \(\s*<div[^>]*>\s*<span[^>]*>.*Résultat en cache/s);
  });
});
