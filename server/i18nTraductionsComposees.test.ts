import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { normalizeKey, translateString } from "../client/src/i18n/domTranslator";
import { gridLinesFor } from "../shared/countryDocumentGrids";
import { COUNTRY_GRIDS } from "../shared/countryDocumentGrids";
import { AGENCY_EVALUATION_RULES_FOR_TESTS } from "./i18nTestSupport";
import { getEnrichedCandidateJourney } from "../shared/candidateJourneyCatalog";

const dictionary = new Map(Object.entries(JSON.parse(readFileSync(new URL("../client/src/i18n/frToEn.json", import.meta.url), "utf8")) as Record<string, string>));
const t = (text: string) => translateString(text, dictionary);

describe("traductions composées (anglais)", () => {
  it("une valeur entre « » qui est un libellé du dictionnaire est traduite, pays et procédure compris", () => {
    expect(t("Pièce du parcours « Déclaration du lien familial » (Pologne · Regroupement familial).")).toBe("Document for the “Declaration of the family link” step (Poland · Family reunification).");
    expect(t("Pièce du parcours « Traitement du profil de sélection » (Belgique · Résidence permanente).")).toBe("Document for the “Review of the selection profile” step (Belgium · Permanent residence).");
  });

  it("une explication suivie d'une mention de source se traduit phrase par phrase ; le nom de la source reste tel quel", () => {
    expect(t("Preuve du paiement des frais SEVIS. Source officielle : GOV.UK — Student visa (à confirmer avant dépôt).")).toBe("Proof of payment of the SEVIS fee. Official source: GOV.UK — Student visa (to be confirmed before filing).");
  });

  it("dates numériques, noms de pays et libellés de visa se traduisent par gabarit", () => {
    expect(t("Vérifié le 14/10/2026")).toBe("Verified on October 14, 2026");
    expect(t("Dernière vérification : 14 octobre 2026. Les exigences peuvent changer.")).toBe("Last checked: October 14, 2026. Requirements may change.");
    expect(t("Besoin d'aide sur Slovénie?")).toBe("Need help with Slovenia?");
    expect(t("Pourquoi choisir Grèce?")).toBe("Why choose Greece?");
    expect(t("Visa Rép. Tchèque — Travail")).toBe("Czech Republic visa — Work");
    expect(t("Visa Pologne — Études")).toBe("Poland visa — Studies");
  });

  it("jamais de traduction partielle : une phrase inconnue laisse toute la chaîne en français", () => {
    expect(t("Preuve du paiement des frais SEVIS. Phrase que le dictionnaire ne connaît pas du tout.")).toBeNull();
  });

  it("les étapes de base de chaque procédure (travail, études, visite, famille, résidence, e-Visa) sont entièrement traduites", () => {
    const missing: string[] = [];
    for (const procedure of ["Travail", "Visa d'études", "Visiteur", "Regroupement familial", "Résidence permanente", "e-Visa"]) {
      for (const step of getEnrichedCandidateJourney("Canada", procedure, procedure).steps.slice(0, 13)) {
        for (const text of [step.label, step.description, ...step.requiredInputs]) if (t(text) === null && !dictionary.has(normalizeKey(text))) missing.push(`${procedure} : ${text}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it("les évaluations de l'agence et les pièces des grilles par pays sont entièrement traduites", () => {
    const missing: string[] = [];
    for (const def of AGENCY_EVALUATION_RULES_FOR_TESTS()) for (const text of [def.label, def.body, def.condition, def.resultLabel, ...def.inputs]) if (!dictionary.has(normalizeKey(text))) missing.push(`évaluation : ${text}`);
    for (const grid of COUNTRY_GRIDS) for (const lines of [grid.base ?? [], ...Object.values(grid.byKind)]) for (const line of lines) {
      if (!dictionary.has(normalizeKey(line.documentType))) missing.push(`pièce : ${line.documentType}`);
      if (!dictionary.has(normalizeKey(line.comment))) missing.push(`description : ${line.comment.slice(0, 60)}`);
    }
    for (const line of [...gridLinesFor("Pologne", "Visiteur"), ...gridLinesFor("Pologne", "Visa d'études"), ...gridLinesFor("Pologne", "Travail")]) {
      if (!dictionary.has(normalizeKey(line.documentType)) ) missing.push(`pièce Schengen : ${line.documentType}`);
      if (t(line.comment) === null) missing.push(`description Schengen (avec source) : ${line.comment.slice(0, 60)}`);
    }
    expect(missing).toEqual([]);
  });
});
