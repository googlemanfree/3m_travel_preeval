import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { translateString } from "../client/src/i18n/domTranslator";

/**
 * Série 29 : la fiche /procedures/luxembourg (marché prioritaire) restait à 62 % en français en mode anglais (mesure du 17 décembre 2026).
 * Le lot 039 la traduit nœud par nœud ; ce test échoue si une phrase clé ou une règle de date disparaît.
 */
const dictionary = new Map<string, string>(Object.entries(JSON.parse(readFileSync("client/src/i18n/frToEn.json", "utf8")) as Record<string, string>));

describe("fiche Luxembourg en anglais", () => {
  it("traduit les alertes de fraude ADEM, qui protègent les candidats", () => {
    expect(translateString("Alerte Officielle : Arnaques Confirmées", dictionary)).toBe("Official Alert: Confirmed Scams");
    expect(translateString("L'ADEM ne demande JAMAIS de paiement pour transmettre une offre ou obtenir un visa de travail.", dictionary))
      .toBe("ADEM NEVER asks for payment to forward an offer or to obtain a work visa.");
    expect(translateString("Absence de certificat ADEM valide (valable 3 mois seulement)", dictionary)).toBe("No valid ADEM certificate (valid for 3 months only)");
  });

  it("traduit les libellés en gras des étapes détaillées et la mise en page des tableaux", () => {
    expect(translateString("Concrètement :", dictionary)).toBe("In practice:");
    expect(translateString("Vigilance :", dictionary)).toBe("Watch out:");
    expect(translateString("Confirmation attendue :", dictionary)).toBe("Expected confirmation:");
    expect(translateString("Protocole n° 01", dictionary)).toBe("Protocol no. 01");
  });

  it("met les montants et les dates à l'anglaise", () => {
    expect(translateString("2 300 000 FCFA", dictionary)).toBe("2,300,000 FCFA");
    expect(translateString("19,50–22 €/heure ; intérim.", dictionary)).toBe("€19.50–22/hour; temporary agency work.");
    expect(translateString("7 octobre 2026", dictionary)).toBe("October 7, 2026");
    expect(translateString("14 mars 2027", dictionary)).toBe("March 14, 2027");
  });

  it("garde les mêmes montants en francs CFA dans la version anglaise que dans la version française", () => {
    expect(translateString("Le montant de 100 000 FCFA est global ; aucune répartition interne chiffrée n’est inventée.", dictionary)).toBeNull();
    const en = translateString("Préciser traductions, pièces supplémentaires, durée, soumissions et clôture. Le montant de 100 000 FCFA est global ; aucune répartition interne chiffrée n’est inventée.", dictionary);
    expect(en).toContain("100,000 FCFA");
  });

  it("le lot 039 est aligné et sans traduction vide", () => {
    const fr = JSON.parse(readFileSync("scripts/i18n/batches/039.fr.json", "utf8")) as string[];
    const en = JSON.parse(readFileSync("scripts/i18n/batches/039.en.json", "utf8")) as string[];
    expect(fr.length).toBe(en.length);
    expect(fr.length).toBeGreaterThan(400);
    fr.forEach((text, index) => {
      expect(en[index].trim().length).toBeGreaterThan(0);
      expect(dictionary.get(text)).toBe(en[index]);
    });
  });
});
