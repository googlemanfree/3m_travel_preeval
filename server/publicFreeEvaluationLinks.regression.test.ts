import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const projectRoot = resolve(import.meta.dirname, "..");
const app = readFileSync(resolve(projectRoot, "client/src/App.tsx"), "utf8");
const hero = readFileSync(resolve(projectRoot, "client/src/components/HeroSectionVIP.tsx"), "utf8");
const navbar = readFileSync(resolve(projectRoot, "client/src/components/Navbar.tsx"), "utf8");
const home = readFileSync(resolve(projectRoot, "client/src/pages/Home.tsx"), "utf8");
const blog = readFileSync(resolve(projectRoot, "client/src/pages/Blog.tsx"), "utf8");
const form = readFileSync(resolve(projectRoot, "client/src/components/SimpleMultiProjectForm.tsx"), "utf8");
const publicCta = readFileSync(resolve(projectRoot, "client/src/components/PublicEvaluationCTA.tsx"), "utf8");

describe("accès public au formulaire d’évaluation gratuite", () => {
  it("garde le formulaire gratuit ancré sur la page d’accueil", () => {
    expect(home).toContain('id="evaluation-multi"');
    expect(home).toContain("SimpleMultiProjectForm");
    expect(home).toContain('hash !== "#evaluation-multi" && hash !== "#evaluation"');
    expect(home).toContain("scrollIntoView({ behavior: \"auto\", block: \"start\" })");
    expect(home).toContain("window.setTimeout(scrollToEvaluation, 420)");
    expect(home).toContain('id="evaluation-multi"');
    expect(home).not.toContain('id="evaluation"');
    expect(home).toContain('href="#evaluation-multi"');
  });

  it("oriente le hero, le menu et les anciens liens vers le formulaire sans compte", () => {
    expect(hero).toContain('href="/#evaluation-multi"');
    expect(hero).toContain('data-testid="hero-eval-cta"');
    expect(publicCta).toContain('return `/?project=${encodeURIComponent(project)}#evaluation-multi`');
    expect(navbar.replace(/\s+/g, " ")).toContain('{ href: "/?project=travail#evaluation-multi", label: { fr: "Évaluation rapide", en: "Quick assessment" }');
    expect(app).toContain('<Redirect to="/#evaluation-multi" />');
    expect(app).toContain('<Route path={"/evaluation-primaire"}>{() => <Redirect to="/#evaluation-multi" />}</Route>');
    expect(app).not.toContain('<Route path={"/evaluation-primaire"} component={NotFound} />');
    expect(app).not.toContain('<Route path={"/evaluation-rapide-enhanced"}>{() => <Redirect to="/evaluation" />}</Route>');
    expect(blog).toContain('href="/?project=travail#evaluation-multi"');
    expect(blog).not.toContain('href="/evaluation"');
  });

  it("confirme le succès et bloque les coordonnées de contact mal formées avant l’envoi", () => {
    expect(form).toContain("Évaluation soumise avec succès. Vérifiez votre e-mail.");
    expect(form).toContain("isEmailValid");
    expect(form).toContain("isWhatsappValid");
    expect(form).toContain("aria-invalid={emailError}");
    expect(form).toContain("aria-invalid={whatsappError}");
  });

  it("permet le démarrage sans compte puis propose le suivi via compte après envoi", () => {
    expect(form).toContain('data-testid="evaluation-guest-start"');
    expect(form).toContain("Aucun compte nécessaire pour envoyer.");
    expect(form).not.toContain("evaluation-account-gate");
    expect(form).toContain("Suivre ma demande dans Mon espace");
    expect(form).toContain('setLocation("/mon-espace?section=overview")');
    expect(form).toContain('data-testid="evaluation-create-account-after-submit"');
    expect(form).toContain("Créer un compte pour suivre mon dossier");
    expect(form).toContain("submittedDossierCode");
  });
});
