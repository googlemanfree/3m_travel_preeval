import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseAcquisition } from "../shared/acquisition";

describe("canal d'arrivée des candidats", () => {
  it("reconnaît Facebook, WhatsApp, une campagne et les liens publicitaires", () => {
    expect(parseAcquisition("?source=fb&campaign=rentree")).toEqual({ source: "facebook", campaign: "rentree" });
    expect(parseAcquisition("?utm_source=WhatsApp&utm_campaign=promo")).toEqual({ source: "whatsapp", campaign: "promo" });
    expect(parseAcquisition("?fbclid=abc")).toEqual({ source: "facebook", campaign: undefined });
    expect(parseAcquisition("?utm_source=newsletter")?.source).toBe("other");
  });
  it("ignore l'absence de canal et les liens internes", () => {
    expect(parseAcquisition("")).toBeNull();
    expect(parseAcquisition("?source=client-space")).toBeNull();
  });
  it("est transmis à l'inscription et enregistré sur le compte", () => {
    expect(readFileSync("client/src/pages/Register.tsx", "utf8")).toMatch(/acquisition: readAcquisition\(\)/);
    expect(readFileSync("server/routers/candidate.ts", "utf8")).toMatch(/acquisitionSource: input\.acquisition\?\.source \?\? "direct"/);
    expect(readFileSync("client/src/main.tsx", "utf8")).toMatch(/captureAcquisition\(\)/);
  });
});
