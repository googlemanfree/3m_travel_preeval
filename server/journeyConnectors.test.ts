import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = resolve(import.meta.dirname, "..");
const read = (path: string) => readFileSync(resolve(root, path), "utf8");
const css = read("client/src/index.css");
const block = css.slice(css.indexOf("Traits de liaison entre les étapes du parcours"));

describe("traits de liaison du parcours", () => {
  it("n'existent que sur la grille à 5 colonnes, sont décoratifs (pseudo-élément) et n'effacent jamais le texte", () => {
    expect(block).toMatch(/@media \(min-width: 1024px\) \{\s*\.journey-connectors > li \{ position: relative; \}/);
    expect(block).toContain("::after");
    expect(block).toContain("pointer-events: none");
    expect(block).not.toMatch(/opacity\s*:/);
  });

  it("le trajet pointillé se trace une seule fois (jamais en boucle), sous prefers-reduced-motion: no-preference, coupé par le réglage du site, absent à l'impression", () => {
    expect(block).toMatch(/@media \(min-width: 1024px\) and \(prefers-reduced-motion: no-preference\) \{[\s\S]*animation: journey-draw/);
    expect(block).not.toContain("infinite");
    expect(block).toContain("repeating-linear-gradient");
    expect(block).toContain("html.motion-disabled .journey-connectors");
    expect(block).toContain("@media print");
  });

  it("l'accueil applique la classe sur la liste des étapes et le bouton d'aide passe devant le filet", () => {
    const partners = read("client/src/pages/PartnersHub.tsx");
    expect(partners.match(/journey-connectors/g)?.length).toBe(1);
    expect(partners).toMatch(/relative z-\[2\] inline-flex min-h-11 min-w-11[^"]*bg-white/);
  });

  it("les bandeaux défilants sont montés sur Procédures (actualités + preuves) et Destinations (procédures + preuves)", () => {
    expect(read("client/src/pages/ProceduresAdvanced.tsx")).toContain('<HomeLiveStrips bands={["news", "proofs"]} proofsHref="/#preuves-dossiers" />');
    expect(read("client/src/pages/DestinationsHub.tsx")).toContain('<HomeLiveStrips bands={["procedures", "proofs"]} proofsHref="/#preuves-dossiers" />');
  });
});
