import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(resolve(__dirname, "..", path), "utf8");

describe("Série 34 : fiches procédure, parcours, Visa études, sources officielles, E-Visa au style carnet", () => {
  it("fiches procédure : notes de marge et feuillets de décision au lieu des aplats menthe, jaune et rose", () => {
    const blueprint = read("client/src/components/ProcedureBlueprint.tsx");
    expect(blueprint).toContain('className="margin-note" data-tone="watch"');
    expect(blueprint).toContain('className="margin-note" data-tone="help"');
    expect(blueprint).toContain('className="verdict-sheet" data-tone="approved"');
    expect(blueprint).toContain('className="verdict-sheet" data-tone="refused"');
    expect(blueprint).not.toMatch(/bg-(emerald|amber|rose)-50/);
    expect(blueprint).toContain('import "@/styles/carnetSerie34.css"');
  });

  it("héros des fiches : bouton orange-700 sans fusée, sceaux dorés au lieu des badges verts", () => {
    const page = read("client/src/pages/CountryDetailPage.tsx");
    const i18n = read("client/src/pages/CountryDetailPage.i18n.ts");
    expect(page).toContain("bg-orange-700 hover:bg-orange-800 text-white");
    expect(page).not.toContain("bg-amber-500 hover:bg-amber-600");
    expect(page).toContain("hero-seal");
    expect(page).toContain('className="doc-rubric"');
    expect(i18n).not.toContain("🚀");
    expect(read("client/src/pages/CountryComparisonPage.tsx")).not.toContain("🚀");
  });

  it("« Comment ça marche » : itinéraire à escales, plus de pastilles de couleurs", () => {
    const how = read("client/src/pages/HowItWorks.tsx");
    expect(how).toContain('className="itinerary itinerary--roomy"');
    expect(how).toContain("ink-tile");
    expect(how).not.toMatch(/color: "bg-/);
    expect(how).not.toContain("from-blue-300 to-blue-100");
  });

  it("Visa études : carte d'itinéraire au trait, plus de clip-art bleu vif", () => {
    const sketch = read("client/src/components/illustrations/StudyAbroadIllustration.tsx");
    expect(sketch).toContain("route-sketch");
    expect(sketch).toContain("YAO");
    expect(sketch).not.toMatch(/#2563eb|#60a5fa|#93c5fd|#eef2ff/i);
  });

  it("Sources officielles : en-tête encre et filet pointillé doré, note de terrain", () => {
    const sources = read("client/src/pages/OfficialSources.tsx");
    expect(sources).toContain("sources-masthead");
    expect(sources).not.toContain("#0e5b9f");
    expect(sources).toContain('className="field-note mt-10');
  });

  it("E-Visa : étiquettes de statut sans émoji, survol en filet doré", () => {
    const evisa = read("client/src/pages/Evisa.tsx");
    expect(evisa).toContain('className="visa-status visa-status--legend" data-status={s}');
    expect(evisa).toContain("evisa-card");
    expect(evisa).not.toMatch(/label: '(💻|🛬|📋|✅|⚠️)/u);
    expect(evisa).not.toContain("hover:shadow-lg transition-all duration-300");
  });

  it("CSS série 34 : rien ne boucle, mouvements coupés par prefers-reduced-motion", () => {
    const css = read("client/src/styles/carnetSerie34.css");
    expect(css).not.toMatch(/infinite/);
    expect(css).not.toMatch(/backdrop-filter/);
    expect(css.match(/@media \(prefers-reduced-motion: no-preference\)/g)?.length).toBeGreaterThanOrEqual(3);
  });
});
