import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { COMPANY_PROFILE } from "../client/src/lib/companyContacts";
import { TARIFS_FEE_EXAMPLES } from "../client/src/data/pageEnrichment";
import { PUBLIC_PAGES } from "./publicPrerender";

const read = (path: string) => readFileSync(path, "utf8");

describe("cohérence horaires, marque et page Tarifs", () => {
  it("horaires officiels uniques : Yaoundé lun–sam 08 h–18 h, dimanche fermé ; jours ouvrés = lun–sam", () => {
    expect(COMPANY_PROFILE.offices.cameroon.openingHours).toEqual(["Lun–sam : 08 h 00 – 18 h 00", "Dimanche : fermé"]);
    expect(COMPANY_PROFILE.responseSla.workingDaysLabel).toBe("lun–sam");
    expect(COMPANY_PROFILE.responseSla.definition).toContain(`(${COMPANY_PROFILE.responseSla.workingDaysLabel}, hors jours fériés`);
  });

  it("schema.org et contactPoint suivent les mêmes horaires (lundi–samedi 08:00–18:00)", () => {
    const prerender = read("server/publicPrerender.ts");
    expect(prerender).toContain('dayOfWeek: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]');
    expect(prerender).toContain('opens: "08:00"');
    expect(prerender).toContain('closes: "18:00"');
    expect(prerender).toContain('hoursAvailable: "Mo-Sa 08:00-18:00"');
  });

  it("aucun horaire concurrent (lun–ven, 09:00-17:00) dans les pages et formulaires du client", () => {
    const form = read("client/src/components/SimpleMultiProjectForm.tsx");
    expect(form).not.toMatch(/lun[–-]ven/i);
    expect(form).toContain("COMPANY_PROFILE.responseSla.workingDaysLabel");
    const result = read("client/src/pages/EvaluationResult.tsx");
    expect(result).not.toMatch(/Lun-Ven|09:00-17:00|Douala/);
    expect(result).toContain("COMPANY_PROFILE.offices.cameroon");
    expect(result).toContain("COMPANY_PROFILE.offices.ottawa");
  });

  it("e-mail de confirmation du contact : « 24 heures ouvrées » (plus « ouvrables »), jours ouvrés lus dans la config", () => {
    const contact = read("server/routers/contact.ts");
    expect(contact).not.toContain("24 heures ouvrables");
    expect(contact).toContain("24 heures ouvrees");
    expect(contact).toContain("COMPANY_PROFILE.responseSla.workingDaysLabel");
    expect(read("client/src/components/PremiumEvaluationForm.tsx")).toContain("sous 24 heures ouvrées.");
  });

  it("marque : toutes les balises title / description publiques disent 3M TRAVEL AGENCY, jamais « 3M Travel & Services »", () => {
    for (const [path, meta] of Object.entries(PUBLIC_PAGES)) {
      expect(`${meta.title} ${meta.description}`, path).not.toMatch(/Travel\s*(&|&amp;|and)\s*Services/i);
    }
    expect(PUBLIC_PAGES["/contact"].title).toContain("3M TRAVEL AGENCY");
    expect(PUBLIC_PAGES["/contact"].title).not.toMatch(/Travel & Services/i);
    expect(read("client/src/pages/Contact.tsx")).not.toMatch(/Travel & Services/i);
    expect(read("client/index.html")).not.toMatch(/Travel & Services/i);
  });

  it("Tarifs : Canada études et Canada travail séparés, montants inchangés, mention « honoraires indicatifs … devis écrit »", () => {
    const byLabel = new Map(TARIFS_FEE_EXAMPLES.map((example) => [example.label, example]));
    expect(byLabel.has("Canada études ou travail")).toBe(false);
    expect(byLabel.get("Canada études")?.range).toBe("350 000 – 800 000 FCFA");
    expect(byLabel.get("Canada travail")?.range).toBe("350 000 – 800 000 FCFA");
    expect(byLabel.get("Canada études")?.note).toBe("Selon profil et programme.");
    expect(byLabel.get("Canada travail")?.note).toBe("Selon profil et programme.");
    expect(byLabel.get("e-Visa / court séjour simple")?.range).toBe("65 000 – 150 000 FCFA");
    expect(byLabel.get("Visa Schengen / études Europe")?.range).toBe("200 000 – 450 000 FCFA");
    for (const label of ["e-Visa / court séjour simple", "Visa Schengen / études Europe"]) {
      expect(byLabel.get(label)?.note).toBe("Honoraires indicatifs selon le profil, devis écrit avant engagement.");
    }
    const page = read("client/src/pages/Tarifs.tsx");
    expect(page).toContain("tarifs-fee-note");
    expect(page).toContain("Honoraires indicatifs selon le profil, devis écrit avant engagement.");
    const prerender = read("server/publicPrerender.ts");
    expect(prerender).toContain("Canada études : 350 000 – 800 000 FCFA · Canada travail : 350 000 – 800 000 FCFA (selon profil et programme)");
    expect(prerender).toContain("Honoraires indicatifs selon le profil, devis écrit avant engagement");
  });

  it("numéros et identité légale inchangés", () => {
    expect(COMPANY_PROFILE.offices.cameroon.whatsappDisplay.replace(/\s/g, "")).toBe("+237698104832");
    expect(COMPANY_PROFILE.offices.cameroon.phoneDisplay.replace(/\s/g, "")).toBe("+237620996045");
    expect(COMPANY_PROFILE.offices.ottawa.whatsappDisplay.replace(/\s/g, "")).toBe("+16728972999");
  });
});
