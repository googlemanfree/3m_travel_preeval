import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { translateString } from "../client/src/i18n/domTranslator";
import { WORLD_COUNTRY_ROWS } from "../shared/worldCountries";
import { collectDynamicFormStrings, displayedChip } from "../shared/dynamicForm/displayedStrings";
import { resolveDynamicForm } from "../shared/dynamicForm";

const dictionary = new Map(Object.entries(JSON.parse(readFileSync(resolve(process.cwd(), "client/src/i18n/frToEn.json"), "utf8")) as Record<string, string>));
const english = (text: string): string | null => (dictionary.has(text) ? dictionary.get(text)! : translateString(text, dictionary));
const strings = collectDynamicFormStrings();

describe("formulaire d'évaluation dynamique en anglais", () => {
  it("parcourt tous les pays, visas, programmes et domaines (questions par pays comprises)", () => {
    expect(strings.length).toBeGreaterThan(1300);
    for (const [, name] of WORLD_COUNTRY_ROWS) expect(strings, name).toContain(name);
  });

  it("chaque texte affichable du formulaire a sa traduction anglaise (rien ne reste en français en mode anglais)", () => {
    const missing = strings.filter((text) => english(text) === null);
    expect(missing, `npx tsx scripts/i18n/dynamic-form-missing.mts liste les chaînes à ajouter dans un lot`).toEqual([]);
  });

  it("traduit les questions propres à un pays, comme elles s'affichent", () => {
    const form = resolveDynamicForm({ country: "Canada", projectType: "etudes", programId: "etudes-cursus" });
    const country = form.sections.find((section) => section.id === "country");
    expect(country?.fields.map((field) => field.key)).toContain("letterOfAcceptance");
    expect(english(country!.title)).toBe("Specific questions — Canada");
    expect(english(displayedChip(country!.chip ?? ""))).toBe("Canada");
    expect(english("Lettre d’acceptation")).toBe("Letter of acceptance");
    expect(english("Langues — anglais et français en priorité")).toBe("Languages — English and French first");
    expect(english("Niveau en allemand (langue du pays)")).toBe("Level in German (language of the country)");
    expect(english("Passez-vous par une agence de recrutement ?")).toBe("Are you going through a recruitment agency?");
    expect(english("Calculateur de score CRS (Entrée express)")).toBe("CRS score calculator (Express Entry)");
  });
});
