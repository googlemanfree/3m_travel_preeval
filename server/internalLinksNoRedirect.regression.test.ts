import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LEGACY_PUBLIC_REDIRECTS } from "./legacyPublicRedirects";
import { composePublicPrerender, getIndexablePublicPaths } from "./publicPrerender";
import { renderSitemapXml } from "./seoRoutes";

// Search Console, 2026-12-17 : « Page avec redirection ». Une adresse qui répond 301
// ne doit être ni dans le plan du site, ni la cible d’un lien interne, d’un canonical
// ou d’un hreflang : Google la découvre, la suit, puis la classe « non indexée ».
// Les redirections voulues (http → https, sans www → www, anciens alias) restent normales.
const ORIGIN = "https://www.3mtravelagency.com";
const template = '<!doctype html><html lang="fr"><head><title>t</title></head><body><div id="root"><!--prerender-app--></div></body></html>';
const REDIRECTED = new Set<string>([
  ...Object.keys(LEGACY_PUBLIC_REDIRECTS),
  "/submit-review",
  "/evaluation-primaire",
  "/evaluation-rapide-enhanced",
]);

const internalPath = (href: string) => {
  const value = href.replace(/&amp;/g, "&");
  const local = value.startsWith(ORIGIN) ? value.slice(ORIGIN.length) || "/" : value;
  if (!local.startsWith("/") || local.startsWith("//")) return undefined;
  return local.split(/[?#]/)[0] || "/";
};

describe("aucun lien interne vers une adresse redirigée", () => {
  const paths = getIndexablePublicPaths();

  it("le plan du site ne liste que des adresses finales, sans barre oblique finale", () => {
    const locs = Array.from(renderSitemapXml().matchAll(/<loc>([^<]+)<\/loc>/g), (match) => match[1]);
    expect(locs.length).toBeGreaterThan(100);
    for (const loc of locs) {
      expect(loc.startsWith(`${ORIGIN}/`)).toBe(true);
      const path = loc.slice(ORIGIN.length);
      expect(REDIRECTED.has(path), loc).toBe(false);
      if (path !== "/") expect(path.endsWith("/"), loc).toBe(false);
    }
  });

  it("chaque page indexable se déclare canonique sur sa propre adresse", () => {
    for (const path of paths) {
      const { html, status } = composePublicPrerender(template, path);
      expect(status, path).toBe(200);
      expect(html.match(/<link rel="canonical" href="([^"]*)"/)?.[1], path).toBe(`${ORIGIN}${path}`);
    }
  });

  it("les liens, canonicals et hreflang du pré-rendu évitent les adresses redirigées", () => {
    const offenders: string[] = [];
    for (const path of paths) {
      const { html } = composePublicPrerender(template, path);
      for (const match of html.matchAll(/href="([^"]+)"/g)) {
        const target = internalPath(match[1]);
        if (!target) continue;
        if (REDIRECTED.has(target) || (target !== "/" && target.endsWith("/"))) offenders.push(`${path} → ${match[1]}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("les composants publics lient la fiche procédure finale, pas l’alias /destinations/<id>", () => {
    for (const file of [
      "client/src/components/DestinationComparisonDialog.tsx",
      "client/src/components/SavedDestinationComparisonsPanel.tsx",
      "client/src/pages/Fiches.tsx",
    ]) {
      const source = readFileSync(file, "utf8");
      expect(source, file).not.toMatch(/`\/destinations\/\$\{/);
      expect(source, file).toContain("procedurePagePath(");
    }
  });
});
