import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("compte ouvert par l'agence : changement du mot de passe provisoire avant le portrait", () => {
  const source = readFileSync("server/routers/candidate.ts", "utf8");
  it("candidate.changePassword est autorisé sans portrait vérifié", () => {
    const set = /const PORTRAIT_ONBOARDING_PATHS = new Set\(\[([^\]]*)\]\)/.exec(source)?.[1] ?? "";
    expect(set).toContain('"candidate.changePassword"');
  });
  it("le reste du compte reste protégé par le portrait", () => {
    const set = /const PORTRAIT_ONBOARDING_PATHS = new Set\(\[([^\]]*)\]\)/.exec(source)?.[1] ?? "";
    for (const path of ["candidate.getMyDocuments", "candidate.getMyAgencyDocuments", "candidate.getDocumentClarifications"]) expect(set, path).not.toContain(path);
    expect(source).toMatch(/Un portrait humain vérifié est obligatoire/);
  });
  it("la page de changement affiche l'erreur du serveur (toast) au lieu d'échouer en silence", () => {
    expect(readFileSync("client/src/pages/CandidateChangePassword.tsx", "utf8")).toMatch(/onError: \(error\) => toast\.error\(error\.message\)/);
  });
});
