import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");

describe("zones tactiles des liens autonomes et formulaire de devis vol", () => {
  it("la classe standalone-link donne 44 px sur téléphone sans toucher les liens dans une phrase", () => {
    const css = read("client/src/index.css");
    const rule = css.slice(css.indexOf(".standalone-link {") - 40, css.indexOf(".standalone-link {") + 120);
    expect(rule).toContain("@media (max-width: 767px)");
    expect(rule).toContain("min-height: 2.75rem");
  });

  it("les liens autonomes mesurés en production portent la classe", () => {
    const expectations: Array<[string, string]> = [
      ["client/src/pages/Home.tsx", 'className="standalone-link font-semibold underline-offset-4 hover:underline">Sources officielles'],
      ["client/src/pages/Home.tsx", 'className="standalone-link font-semibold underline-offset-4 hover:underline">Contact agence'],
      ["client/src/pages/Home.tsx", 'className="standalone-link font-bold text-sky-100 underline underline-offset-2 hover:text-white"'],
      ["client/src/components/Footer.tsx", 'className="standalone-link font-semibold text-slate-100'],
      ["client/src/components/Footer.tsx", 'className="standalone-link text-sm font-semibold text-blue-100'],
      ["client/src/components/FlightDiscoverySections.tsx", 'className="standalone-link font-bold text-blue-800 underline'],
      ["client/src/pages/Contact.tsx", 'className="standalone-link font-semibold text-blue-800'],
      ["client/src/components/FloatingToolsDock.tsx", 'className="touch-target mt-1.5 text-xs'],
    ];
    for (const [file, needle] of expectations) expect(read(file), `${file} : ${needle}`).toContain(needle);
  });

  it("le formulaire de devis vol déclare name et tel pour le préremplissage du téléphone", () => {
    const source = read("client/src/components/FlightQuoteRequest.tsx");
    expect(source).toContain('name="quoteName" autoComplete="name"');
    expect(source).toContain('name="quotePhone" type="tel" autoComplete="tel"');
    expect(source).toContain("autoComplete={autoComplete}");
  });

  it("le contrôle après publication mesure les zones tactiles réelles dans le navigateur", () => {
    const script = read("scripts/post-publish-check.mjs");
    expect(script).toContain("Zones tactiles mesurées");
    expect(script).toContain("box.height >= 23");
    expect(script).toContain("inSentence");
  });
});
