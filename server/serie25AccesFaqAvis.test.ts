import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");

describe("série 25 : accès à l'espace candidat, questions fréquentes et avis en carnet", () => {
  const css = read("client/src/styles/carnetSerie25.css");
  const app = read("client/src/App.tsx");
  const login = read("client/src/pages/Login.tsx");
  const register = read("client/src/pages/Register.tsx");
  const forgot = read("client/src/pages/ForgotPassword.tsx");
  const reset = read("client/src/pages/ResetPassword.tsx");
  const faq = read("client/src/components/PageEnrichment.tsx");
  const faqPage = read("client/src/pages/Faq.tsx");
  const avis = read("client/src/pages/Avis.tsx");

  it("charge la feuille de style de la série, sans image, police ni animation en boucle", () => {
    expect(app).toContain('import "./styles/carnetSerie25.css";');
    expect(css).not.toMatch(/url\(|@font-face|@import|infinite|@keyframes/);
    expect(css).not.toMatch(/#2563eb|#1e3a8a|indigo|violet/i);
  });

  it("connexion : carte d'embarquement, choix du profil en codes, pas de jauge de robustesse", () => {
    expect(login).toContain('className="boarding-pass max-w-md"');
    expect(login).toContain('className="boarding-pass__perforation"');
    for (const code of ["CAN", "AGC", "EMP"]) expect(login).toContain(`>${code}</span>`);
    expect(login).toContain('aria-current="page"');
    // Une page de connexion ne crée pas de mot de passe : la jauge « faible / fort » inquiétait pour rien.
    expect(login).not.toContain("usePasswordStrength");
    // « Mot de passe oublié ? » juste sous le champ, avant le bouton Se connecter.
    expect(login.indexOf('t("Mot de passe oublié ?", "Forgot password?")')).toBeLessThan(login.indexOf('type="submit"'));
    // Pas d'agrandissement à l'apparition (règle de mouvement de la PR 373).
    expect(login).not.toMatch(/initial=\{\{ opacity: 0, scale/);
    expect(login).not.toMatch(/#2563EB|#1E3A8A|indigo-|blue-/);
  });

  it("inscription : un seul h1 visible aussi sur téléphone, plus de halos flous", () => {
    expect(register).toContain('<h1 className="boarding-pass__title">Inscription</h1>');
    expect(register.match(/<h1\b/g)).toHaveLength(1);
    expect(register).not.toContain("blur-3xl");
    expect(register).not.toContain("from-[#1E3A8A] to-[#2563EB]");
  });

  it("mot de passe oublié et réinitialisation : même carte, bouton bleu nuit à plat", () => {
    for (const page of [forgot, reset]) {
      expect(page).toContain("boarding-pass");
      expect(page).not.toContain("linear-gradient(135deg, #1E3A8A, #2563EB)");
      expect(page).not.toContain('type: "spring"');
    }
  });

  it("questions fréquentes : numérotées façon carnet sur les 25 pages qui utilisent FaqSection", () => {
    expect(faq).toContain('className="carnet-faq mx-auto max-w-3xl"');
    expect(css).toContain("counter(carnet-faq, decimal-leading-zero)");
    expect(faqPage).toContain('className="carnet-tab"');
    expect(faqPage).not.toMatch(/blue-\d/);
  });

  it("avis : orange pour évaluer, papier mat, barres de notes dorées", () => {
    expect(avis).toContain("bg-orange-700");
    expect(avis).toContain('className="rating-rule"');
    expect(avis).not.toMatch(/blue-\d|from-\[#061a36\]/);
  });
});
