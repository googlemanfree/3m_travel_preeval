import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Effets série 35 : /parcours, fiche e-Visa par pays, guide des procédures, fiches officielles et ressources par pays
 * passent au style carnet (papier ivoire, bleu nuit, filet doré), sans dégradés cyan, fuchsia, sarcelle ou rose,
 * sans émoji décoratif, et avec des mouvements courts qui ne bouclent pas.
 */
const root = resolve(import.meta.dirname, "..");
const read = (path: string) => readFileSync(resolve(root, path), "utf8");

const PAGES = {
  parcours: "client/src/pages/PrimeJourney.tsx",
  evisa: "client/src/pages/EvisaDetailPage.tsx",
  guide: "client/src/pages/ProcedureResourceGuide.tsx",
  fiches: "client/src/pages/Fiches.tsx",
  ressources: "client/src/pages/ResourceCountryPage.tsx",
} as const;

const css = read("client/src/styles/carnetSerie35.css");

describe("effets série 35 : feuille de style", () => {
  it("les pages qui s'en servent importent la feuille série 35 elles-mêmes (pas App.tsx ni main.tsx)", () => {
    // /fiches n'utilise que des classes déjà présentes dans index.css (bg-3m-chart, premium-gold-rule).
    for (const path of [PAGES.parcours, PAGES.evisa, PAGES.guide, PAGES.ressources]) expect(read(path), path).toContain('import "@/styles/carnetSerie35.css";');
    expect(read("client/src/App.tsx")).not.toContain("carnetSerie35");
    expect(read("client/src/main.tsx")).not.toContain("carnetSerie35");
  });

  it("le trajet parcouru se trace une fois, sans boucle, et « réduire les animations » le coupe", () => {
    expect(css).toContain(".journey-escales > li[data-state=\"done\"]:not(:last-child)::after { transform: scaleY(1); }");
    expect(css).toMatch(/transition: transform 320ms/);
    expect(css).not.toMatch(/animation:\s*[^;]*infinite/);
    expect(css).not.toContain("@keyframes");
    expect(css).toContain("@media (prefers-reduced-motion: reduce)");
    expect(css).not.toContain("backdrop-filter");
  });
});

describe("effets série 35 : /parcours", () => {
  const page = read(PAGES.parcours);

  it("plus de dégradés de couleur par étape ni de halo cyan flouté", () => {
    expect(page).not.toMatch(/accent:/);
    expect(page).not.toMatch(/from-(blue|indigo|violet|cyan|emerald)-\d+ to-/);
    expect(page).not.toMatch(/(cyan|teal|fuchsia|violet)-\d{2,3}/);
    expect(page).not.toContain("blur-3xl");
    expect(page).not.toContain("backdrop-blur");
  });

  it("les étapes sont des escales numérotées reliées par un trajet, la carte d'entrée a un compteur pointillé", () => {
    expect(page).toContain('className="journey-escales mt-8" role="tablist"');
    expect(page).toContain('const state = index < activeStage ? "done" : isActive ? "current" : "todo";');
    expect(page).toContain('className="journey-escale__stop"');
    expect(page).toContain('className="route-meter mt-3" role="progressbar"');
    expect(page).toContain("entry-sheet");
  });

  it("le panneau change de côté selon le sens (stepSlide) et le titre principal ne part pas d'une opacité nulle", () => {
    expect(page).toContain('import { stepSlide } from "@/lib/motionTokens";');
    expect(page).toContain("directionRef.current = index >= activeStage ? 1 : -1;");
    expect(page).toContain('<AnimatePresence mode="wait" initial={false}');
    expect(page).not.toContain("<motion.h1");
  });

  it("encadrés en notes de terrain, suivi en itinéraire, évaluation en orange, exploration en bleu nuit", () => {
    expect(page.match(/field-note/g)?.length ?? 0).toBeGreaterThanOrEqual(5);
    expect(page).toContain('<ol className="itinerary" data-testid="parcours-suivi-exemple">');
    expect(page).toContain("Exemple de suivi");
    expect(page).toMatch(/bg-orange-700[^"]*"[^>]*>\s*\{INTERNATIONAL_BRAND\.cta\.evaluate\.fr\}/);
    expect(page).toContain("Démarrer maintenant");
    expect(page).not.toMatch(/bg-(blue|indigo|teal|emerald)-700/);
  });
});

describe("effets série 35 : fiche e-Visa par pays", () => {
  const page = read(PAGES.evisa);

  it("aucun émoji décoratif ni dégradé cyan, pas de verre flouté", () => {
    for (const emoji of ["✨", "📋", "💼", "🚀", "✓"]) expect(page, emoji).not.toContain(emoji);
    expect(page).not.toContain("to-cyan-800");
    expect(page).not.toContain("backdrop-blur");
    expect(page).not.toContain("Sparkles");
  });

  it("sceau doré, chiffres clés à filet doré, étapes en itinéraire, portail officiel en note de terrain", () => {
    expect(page).toContain('className="evisa-seal"');
    expect(page.match(/className="evisa-figure p-4"/g)).toHaveLength(4);
    expect(page).toContain('<ol className="itinerary" data-testid="evisa-detail-steps">');
    expect(page).toContain('className="field-note p-4 text-xs text-slate-800"');
    expect(page).toContain("Lancer la procédure e-Visa <ArrowRight");
  });

  it("le héros (titre principal) s'affiche sans fondu depuis l'invisible", () => {
    expect(page).not.toContain("initial={{ opacity: 0");
    expect(page).toContain('data-testid="evisa-detail-hero"');
  });
});

describe("effets série 35 : guide des procédures, fiches officielles, ressources par pays", () => {
  it("guide : feuilles « à la une » sur papier à filet doré, plus de dégradés rose ou bleu ciel", () => {
    const page = read(PAGES.guide);
    expect(page).not.toMatch(/from-(rose|sky)-50/);
    expect(page).not.toContain("#eef4ff");
    expect(page.match(/feature-sheet mb-8/g)).toHaveLength(2);
    expect(page.match(/className="feature-sheet__rubric"/g)).toHaveLength(2);
    expect(page).not.toContain("<Sparkles");
    expect(page).toContain("section-kicker on-dark");
  });

  it("fiches : papier ivoire, voile sans indigo, bandeau final bleu nuit à filet doré, sans étoile décorative", () => {
    const page = read(PAGES.fiches);
    expect(page).not.toContain("#312e81");
    expect(page).not.toContain("to-blue-50");
    expect(page).toContain('data-testid="fiches-cta-band"');
    expect(page).not.toContain('<section className="bg-blue-700');
    expect(page).not.toContain("<Star");
  });

  it("ressources par pays : papier ivoire, voile bleu nuit, CTA d'évaluation orange, pastille tampon", () => {
    const page = read(PAGES.ressources);
    expect(page).not.toContain("radial-gradient(ellipse_at_top");
    expect(page).not.toContain("#0e5b9f");
    expect(page).toContain("premium-page-shell");
    expect(page).toContain('<span className="stamp-badge h-10 w-10">');
    expect(page).toMatch(/bg-orange-700[^"]*"\s*data-testid="resource-country-eval-cta"/);
  });
});
