import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { foreignNameIn, namesAddressedIn, reviewBilan } from "../shared/bilanReview";
import { findBilanNameMismatch, storedBilanText } from "./services/bilanNameAudit";

const read = (path: string) => readFileSync(resolve(__dirname, "..", path), "utf8");

// Le cas signalé : bilan envoyé à « Djizo djizo Laurette jenny » mais rédigé pour un autre client.
const SIGNALED = `BILAN PRÉLIMINAIRE PROFESSIONNEL\n\nCLIENT  : Monsieur TEMNANG ISSA CLOVIS.\nPROFIL  : Ingénieur de génie civil.\nRÉSIDENCE : Ebolowa, Cameroun.\nPRIORITÉ : Luxembourg.\n\nMonsieur,\n\nVotre CV présente un profil technique et managérial intéressant en construction civile et industrielle.`;
const htmlOf = (text: string) => `<p>${text.replace(/\n/g, "<br>")}</p>`;

describe("bilan au mauvais nom · détection", () => {
  it("repère le client désigné par « CLIENT : Monsieur … », même sans « Cher … » (cas signalé)", () => {
    expect(namesAddressedIn(SIGNALED)[0]).toEqual({ name: "TEMNANG ISSA CLOVIS", strong: true });
    const issues = reviewBilan(htmlOf(SIGNALED), { fullName: "Djizo djizo Laurette jenny" });
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ level: "error", code: "name_mismatch" });
    expect(issues[0].message).toContain("TEMNANG ISSA CLOVIS");
    expect(issues[0].message).toContain("Djizo djizo Laurette jenny");
  });
  it("accepte le bon nom, quels que soient l'ordre, la casse, les accents et les noms omis", () => {
    for (const fullName of ["Issa Clovis Temnang", "TEMNANG Issa Clovis", "Temnang", "clovis temnang issa"]) expect(foreignNameIn(SIGNALED, fullName), fullName).toBeNull();
    expect(foreignNameIn("CLIENT : Madame Éloïse ZÈBRE", "Eloise Zebre")).toBeNull();
  });
  it("ignore les zones à compléter et les civilités sans nom", () => {
    expect(foreignNameIn("CLIENT : [À COMPLÉTER]\nNOM : à confirmer\nMonsieur, Madame,\nMonsieur Le Directeur", "Awa Ndiaye")).toBeNull();
    expect(namesAddressedIn("Bonjour Monsieur, merci.")).toEqual([]);
  });
  it("un nom cité dans le texte (conseiller…) n'est qu'un avertissement, jamais un blocage", () => {
    const issues = reviewBilan(htmlOf("Bonjour,\n\nVotre conseiller est Monsieur Jean Dupont, joignable au bureau. Awa, bienvenue."), { fullName: "Awa Ndiaye" });
    expect(issues.filter((issue) => issue.level === "error")).toEqual([]);
    expect(issues.find((issue) => issue.code === "name_mention")?.level).toBe("warning");
  });
  it("garde le contrôle d'origine « Cher … »", () => {
    expect(reviewBilan(htmlOf("Cher Moussa,\n\nVotre bilan."), { fullName: "Awa Ndiaye" }).some((issue) => issue.code === "name_mismatch")).toBe(true);
  });
  it("ne signale rien quand tout concorde", () => {
    expect(reviewBilan(htmlOf("CLIENT : Madame Awa NDIAYE\n\nCher Awa,\n\nVotre bilan est prêt."), { fullName: "Awa Ndiaye" }).filter((issue) => issue.code.startsWith("name"))).toEqual([]);
  });
});

describe("bilan au mauvais nom · audit des bilans envoyés", () => {
  const draft = (text: string) => JSON.stringify({ adminDraft: { bilanHtml: htmlOf(text) } });
  it("lit le texte du bilan enregistré dans le dossier", () => {
    expect(storedBilanText(draft("Bonjour"))).toContain("Bonjour");
    expect(storedBilanText(null)).toBeNull();
    expect(storedBilanText("pas du json")).toBeNull();
    expect(storedBilanText(JSON.stringify({ adminDraft: { bilanHtml: "  " } }))).toBeNull();
  });
  it("repère le dossier signalé et épargne les autres", () => {
    const hit = findBilanNameMismatch({ id: 42, fullName: "Djizo djizo Laurette jenny", dossierNumber: "COMPTE-6390001", scoringDetails: draft(SIGNALED), updatedAt: new Date("2026-11-20T10:00:00Z") });
    expect(hit).toMatchObject({ ref: "online_42", foundName: "TEMNANG ISSA CLOVIS", strong: true, dossierNumber: "COMPTE-6390001" });
    expect(findBilanNameMismatch({ id: 43, fullName: "Issa Clovis Temnang", dossierNumber: "COMPTE-1", scoringDetails: draft(SIGNALED) })).toBeNull();
    expect(findBilanNameMismatch({ id: 44, fullName: "Awa", dossierNumber: "COMPTE-2", scoringDetails: null })).toBeNull();
  });
});

describe("bilan au mauvais nom · câblage", () => {
  it("la validation serveur applique la relecture (nom → blocage) et l'éditeur alerte aussi sur un bilan déjà envoyé", () => {
    const router = read("server/routers/unifiedRequests.ts");
    expect(router).toContain("reviewBilan(resolvedBilan");
    expect(router).toContain("Relecture automatique");
    const editor = read("client/src/components/EvaluationDeliveryEditor.tsx");
    expect(editor).toContain('data-testid="bilan-name-mismatch-sent"');
    expect(editor).toContain('issue.code === "name_mismatch"');
    // une erreur bloque toujours, sauf l'alerte de NOM levée par une confirmation écrite du conseiller
    expect(editor).toContain('if (issue.level === "error" && !(issue.code === "name_mismatch" && nameOverrideActive)) blockers.push(issue.message)');
  });
  it("l'audit est en lecture seule, réservé aux administrateurs, et visible dans la liste", () => {
    const router = read("server/routers/adminCandidateManagement.ts");
    const block = router.slice(router.indexOf("bilanNameMismatches: publicProcedure"), router.indexOf("advisorsList: publicProcedure"));
    expect(block).toContain("requireAdminSessionFromCookie");
    expect(block).not.toMatch(/\.(update|delete|insert)\(/);
    expect(read("server/services/bilanNameAudit.ts")).not.toMatch(/\.(update|delete|insert)\(/);
    expect(read("client/src/pages/CandidatesManager.tsx")).toContain('data-testid="bilan-mismatch-open"');
  });
});
