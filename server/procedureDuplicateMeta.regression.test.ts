import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { composePublicPrerender, FORMATION_PAGE_SLUGS } from "./publicPrerender";

const template = "<!doctype html><html lang=\"fr\"><head><title>Ancien titre</title><meta name=\"description\" content=\"ancienne description\" /><link rel=\"canonical\" href=\"https://www.3mtravelagency.com/\" /></head><body><div id=\"root\"><!--prerender-app--></div></body></html>";
const titleOf = (html: string) => html.match(/<title>([^<]*)<\/title>/)?.[1] ?? "";
const descriptionOf = (html: string) => html.match(/<meta name="description" content="([^"]*)"/)?.[1] ?? "";
const canonicalOf = (html: string) => html.match(/<link rel="canonical" href="([^"]*)"/)?.[1] ?? "";

describe("fiches procédure sans doublon SEO", () => {
  it("chaque fiche formation pré-rendue a un titre et une description distincts de la fiche travail", () => {
    for (const [short, full] of [["france", "france-travail"], ["italie", "italie-travail"], ["royaume-uni", "royaume-uni-travail"], ["qatar", "qatar-travail"], ["luxembourg", "luxembourg-travail"]]) {
      const a = composePublicPrerender(template, `/procedures/${short}`).html;
      const b = composePublicPrerender(template, `/procedures/${full}`).html;
      expect(titleOf(a)).not.toBe(titleOf(b));
      expect(descriptionOf(a)).not.toBe(descriptionOf(b));
      expect(canonicalOf(a)).toBe(`https://www.3mtravelagency.com/procedures/${short}`);
    }
  });

  it("les fiches formation reprennent le titre affiché par DestinationFormationPage", () => {
    const html = composePublicPrerender(template, "/procedures/france").html;
    expect(titleOf(html)).toBe("France : formation et travail | 3M TRAVEL AGENCY");
  });

  it("la liste des fiches formation reste alignée sur les routes de client/src/App.tsx", () => {
    const app = readFileSync("client/src/App.tsx", "utf8");
    const routed = Array.from(app.matchAll(/<DestinationFormationPage slug="([^"]+)"/g), (m) => m[1]).sort();
    expect([...FORMATION_PAGE_SLUGS].sort()).toEqual(routed);
  });

  it("l’ancienne adresse /destinations/<id> pointe sa canonical vers /procedures/<id>", () => {
    const html = composePublicPrerender(template, "/destinations/france-travail").html;
    expect(canonicalOf(html)).toBe("https://www.3mtravelagency.com/procedures/france-travail");
  });
});

describe("FAQ des fiches formation", () => {
  it("publie une FAQ structurée issue des données de la fiche, sans promesse", async () => {
    const { getFormationFaqItems } = await import("../client/src/data/formationFaq");
    const { getDestination20 } = await import("../client/src/data/destinations20");
    const france = getDestination20("france")!;
    const items = getFormationFaqItems(france, [{ label: "France-Visas", url: "https://france-visas.gouv.fr" }]);
    expect(items[1].answer).toBe(france.visa);
    expect(items.at(-1)?.answer).toMatch(/^Non\./);
    const html = composePublicPrerender(template, "/procedures/france").html;
    expect(html).toContain('"@type":"FAQPage"');
    expect(html).toContain("Quel visa ou titre de séjour demander pour France ?");
  });
});
