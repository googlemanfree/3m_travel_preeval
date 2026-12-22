import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = resolve(import.meta.dirname, "..");
const read = (path: string) => readFileSync(resolve(root, path), "utf8");

describe("carnet de voyage : polices, papier, billets et mouvements courts", () => {
  const css = read("client/src/index.css");
  const hero = read("client/src/components/HeroSectionVIP.tsx");

  it("garde Fraunces sur le titre du hero et un filet doré sous le slogan", () => {
    expect(hero).toContain('font-[family-name:var(--font-display)]');
    expect(hero).toContain('data-testid="hero-title"');
    expect(css).toContain('[data-testid="hero-tagline"]::after');
    expect(css).toContain("hero-rule-draw");
    expect(css).toContain('html.motion-disabled [data-testid="hero-tagline"]::after');
  });

  it("pose un grain de papier léger, sans lueur radiale sur le fond de page", () => {
    expect(css).toContain("feTurbulence");
    const shell = css.slice(css.indexOf(".premium-page-shell {"), css.indexOf(".premium-page-shell {") + 200);
    expect(shell).not.toContain("radial-gradient");
    expect(css).toContain("html:not(.dark) .premium-page-shell");
    expect(css).toContain("html:not(.dark) .secondary-page-surface");
    expect(css).toContain("html:not(.dark) .bg-3m-paper");
  });

  it("fait entrer les billets une fois, puis les soulève au survol, sans boucle", () => {
    expect(css).toContain("@keyframes ticket-settle");
    expect(css).toContain("animation: ticket-settle 420ms");
    expect(css).toContain(".route-ticket:hover");
    expect(css).toContain("transform: translateY(-3px)");
    expect(css).not.toMatch(/ticket-settle[^;]*infinite/);
    expect(css).toContain("html.motion-disabled .route-ticket");
  });
});
