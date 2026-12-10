import { describe, expect, it } from "vitest";
import {
  getPublicDestinationDetail,
  getPublicDestinationPath,
  PUBLIC_CATALOGUE_STATS,
  PUBLIC_DESTINATION_DETAILS,
  PUBLIC_DESTINATION_PAGE_COUNT,
} from "../client/src/lib/publicDestinationCatalog";
import { formatCatalogueComposition, formatCatalogueFichesLabel } from "../shared/procedureCatalogStats";
import { INSTITUTIONAL_PROCEDURE_SOURCES } from "../client/src/data/institutionalProcedureSources";
import { composePublicPrerender } from "./publicPrerender";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { procedurePagePath } from "../shared/procedurePageRedirects";

const shell = "<!doctype html><html><head><title>Base</title></head><body><!--prerender-app--></body></html>";

describe("couverture publique des 107 fiches de procédure", () => {
  it("conserve les 91 procédures documentées et les 16 fiches e-Visa dans un catalogue canonique unique", () => {
    expect(PUBLIC_DESTINATION_PAGE_COUNT).toBe(107);
    expect(PUBLIC_DESTINATION_DETAILS).toHaveLength(107);
    expect(new Set(PUBLIC_DESTINATION_DETAILS.map((detail) => detail.procedure.id)).size).toBe(107);
    expect(PUBLIC_CATALOGUE_STATS).toMatchObject({
      documentedProcedureCount: 91,
      evisaFicheCount: 16,
      ficheCount: 107,
      destinationCount: 58,
      documentedDestinationCount: 42,
    });
    expect(formatCatalogueFichesLabel(107, 58)).toBe("107 fiches sur 58 destinations");
    expect(formatCatalogueComposition(91, 16, 107)).toContain("91 procédures documentées");
  });

  it("associe une référence institutionnelle assainie et traçable à chacune des 107 procédures", () => {
    expect(INSTITUTIONAL_PROCEDURE_SOURCES).toHaveLength(PUBLIC_DESTINATION_PAGE_COUNT);
    expect(new Set(INSTITUTIONAL_PROCEDURE_SOURCES.map((source) => source.procedureId)).size).toBe(PUBLIC_DESTINATION_PAGE_COUNT);
    for (const source of INSTITUTIONAL_PROCEDURE_SOURCES) {
      expect(source.officialUrl).toMatch(/^https:\/\//);
      expect(source.consultedOn).toMatch(/^2026-\d{2}-\d{2}$/);
      expect(source.caveat).toMatch(/Confirmez toujours/i);
    }
  });

  it("fournit à chaque destination un contenu de préparation exploitable et une route canonique", () => {
    for (const detail of PUBLIC_DESTINATION_DETAILS) {
      const { procedure } = detail;
      expect(procedure.description.trim().length).toBeGreaterThan(20);
      expect(procedure.detailedDescription.trim().length).toBeGreaterThan(20);
      expect(procedure.steps.length).toBeGreaterThan(0);
      expect(procedure.requiredDocuments.some((category) => category.documents.length > 0)).toBe(true);
      expect(getPublicDestinationPath(procedure.id)).toBe(procedurePagePath(procedure.id));
    }
  });

  it("n’associe aux fiches que des guides correspondant au type de projet", () => {
    const canadaTravail = getPublicDestinationDetail("canada-travail");
    expect(canadaTravail?.sources.some((source) => source.category === "travail")).toBe(true);
    expect(canadaTravail?.sources.some((source) => source.category === "etudes")).toBe(false);
  });

  it("pré-rend les 107 routes avec un canonical .com, une description et un avertissement de vérification", () => {
    for (const detail of PUBLIC_DESTINATION_DETAILS) {
      const path = `/procedures/${detail.procedure.id}`;
      // Fiche regroupée (shared/procedurePageRedirects.ts) : l’adresse redirige en 301, le canonical vise la page conservée.
      const canonicalPath = procedurePagePath(detail.procedure.id);
      const rendered = composePublicPrerender(shell, path);
      expect(rendered.status).toBe(200);
      expect(rendered.noindex).toBe(false);
      expect(rendered.html).toContain(`<link rel="canonical" href="https://www.3mtravelagency.com${canonicalPath}" />`);
      expect(rendered.html).toContain(`<meta property="og:url" content="https://www.3mtravelagency.com${canonicalPath}" />`);
      expect(rendered.html).toContain("Étapes de préparation");
      expect(rendered.html).toContain("Documents à préparer");
      expect(rendered.html).toContain("Repères institutionnels");
      expect(rendered.html).toContain("Dernière vérification de la source");
      expect(rendered.html).toContain("Informations vérifiables avant toute démarche");
    }
  });

  it("précharge la fiche pays publique avant le premier rendu plutôt que d’afficher un écran de chargement", () => {
    const app = readFileSync(resolve(import.meta.dirname, "../client/src/App.tsx"), "utf8");
    expect(app).toContain('const CountryDetailPage = lazyRoutePage(() => import("./pages/CountryDetailPage"));');
    for (const pattern of ["/destinations/:countryId", "/procedures/:countryId", "/en/destinations/:countryId", "/en/procedures/:countryId"]) {
      expect(app).toContain(`["${pattern}", CountryDetailPage]`);
    }
    expect(app).not.toContain('const CountryDetailPage = lazyWithTimeout');
  });

  it("n’affiche plus de délais, coûts, salaires ou budgets statiques non sourcés dans les cartes publiques", () => {
    const labels = readFileSync(resolve(import.meta.dirname, "../client/src/pages/CountryDetailPage.i18n.ts"), "utf8");
    const page = readFileSync(resolve(import.meta.dirname, "../client/src/pages/CountryDetailPage.tsx"), "utf8");
    expect(labels).toContain("processingStepsValue: \"À confirmer auprès de l'autorité\"");
    expect(labels).toContain("officialFeesValue: \"Variables selon la procédure\"");
    expect(labels).toContain("processingStepsValue: \"To confirm with the authority\"");
    expect(labels).toContain("officialFeesValue: \"Varies by procedure\"");
    expect(page).not.toContain("{country.processingTime}");
    expect(page).not.toContain("{country.cost}");
    expect(page).not.toContain("{country.minSalary || 'Variable'}");
    expect(page).not.toContain("{country.totalCost || 'Sur devis'}");
  });
});
