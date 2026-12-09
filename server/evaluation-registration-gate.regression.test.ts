import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const read = (file: string) => readFileSync(resolve(process.cwd(), file), "utf8");

// Décision du 9 déc. 2026 : l’évaluation gratuite s’envoie sans compte ; le compte
// est proposé après l’envoi, prérempli, pour suivre le dossier.
describe("évaluation gratuite sans compte obligatoire", () => {
  it("affiche le formulaire à tout visiteur, sans barrière d’inscription", () => {
    const source = read("client/src/components/SimpleMultiProjectForm.tsx");
    expect(source).not.toContain('data-testid="evaluation-registration-gate"');
    expect(source).not.toContain("Créez votre compte avant de commencer");
    expect(source).toMatch(/export function SimpleMultiProjectForm\(\) \{\s*return <AuthenticatedSimpleMultiProjectForm \/>;/);
    expect(source).toContain("Aucun compte nécessaire pour envoyer.");
  });

  it("propose le compte après l’envoi, prérempli sans donnée personnelle dans l’URL", () => {
    const source = read("client/src/components/SimpleMultiProjectForm.tsx");
    expect(source).toContain('data-testid="evaluation-create-account-after-submit"');
    expect(source).toContain("sessionStorage.setItem(REGISTER_PREFILL_KEY");
    expect(source).not.toMatch(/\/register\?[^`]*email=/);
    expect(read("client/src/pages/Register.tsx")).toContain("readRegisterPrefill");
  });

  it("/evaluation reste l’évaluation complète du candidat connecté et renvoie le visiteur vers l’évaluation gratuite", () => {
    const app = read("client/src/App.tsx");
    expect(app).toContain('<Route path={"/evaluation"} component={EvaluationEntry} />');
    expect(app).toContain('<AuthGuard message="Vous devez créer un compte pour faire votre évaluation.">');
    expect(app).toContain("<Redirect to={`/${search}#evaluation-multi`} />");
  });
});
