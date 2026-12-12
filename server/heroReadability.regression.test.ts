import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = resolve(import.meta.dirname, "..");
const read = (path: string) => readFileSync(resolve(root, path), "utf8").replace(/\r\n/g, "\n");
const hero = read("client/src/components/HeroSectionVIP.tsx");
const brand = read("client/src/data/internationalBrand.ts");

describe("hero : lisibilité et hiérarchie", () => {
  it("affiche la composition maquette : marque, slogan Afrique, catégories, deux CTA", () => {
    expect(hero).toContain("3M TRAVEL AGENCY");
    expect(hero).toContain("INTERNATIONAL_BRAND");
    expect(hero).toContain('data-testid="hero-logo"');
    expect(hero).toContain("logoUrl");
    expect(hero).toContain("h-[6.5rem] w-[6.5rem] overflow-hidden rounded-full");
    expect(hero).toContain("scale-[1.08] object-contain");
    expect(hero).toContain("lg:h-[9.5rem] lg:w-[9.5rem]");
    expect(hero).toContain("text-5xl font-semibold uppercase tracking-[0.03em] text-white");
    expect(hero).toContain("font-[family-name:var(--font-display)] text-3xl font-medium tracking-tight text-amber-200");
    expect(hero).toContain("text-xl font-bold tracking-tight text-white");
    expect(hero).toContain("slogan");
    expect(hero).toContain("headline");
    expect(hero).toContain("categories");
    expect(hero).toContain("heroBody");
    expect(hero).toContain("heroTrust");
    expect(hero).toContain('data-testid="hero-cta-group"');
    expect(hero).toContain('data-testid="hero-title"');
    expect(hero).toContain('data-testid="hero-tagline"');
    expect(hero).toContain('data-testid="hero-support"');
    expect(hero).toContain('data-testid="hero-corridor"');
    expect(brand).toContain("L’Afrique vers le monde.");
    expect(brand).toContain("Votre projet international commence ici.");
    expect(hero).not.toContain("HERO_OFFERS");
    expect(hero).not.toContain("Évaluation Gratuite en 24h");
    expect(hero).not.toContain("Simulateur CRS Canada");
    expect(hero).not.toContain("Se connecter");
    expect(hero).not.toContain("Inscription");
  });

  it("le bouton principal d'évaluation gratuite reste le premier appel à l'action, en orange contrasté", () => {
    const cta = hero.indexOf('href="/#evaluation-multi"');
    expect(cta).toBeGreaterThan(hero.indexOf('data-testid="hero-tagline"'));
    expect(cta).toBeLessThan(hero.indexOf("cta.advisor"));
    // Orange plein et foncé : texte blanc lisible (contraste ≥ 4,5:1), sans dégradé.
    expect(hero.slice(cta, cta + 900)).toContain("bg-orange-700");
    expect(hero.slice(cta, cta + 900)).not.toContain("bg-gradient-to-r");
    expect(hero).toContain("cta.evaluate");
    expect(hero).not.toContain("ÉVALUER MON PROJET — GRATUIT");
    expect(hero).not.toContain("PARLER À UN CONSEILLER");
  });

  it("est bilingue FR/EN via useLanguage et INTERNATIONAL_BRAND", () => {
    expect(hero).toContain("useLanguage");
    expect(hero).toContain("INTERNATIONAL_BRAND.slogan.fr");
    expect(hero).toContain("INTERNATIONAL_BRAND.slogan.en");
    expect(hero).toContain("INTERNATIONAL_BRAND.cta.evaluate");
    expect(hero).toContain("INTERNATIONAL_BRAND.cta.advisor");
  });

  it("anime l’apparition en fondu, renforce le survol des CTA et propose un indicateur de défilement", () => {
    expect(hero).toContain("const fadeIn");
    expect(hero).not.toContain("scale: prefersReducedMotion");
    expect(hero).toContain("duration: 0.3,");
    expect(hero).toContain("delay: 0.04 + i * 0.05");
    expect(hero).toContain("prefersReducedMotion");
    expect(hero).toContain('data-testid="hero-title"');
    // Boutons sobres : léger relèvement au survol, ni zoom, ni reflet qui balaie, ni logo qui pivote.
    expect(hero).toContain("hover:-translate-y-px");
    expect(hero).not.toContain("hover:scale-[1.03]");
    expect(hero).not.toContain("group-hover/cta:translate-x-full");
    expect(hero).not.toContain("group-hover:rotate-1");
    expect(hero).toContain("duration-150 ease-out");
    expect(hero).toContain('data-testid="hero-scroll-cue"');
    expect(hero).toContain('href="#home-talent-corridor"');
    // Indice de défilement : deux relances puis immobile (classe CSS, jamais de rebond en boucle).
    expect(hero).toContain("scroll-cue-nudge");
    expect(hero).not.toContain("animate-bounce");
    expect(hero).not.toContain("repeat: Infinity");
  });

  it("laisse la photo occuper le hero et garde le texte lisible sans carte blanche", () => {
    expect(hero).not.toContain("bg-[#f5f5f5]");
    expect(hero).toContain("text-white drop-shadow-");
    expect(hero).toContain('data-testid="hero-background-image"');
    expect(hero).toContain("3m-hero-real-woman-man_f9790b0e.webp");
    expect(hero).toContain("3m-hero-duo-portrait-mobile_f0342cfc.webp");
    expect(hero).toContain("opacity-100");
    expect(hero).toContain("from-[#07162c]/28");
    expect(hero).not.toContain("from-[#07162c]/75");
    expect(hero).not.toContain("from-[#07162c]/48 via-[#0a1d3a]/38 to-[#07162c]/72");
  });
});
