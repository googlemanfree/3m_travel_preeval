import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = resolve(import.meta.dirname, "..");
const read = (path: string) => readFileSync(resolve(root, path), "utf8");
const palette = read("client/src/styles/carnetPalette.css");

/**
 * Série 23 (décembre 2026) : les pages publiques et l'espace candidat quittent le bleu électrique, l'indigo et le violet
 * hérités des gabarits. La palette Tailwind est redéfinie une fois (bleu nuit, ivoire, sable), en mode clair, hors /admin.
 */
describe("série 23 : palette carnet sur les pages publiques", () => {
  it("la palette est chargée après index.css, une seule fois, depuis main.tsx", () => {
    const main = read("client/src/main.tsx");
    expect(main).toContain('import "./styles/carnetPalette.css";');
    expect(main.indexOf('import "./index.css";')).toBeLessThan(main.indexOf('import "./styles/carnetPalette.css";'));
  });

  it("ne touche ni le mode sombre ni l'administration", () => {
    expect(palette).toContain("html:not(.dark) :is(.secondary-page-surface, [data-testid=\"site-header\"][data-admin-area=\"false\"])");
    // .secondary-page-surface n'est posé que hors /admin.
    expect(read("client/src/App.tsx")).toContain('!location.startsWith("/admin") ? "secondary-page-surface" : "admin-page-surface"');
    expect(palette).not.toMatch(/(^|\n)\s*\.dark\b/);
    expect(palette).not.toContain("admin-area=\"true\"");
  });

  it("bleu vif, indigo et violet deviennent bleu nuit ; les fonds pâles deviennent ivoire", () => {
    for (const hue of ["blue", "indigo", "violet", "purple"]) {
      expect(palette, hue).toContain(`--color-${hue}-600: #0a2b5c;`);
      expect(palette, hue).toContain(`--color-${hue}-50: #f7f3ea;`);
    }
    expect(palette).toContain("--color-sky-50: #f7f3ea;");
    // Les couleurs de statut gardent leur sens.
    for (const status of ["green", "emerald", "amber", "red", "rose"]) {
      expect(palette, status).not.toContain(`--color-${status}-`);
    }
  });

  it("reste léger : ni image, ni police, ni mouvement, et sans verre dépoli sur les cartes publiques", () => {
    expect(palette).not.toMatch(/url\(|@font-face|@keyframes|animation\s*:/);
    const glassRule = palette.slice(palette.indexOf(".glass-card:not(.bg-3m-chart):not(.field-note)"));
    expect(glassRule).toContain("backdrop-filter: none;");
  });

  it("contact : fiches de carnet, plus de pastille violette, FAQ en rubriques numérotées", () => {
    const contact = read("client/src/pages/Contact.tsx");
    expect(contact).not.toMatch(/purple-|text-red-500/);
    expect(contact).toContain("carnet-channel");
    expect(contact).toContain('<dl className="carnet-qa">');
    expect(palette).toContain("counter(carnet-qa, decimal-leading-zero)");
  });

  it("à propos : l'encart sombre est lisible (bleu nuit de marque, pas un fond écrasé par .glass-card)", () => {
    const about = read("client/src/pages/About.tsx");
    expect(about).not.toContain('bg-blue-950 p-8 text-white');
    expect(about).toContain("bg-3m-chart");
    expect(about).toContain('className="carnet-steps');
  });

  it("offres d'emploi : chaque poste est un billet (code pays) et les étapes sont des escales", () => {
    const jobs = read("client/src/pages/JobOffersPublic.tsx");
    expect(jobs).toContain('<li className="route-ticket"');
    expect(jobs).toContain("offer.countryCode.toUpperCase()");
    expect(jobs).toContain('className="carnet-steps');
    expect(jobs).toContain('data-testid="job-offers-empty"');
  });

  it("page introuvable : tableau des départs statique, sans halo rouge qui pulse", () => {
    const notFound = read("client/src/pages/NotFound.tsx");
    expect(notFound).not.toContain("animate-pulse");
    expect(notFound).not.toContain("text-red-500");
    expect(notFound).toContain("carnet-lost__board");
    expect(notFound).toContain('aria-label="Liens utiles"');
  });
});
