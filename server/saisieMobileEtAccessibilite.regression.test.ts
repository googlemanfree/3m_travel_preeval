import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(join(__dirname, "..", p), "utf8");

describe("saisie mobile et accessibilité (audit axe du 3 décembre 2026)", () => {
  it("le formulaire de contact déclare autocomplete pour le nom, l'e-mail et le téléphone", () => {
    const contact = read("client/src/pages/Contact.tsx");
    expect(contact).toMatch(/name="name"\s+autoComplete="name"/);
    expect(contact).toMatch(/name="email"\s+autoComplete="email"/);
    expect(contact).toMatch(/name="phone"\s+autoComplete="tel"/);
  });

  it("les notes en étoiles ont le rôle img (un nom accessible n'est permis que sur un rôle)", () => {
    const reviews = read("client/src/components/ApprovedReviewsSection.tsx");
    const withLabel = reviews.match(/<(div|span)[^>]*aria-label=\{`\$\{[^`]*\/ 5`\}/g) ?? [];
    expect(withLabel.length).toBeGreaterThanOrEqual(3);
    for (const tag of withLabel) expect(tag, tag).toContain('role="img"');
  });

  it("les textes d'aide de l'inscription et le bouton d'études ont un contraste suffisant (≥ 4,5)", () => {
    const register = read("client/src/pages/Register.tsx");
    expect(register).not.toMatch(/<span className="[^"]*text-gray-400[^"]*">\((optionnel|8 car\. min\.)\)/);
    expect(register).not.toMatch(/text-xs text-gray-400 font-medium">OU/);
    const etudes = read("client/src/pages/VisaEtudes.tsx");
    expect(etudes).not.toContain("border-green-500 text-green-600");
  });
});
