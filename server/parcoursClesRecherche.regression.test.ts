import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = resolve(import.meta.dirname, "..");
const read = (path: string) => readFileSync(resolve(root, path), "utf8").replace(/\r\n/g, "\n");

/**
 * Test de bout en bout des parcours clés (2026-12-12) :
 * - useLocation() de wouter ne renvoie que le chemin. Lire « location.split("?")[1] » donnait toujours une recherche vide :
 *   les 40 liens « /mon-espace?section=… » des e-mails et de la cloche ouvraient la vue d’ensemble, « ?project=etudes » ne
 *   présélectionnait pas le projet, « ?token= » de /confirm-email était perdu.
 * - Le clic sur « Continuer » à l’étape Documents envoyait l’évaluation sans afficher le récapitulatif (le même bouton
 *   devenait « submit » pendant le clic).
 */
describe("parcours clés : paramètres d’URL et envoi de l’évaluation", () => {
  const pages = [
    "client/src/pages/EvaluationSpace.tsx",
    "client/src/components/SimpleMultiProjectForm.tsx",
    "client/src/pages/Register.tsx",
    "client/src/pages/ConfirmEmail.tsx",
    "client/src/pages/VerifyEmail.tsx",
    "client/src/pages/CompleteProfile.tsx",
  ];

  it.each(pages)("%s lit la recherche avec useSearch(), pas avec le chemin de useLocation()", (path) => {
    const source = read(path);
    expect(source).toContain("useSearch()");
    expect(source).not.toMatch(/new URLSearchParams\(location\.split\("\?"\)\[1\]/);
  });

  it("Mon espace suit le paramètre section quand l’adresse change", () => {
    const source = read("client/src/pages/EvaluationSpace.tsx");
    expect(source).toContain("}, [location, search]);");
  });

  it("l’évaluation n’est envoyée que depuis le récapitulatif", () => {
    const source = read("client/src/components/SimpleMultiProjectForm.tsx");
    const submit = source.slice(source.indexOf("const handleSubmit = async"), source.indexOf("setIsSubmitting(true);", source.indexOf("const handleSubmit = async")));
    expect(submit).toContain("if (currentStep < STEPS.length - 1) {");
    expect(submit).toContain("next();");
    // Deux boutons distincts : React ne recycle plus le bouton « Continuer » en bouton d’envoi pendant le clic.
    expect(source).toContain('key="evaluation-next" type="button"');
    expect(source).toContain('key="evaluation-submit" type="submit"');
  });

  it("l’inscription reprend la nationalité et la destination saisies dans l’évaluation", () => {
    const form = read("client/src/components/SimpleMultiProjectForm.tsx");
    const register = read("client/src/pages/Register.tsx");
    const prefill = read("client/src/lib/registerPrefill.ts");
    expect(form).toContain("nationality: formData.nationality, destination: formData.destinationCountry");
    expect(prefill).toContain("nationality?: string; destination?: string;");
    expect(register).toContain('nationality: evaluationPrefill.nationality ?? ""');
    expect(register).toContain("|| evaluationPrefill.destination)");
  });
});

describe("échec d’e-mail côté admin : message lisible", () => {
  it("les envois admin dont seul l’e-mail échoue ne sont plus masqués en « erreur interne »", () => {
    const source = read("server/routers/adminCandidateManagement.ts");
    expect(source).toContain('code: "BAD_GATEWAY", message: "Le protocole a été déposé dans l’espace client, mais');
    expect(source).toContain('code: "BAD_GATEWAY", message: "Le reçu PDF n’a pas pu être envoyé.');
    expect(source).not.toContain('code: "INTERNAL_SERVER_ERROR", message: "Sélection enregistrée, mais l’e-mail');
    expect(read("server/_core/trpc.ts")).toContain('if (error.code === "INTERNAL_SERVER_ERROR") {');
  });
});

describe("fiche 360 : étapes officielles d’une résidence permanente", () => {
  it("le choix résidence / famille du dossier passe avant le projet « travail » de l’évaluation gratuite", () => {
    const source = read("server/routers/admin.ts");
    expect(source).toContain('["residence", "famille"].includes(resolveProcedureKind(value))');
    expect(source).toContain("const visaTypeForJourney = dossierSpecificVisa ?? pickVisaContextForJourney(");
  });
});
