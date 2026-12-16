import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = resolve(import.meta.dirname, "..");
const read = (path: string) => readFileSync(resolve(root, path), "utf8");
const css = read("client/src/styles/carnetSerie24.css");

/**
 * Série 24 : page Tarifs en « carnet » (étiquettes de prix, bordereau d'exemple, escales de paiement, formules en billets)
 * et palette bleu nuit pour l'espace administrateur. Tout reste statique.
 */
describe("série 24 — Tarifs en carnet et palette de l'administration", () => {
  it("la feuille de style est chargée partout et ne contient aucune animation", () => {
    expect(read("client/src/App.tsx")).toContain('import "./styles/carnetSerie24.css";');
    expect(css).not.toMatch(/animation\s*:|@keyframes|infinite|transition\s*:/);
    for (const token of [".price-tag {", ".carnet-bordereau {", ".carnet-bordereau__specimen {", ".carnet-paper {", ".dark .price-tag"]) {
      expect(css, token).toContain(token);
    }
  });

  it("Tarifs : étiquettes de prix, bordereau « spécimen », escales et billets de formule", () => {
    const page = read("client/src/pages/Tarifs.tsx");
    expect(page).toContain('className="price-tag"');
    expect(page).toContain('data-testid="tarifs-fee-range"');
    expect(page).toContain('className="carnet-bordereau mb-12"');
    expect(page).toContain("Bordereau d’exemple · non contractuel");
    expect(page).toContain('className="itinerary mt-4');
    expect(page).toContain('className="route-ticket" data-testid="tarifs-option-ticket"');
    // Fini les cartes dégradé bleu ciel et le bouton bleu vif : l'action d'évaluation est orange (règle des CTA).
    expect(page).not.toContain("bg-gradient-to-b from-blue-50/80 to-white");
    expect(page).not.toContain("rounded-xl bg-blue-700 px-4 py-3");
    expect(page).toContain("bg-orange-700");
    // La fourchette lue par les lecteurs d'écran reste entière, même quand l'affichage sépare la devise.
    expect(page).toMatch(/<span className="sr-only">\{example\.range\}<\/span>/);
  });

  it("administration : palette bleu nuit en mode clair, couleurs de statut intactes, cartes mates", () => {
    expect(read("client/src/App.tsx")).toContain('"secondary-page-surface" : "admin-page-surface"');
    const admin = css.slice(css.indexOf("2. Administration"));
    expect(admin).toContain("html:not(.dark) .admin-page-surface {");
    expect(admin).toContain("--color-blue-700: #0a2b5c;");
    expect(admin).toContain("--color-indigo-600: #0a2b5c;");
    expect(admin).not.toMatch(/--color-(emerald|amber|red|rose|orange|green)-/);
    expect(admin).toContain("backdrop-filter: none;");
  });

  it("en-tête et centre de pilotage admin en bleu nuit plein (plus de dégradé bleu roi), déconnexion discrète", () => {
    const dashboard = read("client/src/pages/AdminDashboard.tsx");
    expect(dashboard).toContain('className="glass-admin-header bg-3m-chart');
    expect(dashboard).not.toContain("via-[#0b2f6f]/96 to-[#123c86]/96");
    expect(dashboard).not.toContain("bg-rose-600 hover:bg-rose-700 active:scale-[0.97] text-white");
    const center = read("client/src/components/AdminOperationsControlCenter.tsx");
    expect(center).toContain('className="bg-3m-chart rounded-2xl');
    expect(center).not.toContain("to-[#123c86]");
    expect(css).toContain(".admin-page-surface .bg-3m-chart {\n  background-image: none;");
  });
});
