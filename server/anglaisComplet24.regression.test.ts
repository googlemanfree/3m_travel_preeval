import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { translateString } from "../client/src/i18n/domTranslator";
import { procedurePagePath } from "../shared/procedurePageRedirects";

/**
 * Série 24 : les dernières phrases françaises restées visibles en mode anglais (mesure du 17 décembre 2026 sur la production)
 * sont traduites ; aucune ne doit revenir en français. Les avis clients restent volontairement dans leur langue d'origine.
 */
const dictionary = new Map<string, string>(Object.entries(JSON.parse(readFileSync("client/src/i18n/frToEn.json", "utf8")) as Record<string, string>));
const read = (path: string) => readFileSync(path, "utf8");

const FIXED: Array<[string, RegExp]> = [
  ["Envoi sans compte — un compte candidat gratuit, facultatif, sert ensuite au suivi et au dépôt de CV.", /^No account needed to submit/],
  ["RCCM — Registre du Commerce et du Crédit Mobilier (OHADA), Cameroun", /Cameroon$/],
  ["Date de contrôle officiel à confirmer", /^Official check date/],
  ["à confirmer auprès du consulat compétent", /^to be confirmed with the competent consulate$/],
  ["Détail juridique :", /^Legal detail:$/],
  ["Honoraires d’agence indicatifs :", /^Indicative agency fees:$/],
  ["Ils ont voyagé avec 3M", /^They travelled with 3M$/],
  ["Répartition des notes", /^Rating breakdown$/],
  ["Ou l’ouvrir directement sur Facebook", /^Or open it directly on Facebook$/],
  ["Confirmez chaque étape sur le portail officiel", /^Confirm each step/],
  ["Supprimer mon compte et mes données", /^Delete my account and data$/],
  ["Retour à l’accueil", /^Back to home$/],
];

describe("anglais complet : phrases restantes", () => {
  it.each(FIXED)("traduit « %s »", (french, expected) => {
    expect(translateString(french, dictionary)).toMatch(expected);
  });

  it("traduit les questions e-Visa propres à un pays (Madagascar et autres)", () => {
    expect(translateString("Questions sur l’e-Visa Madagascar", dictionary)).toBe("Questions about the Madagascar e-Visa");
    expect(translateString("Quel est le délai pour obtenir l’e-Visa Madagascar ?", dictionary)).toBe("How long does it take to get the Madagascar e-Visa?");
    expect(translateString("Combien coûte l’e-Visa Madagascar ?", dictionary)).toBe("How much does the Madagascar e-Visa cost?");
    expect(translateString("Quels documents préparer pour Madagascar ?", dictionary)).toBe("Which documents should I prepare for Madagascar?");
    expect(translateString("Que faire si ma demande pour Madagascar est refusée ?", dictionary)).toBe("What should I do if my application for Madagascar is refused?");
    expect(translateString("Questions sur l’e-Visa Albanie", dictionary)).toBe("Questions about the Albania e-Visa");
  });

  it("traduit les questions de la page études en France sans traduction partielle", () => {
    expect(translateString("Comment 3M TRAVEL AGENCY accompagne-t-il un projet d'études vers France depuis Yaoundé ?", dictionary))
      .toBe("How does 3M TRAVEL AGENCY support a study project to France from Yaoundé?");
    expect(translateString("Le délai et la décision pour un visa études vers France sont-ils garantis ?", dictionary))
      .toMatch(/^Are the processing time and the decision for a study visa to France guaranteed\?$/);
  });

  it("reconstitue « Un accompagnement, 196 pays listés » et « Étape 1 sur 5 » nœud par nœud", () => {
    expect(translateString("Un accompagnement,", dictionary)).toBe("One support service,");
    expect(translateString("pays listés", dictionary)).toBe("countries listed");
    expect(translateString("Étape", dictionary)).toBe("Step");
    expect(translateString("sur", dictionary)).toBe("of");
  });

  it("ne laisse aucune traduction vide ou identique au français dans le lot 038", () => {
    const fr = JSON.parse(read("scripts/i18n/batches/038.fr.json")) as string[];
    const en = JSON.parse(read("scripts/i18n/batches/038.en.json")) as string[];
    expect(fr.length).toBe(en.length);
    fr.forEach((text, index) => {
      expect(en[index].trim().length).toBeGreaterThan(0);
      if (!/^(Côte|Madagascar)/.test(text)) expect(en[index]).not.toBe(text);
      expect(dictionary.get(text)).toBe(en[index]);
    });
  });

  it("la page /procedures pré-rendue pointe directement vers la fiche finale du Luxembourg (plus de redirection)", () => {
    expect(procedurePagePath("luxembourg-travail")).toBe("/procedures/luxembourg");
    expect(read("server/publicPrerender.ts")).toContain('href="${procedurePagePath(encodeURIComponent(procedure.id))}"');
    expect(read("server/publicPrerender.ts")).not.toContain('<a href="/procedures/${encodeURIComponent(procedure.id)}">${esc(procedure.name)}');
  });
});
