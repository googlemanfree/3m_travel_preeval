import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LEGACY_PUBLIC_REDIRECTS } from "./legacyPublicRedirects";
import { composePublicPrerender, getIndexablePublicPaths } from "./publicPrerender";
import { renderSitemapXml } from "./seoRoutes";
import { getDestination20 } from "../client/src/data/destinations20";
import { MERGED_FORMATION_SLUGS, PROCEDURE_PAGE_REDIRECTS, procedurePagePath, resolveProcedurePath } from "../shared/procedurePageRedirects";

// Audit SEO 2026-12-09 : 14 destinations avaient deux pages pour la même recherche,
// chacune auto-canonique. Une seule adresse reste ; l’autre répond en 301.
const template = '<!doctype html><html lang="fr"><head><title>t</title></head><body><div id="root"><!--prerender-app--></div></body></html>';
const render = (path: string) => composePublicPrerender(template, path).html;
const canonicalOf = (html: string) => html.match(/<link rel="canonical" href="([^"]*)"/)?.[1] ?? "";
const ORIGIN = "https://www.3mtravelagency.com";

describe("regroupement des pages procédures en double", () => {
  it("chaque fiche formation fusionnée redirige vers sa fiche travail, Luxembourg vers la page dédiée", () => {
    for (const slug of MERGED_FORMATION_SLUGS) {
      expect(PROCEDURE_PAGE_REDIRECTS[`/procedures/${slug}` as keyof typeof PROCEDURE_PAGE_REDIRECTS]).toBe(`/procedures/${slug}-travail`);
    }
    expect(PROCEDURE_PAGE_REDIRECTS["/procedures/luxembourg-travail"]).toBe("/procedures/luxembourg");
    expect(Object.keys(PROCEDURE_PAGE_REDIRECTS)).toHaveLength(14);
  });

  it("le serveur répond 301 pour chaque ancienne adresse (table des alias)", () => {
    for (const [from, to] of Object.entries(PROCEDURE_PAGE_REDIRECTS)) {
      expect((LEGACY_PUBLIC_REDIRECTS as Record<string, string>)[from]).toBe(to);
    }
  });

  it("App.tsx redirige les mêmes adresses vers les mêmes cibles", () => {
    const app = readFileSync("client/src/App.tsx", "utf8");
    for (const [from, to] of Object.entries(PROCEDURE_PAGE_REDIRECTS)) {
      expect(app).toContain(`<Route path="${from}">{() => <Redirect to="${to}" />}</Route>`);
    }
  });

  it("le plan du site ne contient plus que l’adresse conservée", () => {
    const paths = getIndexablePublicPaths();
    const sitemap = renderSitemapXml();
    for (const [from, to] of Object.entries(PROCEDURE_PAGE_REDIRECTS)) {
      expect(paths).not.toContain(from);
      expect(paths).toContain(to);
      expect(sitemap).not.toContain(`<loc>${ORIGIN}${from}</loc>`);
    }
  });

  it("chaque adresse conservée se déclare canonique", () => {
    for (const to of Object.values(PROCEDURE_PAGE_REDIRECTS)) {
      expect(canonicalOf(render(to))).toBe(`${ORIGIN}${to}`);
    }
    // Ancien alias /destinations/<id> d’une fiche regroupée : canonical vers la page conservée.
    expect(canonicalOf(render("/destinations/luxembourg-travail"))).toBe(`${ORIGIN}/procedures/luxembourg`);
  });

  it("la fiche travail reprend le contenu propre de l’ancienne fiche formation et sa FAQ", () => {
    const france = getDestination20("france")!;
    const html = render("/procedures/france-travail");
    expect(html).toContain("Formation et travail qualifié — France");
    expect(html).toContain(france.dispositif.replace(/'/g, "&#39;").slice(0, 40));
    expect(html).toContain("Quel visa ou titre de séjour demander pour France ?");
    expect(html).toMatch(/"@type":"FAQPage"[^]*Quel visa ou titre de séjour demander pour France \?/);
    // Fiche travail sans ancienne fiche formation : pas de section ajoutée.
    expect(render("/procedures/allemagne-travail")).not.toContain("Formation et travail qualifié —");
  });

  it("les liens générés évitent les adresses redirigées", () => {
    expect(procedurePagePath("luxembourg-travail")).toBe("/procedures/luxembourg");
    expect(procedurePagePath("france-travail")).toBe("/procedures/france-travail");
    expect(resolveProcedurePath("/procedures/qatar")).toBe("/procedures/qatar-travail");
    expect(resolveProcedurePath("/procedures/belgique")).toBe("/procedures/belgique");
  });
});
