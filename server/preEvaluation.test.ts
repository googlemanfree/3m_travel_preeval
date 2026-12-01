import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { QUICK_PROJECTS, QUICK_SITUATIONS, isQuickProject, isQuickSituation, quickOrientation } from "../shared/quickOrientation";
import { PUBLIC_PAGES } from "./publicPrerender";

const read = (path: string) => readFileSync(path, "utf8");

describe("pré-évaluation en 3 questions, sans compte", () => {
  it("chaque combinaison donne des pistes, des pièces à préparer et l'avertissement, sans jamais promettre ni décider", () => {
    for (const project of QUICK_PROJECTS) for (const situation of QUICK_SITUATIONS) {
      const result = quickOrientation({ destination: "Canada", project, situation });
      expect(result.leads.length).toBeGreaterThanOrEqual(3);
      expect(result.toPrepare.length).toBeGreaterThanOrEqual(3);
      expect(result.caveat).toMatch(/à confirmer avec un conseiller/i);
      expect(result.caveat).toMatch(/Aucune promesse/);
      const text = [...result.leads, ...result.toPrepare, result.caveat, result.title].join(" ");
      expect(text).not.toMatch(/\b(éligible|admissible|refusé|garanti|assuré|vous obtiendrez|sera accordé)\b/i);
    }
  });
  it("le lien de création de compte garde la destination, correctement encodée", () => {
    expect(quickOrientation({ destination: "Côte d'Ivoire", project: "etudes", situation: "student" }).accountPath).toBe("/register?destination=C%C3%B4te%20d'Ivoire");
    expect(quickOrientation({ destination: "", project: "visite", situation: "other" }).title).toContain("destination à préciser");
  });
  it("valide les réponses reçues", () => {
    expect(isQuickProject("etudes")).toBe(true);
    expect(isQuickProject("immigration")).toBe(false);
    expect(isQuickSituation("employee")).toBe(true);
    expect(isQuickSituation(undefined)).toBe(false);
  });
  it("la page est publique et enregistrée, sans appel serveur ; l'inscription reprend la destination demandée", () => {
    expect(read("client/src/App.tsx")).toContain('<Route path={"/pre-evaluation"} component={PreEvaluation} />');
    expect(PUBLIC_PAGES["/pre-evaluation"]?.title).toContain("Pré-évaluation");
    expect(read("client/src/pages/Sitemap.tsx")).toContain('href: "/pre-evaluation"');
    const page = read("client/src/pages/PreEvaluation.tsx");
    expect(page).not.toMatch(/trpc|fetch\(|localStorage|sessionStorage/); // rien n'est envoyé ni conservé
    expect(read("client/src/pages/Register.tsx")).toContain('get("destination")');
  });
});
