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

describe("traductions composées : résumés de guides et phrases par pays", () => {
  it("résumé opérationnel d'un guide : type de visa, pays et accroche traduits par règle", () => {
    const fr = "Résumé opérationnel du guide « Visa de travail pour la France - Accès au marché du travail européen » pour France (travail) : 5 étape(s) pays/visa et 15 pièce(s) de référence. Chaque étape doit être confirmée sur le portail institutionnel avant dépôt. Visa de travail pour la France - Accès au marché du travail européen";
    expect(t(fr)).toBe("Operational summary of the guide “Work visa for France - Access to the European job market” for France (work): 5 country/visa step(s) and 15 reference document(s). Each step must be confirmed on the institutional portal before filing. Work visa for France - Access to the European job market");
    expect(t("Résumé opérationnel du guide « Visa d'études pour la Rép. Tchèque - Universités abordables » pour Rép. Tchèque (études) : 5 étape(s) pays/visa et plusieurs pièce(s) de référence. Chaque étape doit être confirmée sur le portail institutionnel avant dépôt. Visa d'études pour la Rép. Tchèque - Universités abordables")).toContain("Student visa for Czech Republic - Affordable universities");
  });

  it("jamais de traduction partielle : accroche ou pays inconnu laisse la phrase en français", () => {
    expect(t("Résumé opérationnel du guide « Visa de travail pour la France - Accroche inconnue » pour France (travail) : 5 étape(s) pays/visa et 15 pièce(s) de référence. Chaque étape doit être confirmée sur le portail institutionnel avant dépôt. Visa de travail pour la France - Accroche inconnue")).toBeNull();
  });

  it("phrases par pays : « Émirats Arabes Unis », « Arabie Saoudite » reconnus avec leur majuscule", () => {
    expect(t("Commencer sur www.3mtravelagency.com. L’évaluation gratuite s’envoie depuis un compte candidat gratuit : indiquez votre métier, votre projet et Arabie Saoudite comme destination, déposez votre CV à jour et utilisez une adresse email personnelle et un numéro joignable. [S1]")).toContain("Saudi Arabia as your destination");
    expect(t("Chaque pays propose un ensemble de programmes, sous des noms qui lui sont propres. Dites-nous lequel vous intéresse : nous vérifions s’il existe pour Tanzanie & Zanzibar et sur quelle source officielle il s’appuie, avant tout dépôt.")).toContain("Tanzania & Zanzibar");
  });
});

describe("traductions : lot 23 (phrases de guides par pays)", () => {
  it("les descriptions touristiques des guides sont traduites", () => {
    expect(t("Italie destination touristique majeure, patrimoine culturel exceptionnel, cuisine renommée, paysages magnifiques. Les exigences dépendent de la nationalité, du motif et de la durée du séjour : confirmez-les sur le portail officiel.")).toBe("Italy is a major tourist destination: exceptional cultural heritage, renowned cuisine, magnificent landscapes. Requirements depend on nationality, purpose and length of stay: confirm them on the official portal.");
  });
  it("la phrase « pièces selon le dispositif » est traduite pour tout pays reconnu", () => {
    expect(t("CV, qualifications, attestations et passeport. Les autres pièces (casier, contrat, assurance, preuves financières, traductions assermentées) dépendent du dispositif de Émirats Arabes Unis : liste officielle à confirmer. [S2]")).toContain("depend on the United Arab Emirates scheme");
  });
});

describe("traductions : lot 24 et liens « Consulter : »", () => {
  it("« Consulter : <source officielle> » garde le nom de la source", () => {
    expect(t("Consulter : Page officielle inventée du ministère - Étape 7")).toBe("See: Page officielle inventée du ministère - Étape 7");
  });
  it("phrases-modèles par pays et paragraphes de présentation", () => {
    expect(t("Formalités locales Déclaration de résidence, titre de séjour, santé : délais et lieux propres à Corée du Sud, à confirmer. [S2]")).toContain("specific to South Korea");
    expect(t("Depuis le Cameroun, le Gabon, le Congo, la RDC, le Tchad ou ailleurs : vous avancez par WhatsApp et dans votre espace personnel, sans déplacement obligatoire. Bureaux à Yaoundé et Ottawa.")).toContain("Offices in Yaoundé and Ottawa");
  });
});
