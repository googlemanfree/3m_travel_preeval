import { readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = resolve(import.meta.dirname, "..");
const read = (path: string) => readFileSync(resolve(root, path), "utf8");
const css = read("client/src/index.css");

/**
 * Langage « carnet de voyage » (décembre 2026) : titres publics en serif, repères de section numérotés, parcours en billets,
 * preuves en tampons de visa. Complète server/brandVisualRestraint.test.ts (rien ne bouge en boucle, pas de dégradé bleu-violet).
 */
describe("langage visuel carnet de voyage", () => {
  it("les titres publics utilisent Fraunces auto-hébergée et légère ; Sora reste pour l'administration", () => {
    expect(css).toContain('--font-display: "Fraunces"');
    expect(css).toMatch(/\.secondary-page-surface :is\(h1, h2\):not\(\.keep-sans\) \{[^}]*font-family: var\(--font-display\);[^}]*font-weight: 600;/);
    expect(css).toMatch(/\.secondary-page-surface :is\(h3, h4, h5, h6\) \{[^}]*"Manrope"/);
    const size = statSync(resolve(root, "client/public/polices/fraunces-latin.woff2")).size;
    expect(size).toBeLessThan(36 * 1024);
    // Préchargée à la place de Sora : une seule police de titre sur les pages publiques.
    const html = read("client/index.html");
    expect(html).toContain('href="/polices/fraunces-latin.woff2"');
    expect(html).not.toContain('href="/polices/sora-latin.woff2"');
    expect(read("client/src/components/Navbar.tsx")).not.toContain("family-name:Sora");
  });

  it("les repères de section remplacent les pastilles bleues à icône sur l'accueil", () => {
    expect(css).toContain(".section-kicker {");
    for (const file of [
      "client/src/components/HomePrimaryPathsSection.tsx",
      "client/src/components/ProofGallerySection.tsx",
      "client/src/components/ServicesOverviewSection.tsx",
      "client/src/components/DestinationsShowcaseSection.tsx",
    ]) {
      const source = read(file);
      expect(source, file).toContain("section-kicker");
      expect(source, file).not.toContain("rounded-full bg-blue-50 px-4 py-1.5");
      expect(source, file).not.toContain("Sparkles");
    }
  });

  it("les trois parcours sont des billets à code, sans dégradé de couleur", () => {
    const paths = read("client/src/components/HomePrimaryPathsSection.tsx");
    expect(paths).toContain("route-ticket");
    expect(paths).toContain("route-ticket__perforation");
    for (const code of ['"ÉTU"', '"TRV"', '"VIS"']) expect(paths).toContain(code);
    expect(paths).not.toMatch(/bg-gradient-to|from-\[#/);
  });

  it("les preuves portent un tampon pays + date d'obtention, sans zoom au survol", () => {
    const gallery = read("client/src/components/ProofGallerySection.tsx");
    expect(gallery).toContain("proof-stamp");
    expect(gallery).toContain("proof-perforation");
    expect(gallery).not.toContain("group-hover:scale-105");
    expect(read("client/src/components/HomeLiveStrips.tsx")).toContain("proof-stamp");
    // Tampon statique : légère inclinaison fixe, aucune animation.
    const stamp = css.slice(css.indexOf(".proof-stamp {"), css.indexOf("}", css.indexOf(".proof-stamp {")));
    expect(stamp).toContain("rotate(-1.5deg)");
    expect(stamp).not.toContain("animation");
  });

  it("le N° RCCM et le NIU se copient pour la recherche au registre", () => {
    const home = read("client/src/pages/Home.tsx");
    expect(home).toContain("function CopyIdentifierButton");
    expect(home).toContain('<CopyIdentifierButton value={COMPANY_PROFILE.legalIdentifiers.registration} label="N° RCCM" />');
    expect(home).toContain('<CopyIdentifierButton value={COMPANY_PROFILE.legalIdentifiers.taxpayerId} label="NIU" />');
  });

  it("la barre de progression de l'évaluation est un trajet pointillé rempli de bleu nuit (plus de dégradé bleu → or)", () => {
    const form = read("client/src/components/SimpleMultiProjectForm.tsx");
    expect(form).not.toContain("via-blue-700 to-[#D8A928]");
    expect(form).toContain('className="h-full rounded-full bg-[#0a2b5c]"');
  });
});
