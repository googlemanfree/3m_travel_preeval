import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { describeDossierProgress } from "../shared/dossierProgress";
import { describeProcedureClarity, isGenericDestination, isGenericProcedure } from "../shared/procedureClarity";
import { getEnrichedCandidateJourney } from "../shared/candidateJourneyCatalog";

const read = (path: string) => readFileSync(path, "utf8");

describe("espace candidat — un seul avancement", () => {
  const space = read("client/src/pages/EvaluationSpace.tsx");
  it("le pourcentage affiché vient d'un seul calcul (journeyProgress) pour le dossier affiché", () => {
    expect(space).toContain("progressOverride={journeyProgress}");
    expect(space).toContain("officialProgress={journeyProgress}");
    expect(space).toContain("progress: journeyProgress.percent");
    // plus aucun pourcentage issu du résumé grossier (40 % / 35 % …) hors de summaryFor
    const outside = space.replace(/const summaryFor[\s\S]*?\n  \};\n/, "");
    expect(outside).not.toMatch(/clientDossierStatusSummary\(dossier\.dossierStatus[^)]*\)\.progress/);
    expect(read("client/src/components/ClientPaymentStatusTable.tsx")).toContain("progressFor");
  });
  it("le parcours détaillé utilise l'avancement officiel et ne compte plus les cases cochées dans le pourcentage", () => {
    const journey = read("client/src/components/CandidateCountryJourney.tsx");
    expect(journey).toContain("officialProgress && !officialProgress.refused ? officialProgress.percent");
    expect(journey).toContain("étapes terminées");
    expect(journey).not.toContain("% préparé");
  });
  it("même pourcentage pour une même entrée, quelle que soit la vue", () => {
    const input = { destination: "Canada", visaType: "travail", dossierStatus: "en_cours", milestones: { paymentConfirmed: true } };
    expect(describeDossierProgress(input).percent).toBe(describeDossierProgress({ ...input }).percent);
  });
});

describe("espace candidat — pièces et procédure", () => {
  it("la tuile d'accueil dit « pièces de la checklist reçues N/total » (plus de « Documents synchronisés » ambigu, plus de « /16 » codé en dur)", () => {
    const space = read("client/src/pages/EvaluationSpace.tsx");
    expect(space).not.toContain("Documents synchronisés</span>");
    expect(space).toContain("Pièces de la checklist reçues");
    expect(space).toContain("{checklistReceived}/{checklistSummary.total}");
    expect(space).not.toMatch(/checklistSummary\.total\}<span[^>]*>\/16/);
  });
  it("« autre » / « immigration » ne s'affichent plus comme une procédure : « à confirmer » + explication", () => {
    expect(isGenericDestination("autre")).toBe(true);
    expect(isGenericProcedure("immigration")).toBe(true);
    expect(isGenericDestination("Canada")).toBe(false);
    expect(isGenericProcedure("Canada travail")).toBe(false);
    const clarity = describeProcedureClarity("autre", "immigration");
    expect(clarity).toMatchObject({ destinationLabel: "Destination à confirmer", procedureLabel: "Procédure à qualifier", needsConfirmation: true });
    expect(clarity.notice).toContain("indicative");
    expect(describeProcedureClarity("Canada", "travail").needsConfirmation).toBe(false);
    const journey = getEnrichedCandidateJourney("autre", "immigration", "immigration");
    expect(journey.country).toBe("Destination à confirmer");
    expect(journey.visaType).toBe("Procédure à qualifier");
    expect(read("client/src/pages/EvaluationSpace.tsx")).toContain("<ProcedureToConfirmNotice");
  });
});

describe("espace candidat — messagerie, photo, en-tête, titre, longueur, bandeau", () => {
  it("messages vides/de test : refusés à l'envoi par l'équipe, masqués côté candidat (jamais supprimés)", () => {
    expect(read("server/routers/admin.ts")).toContain("isJunkMessage(messageBody)");
    expect(read("server/routers/adminCandidateManagement.ts")).toContain("isJunkMessage(body)");
    const candidate = read("server/routers/candidate.ts");
    expect(candidate).toContain("readableMsgs");
    expect(candidate).toContain("visibleMessageRows");
    expect(candidate).not.toMatch(/\.delete\(candidateMessages\)/);
  });
  it("la demande de photo type passeport est expliquée, puis marquée « traitée » une fois la photo reçue", () => {
    const panel = read("client/src/components/ClientMessagesPanel.tsx");
    expect(panel).toContain("passport-photo-message-done");
    expect(panel).toContain("passport-photo-message-todo");
    expect(panel).toContain("passportPhotoRequired");
  });
  it("l'en-tête se met à jour à la connexion : état d'authentification partagé entre tous les composants", () => {
    const hook = read("client/src/hooks/useCandidateAuth.ts");
    expect(hook).toContain("authListeners");
    expect(hook.match(/notifyAuthChange\(\)/g)?.length).toBeGreaterThanOrEqual(2);
    expect(hook).toContain('window.addEventListener("storage"');
  });
  it("Mon espace a son propre titre d'onglet", () => {
    expect(read("client/src/pages/EvaluationSpace.tsx")).toContain('title: "Mon espace | 3M TRAVEL AGENCY"');
  });
  it("l'accueil de Mon espace ne montre que l'essentiel : le reste se déplie", () => {
    const space = read("client/src/pages/EvaluationSpace.tsx");
    expect(space).toContain("<ClientSpaceMore>");
    expect(space.indexOf("<NextStepCard")).toBeLessThan(space.indexOf("<ClientSpaceMore>"));
    expect(space.indexOf("<ClientCaseHero")).toBeLessThan(space.indexOf("<ClientSpaceMore>"));
    expect(space.indexOf("<ClientReceipts")).toBeGreaterThan(space.indexOf("<ClientSpaceMore>"));
    expect(space).toContain("overview-documents-summary");
    const more = read("client/src/components/ClientSpaceMore.tsx");
    expect(more).toContain("aria-expanded");
    expect(more).toContain("{open && ");
  });
  it("le bandeau « Installer l'application » n'apparaît plus dans l'espace connecté et « Plus tard » dure 14 jours", () => {
    const pwa = read("client/src/components/PwaStatusNotice.tsx");
    expect(pwa).toContain("hideInstallPrompt");
    expect(pwa).toContain("mon-espace");
    expect(pwa).toContain("getCandidateToken()");
    expect(pwa).toContain("14 * 24 * 60 * 60 * 1000");
  });
});
