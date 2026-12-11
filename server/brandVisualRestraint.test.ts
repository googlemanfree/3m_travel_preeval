import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = resolve(import.meta.dirname, "..");
const read = (path: string) => readFileSync(resolve(root, path), "utf8");
const css = read("client/src/index.css");

/**
 * Identité visuelle 3M (décembre 2026) : le site ne doit pas ressembler à un gabarit « généré ».
 * Fonds : papier ivoire et bleu nuit plein avec graticule et trajet pointillé ; mouvements courts, jamais en boucle décorative.
 */
describe("identité visuelle sobre", () => {
  it("les effets génériques retirés ne reviennent pas", () => {
    for (const token of ["fx-aurora", "fx-float", "hero-exit", "Halo doré qui suit le curseur", "journey-glow"]) {
      expect(css, token).not.toContain(token);
    }
    expect(existsSync(resolve(root, "client/src/lib/pointerEffects.ts"))).toBe(false);
    expect(read("client/src/App.tsx")).not.toContain("PremiumPointerEffects");
    for (const file of ["client/src/components/HeroSectionVIP.tsx", "client/src/pages/Home.tsx"]) {
      const source = read(file);
      expect(source, file).not.toContain("data-magnetic");
      expect(source, file).not.toContain("fx-aurora");
    }
    const hero = read("client/src/components/HeroSectionVIP.tsx");
    // Plus de parallaxe au défilement (écouteur de scroll + transform sur la photo).
    expect(hero).not.toContain('addEventListener("scroll"');
    expect(hero).not.toContain("will-change-transform");
  });

  it("les bandeaux sombres utilisent le fond de marque plein, pas un dégradé bleu vif", () => {
    expect(css).toMatch(/\.bg-3m-chart \{[^}]*background-color: #071a36;[^}]*var\(--brand-chart-lines\)/);
    expect(css).toMatch(/--brand-chart-lines: url\("data:image\/svg\+xml,/);
    const home = read("client/src/pages/Home.tsx");
    expect(home).toMatch(/id="home-talent-corridor"[\s\S]{0,200}bg-3m-chart/);
    expect(home).toMatch(/bg-3m-chart[^"]*" data-testid="home-final-cta"/);
    expect(home).not.toContain("to-[#1463ff]");
    expect(home).not.toContain("#165dff 100%");
  });

  it("les fonds clairs sont un papier ivoire uni (plus de lueurs radiales)", () => {
    expect(css).toContain("--brand-paper:  #faf8f3;");
    const shell = css.slice(css.indexOf(".premium-page-shell {"), css.indexOf(".premium-page-shell {") + 200);
    expect(shell).not.toContain("radial-gradient");
    expect(read("client/src/components/PremiumAtmosphere.tsx")).not.toContain("radial-gradient");
  });

  it("le seul mouvement de l'indice de défilement est limité à deux relances", () => {
    expect(css).toMatch(/\.scroll-cue-nudge \{\s*animation: scroll-cue-nudge [^;]* 2 both;/);
    expect(css).toContain("html.motion-disabled .scroll-cue-nudge");
  });

  it("la confirmation d'envoi est un tampon posé une fois, sans confettis", () => {
    const success = read("client/src/components/SuccessAnimation.tsx");
    expect(success).not.toMatch(/confetti|Sparkles|animate-ping|animate-bounce|infinite/i);
    expect(success).toContain("prefers-reduced-motion: no-preference");
  });
});
