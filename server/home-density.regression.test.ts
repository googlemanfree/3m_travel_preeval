import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const home = readFileSync(resolve(root, "client/src/pages/Home.tsx"), "utf8");
const canada = readFileSync(resolve(root, "client/src/pages/Canada.tsx"), "utf8");

describe("accueil allégé et accès CRS", () => {
  it("conserve le hero, l’évaluation principale et les accès rapides", () => {
    expect(home).toContain("<HeroSectionVIP");
    expect(home).toContain('href="/canada#simulateur-crs-canada"');
    expect(home).toContain('aria-label="Retour en haut de la page"');
    expect(home).toContain("window.scrollTo({ top: 0, behavior: scrollBehavior() })");
    expect(home).toContain("card-lift");
    // Apparitions communes au site (lib/motionTokens.ts) : petit glissement de 10 px, une seule fois.
    expect(home).toContain("const sectionReveal = revealOnView;");
    const tokens = readFileSync(resolve(root, "client/src/lib/motionTokens.ts"), "utf8");
    expect(tokens).toContain("initial: { opacity: 0, y: 10 }");
    expect(tokens).toContain("whileInView: { opacity: 1, y: 0 }");
    expect(home).toContain('id="evaluation-multi"');
    expect(home).toContain("Choisissez votre prochaine étape");
    expect(home).toContain('href="/procedures"');
    expect(home).toContain('href="/guide-procedures"');
  });

  it("pointe explicitement vers le simulateur CRS de la page Canada depuis le hub d’accueil", () => {
    expect(home).toContain('href="/canada#simulateur-crs-canada"');
    expect(home).toContain("Ouvrir le simulateur CRS Canada");
    expect(canada).toContain('id="simulateur-crs-canada"');
    const hero = readFileSync(resolve(root, "client/src/components/HeroSectionVIP.tsx"), "utf8");
    expect(hero).not.toContain("Simulateur CRS Canada");
    expect(hero).toContain('const heroButtonSize = "w-full max-w-[22rem] min-h-14 sm:w-[300px]";');
    expect(hero).toContain('data-testid="hero-cta-group"');
    expect(hero).toContain("items-center justify-center gap-3 sm:flex-row");
  });


  it("retire les widgets lourds détaillés de l’accueil au profit du hub compact", () => {
    expect(home).not.toContain("<EmbassyNewsWidget />");
    expect(home).not.toContain("<CurrencyConverterWidget />");
    expect(home).not.toContain("<TravelSearchHero />");
    expect(home).not.toContain("<FacebookFeedSection />");
  });

  it("ne conserve qu’un seul formulaire d’évaluation public sur l’accueil", () => {
    expect(home).toContain('id="evaluation-multi"');
    expect(home).toContain("<SimpleMultiProjectForm />");
    expect(home).not.toContain('id="evaluation"');
    expect(home).not.toContain("Pré-Évaluation Gratuite");
    expect(home).not.toContain("<VisasCarousel />");
    expect(home).toContain('href="#evaluation-multi"');
  });

  it("allège le bas de page : CTA final unique, sans simulateur express embarqué", () => {
    expect(home).toContain('data-testid="home-final-cta"');
    expect(home).toContain("WhatsApp conseiller");
    expect(home).not.toContain("<SimulatorExpress");
    expect(home).not.toContain("Ouvrir le simulateur express");
    expect(home).not.toContain("Envoyer une question à l’agence");
    expect(home).toContain("Honoraires d’agence — en toute clarté");
  });
});

