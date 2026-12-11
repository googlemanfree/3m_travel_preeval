import { describe, expect, it } from "vitest";
import { SHARED_BILINGUAL_TEMPLATES } from "./bilingualCommunicationTemplates";

describe("modèles de communication partagés bilingues", () => {
  it("propose les modèles français et anglais nécessaires aux messages et bilans", () => {
    const fr = SHARED_BILINGUAL_TEMPLATES.filter((template) => template.language === "fr");
    const en = SHARED_BILINGUAL_TEMPLATES.filter((template) => template.language === "en");
    expect(fr.length).toBe(en.length);
    for (const scope of ["candidate_message", "evaluation_message", "employer_message", "university_message"] as const) {
      expect(fr.filter((template) => template.scope === scope).length, scope).toBeGreaterThan(0);
      expect(fr.filter((template) => template.scope === scope).length, scope).toBe(en.filter((template) => template.scope === scope).length);
    }
  });

  it("les réponses aux employeurs ne citent jamais le nom complet ni les coordonnées du candidat", () => {
    const employer = SHARED_BILINGUAL_TEMPLATES.filter((template) => template.scope === "employer_message");
    expect(employer.length).toBeGreaterThanOrEqual(8);
    for (const template of employer) {
      expect(template.contentHtml, template.name).not.toMatch(/\{\{\s*nom_complet\s*\}\}/);
      expect(template.contentHtml, template.name).not.toMatch(/t[ée]l[ée]phone|phone|e-?mail|whatsapp|@/i);
    }
  });

  it("aucun modèle partenaire ne promet un résultat", () => {
    for (const template of SHARED_BILINGUAL_TEMPLATES.filter((item) => item.scope === "employer_message" || item.scope === "university_message")) {
      expect(template.contentHtml, template.name).not.toMatch(/garanti|guarantee/i);
      expect(template.contentHtml, template.name).not.toMatch(/\{\{\s*(pieces_manquantes|nb_pieces)\s*\}\}/);
    }
  });
});
