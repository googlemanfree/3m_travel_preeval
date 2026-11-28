import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { pickVisaContextForJourney } from "../shared/evaluationVisaCv";
import { resolveProcedureKind } from "../shared/procedureKind";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

describe("fiche candidat : la procédure vient du serveur, pas d'un type de dossier hérité", () => {
  it("le choix fait à l'inscription (études) passe avant un type de dossier hérité (travail)", () => {
    expect(pickVisaContextForJourney(null, null, "Études", "Travail", null)).toBe("Études");
    expect(resolveProcedureKind(pickVisaContextForJourney(null, null, "Études", "Travail", null))).toBe("etudes");
  });

  it("le serveur calcule procedureKind avec le choix d'inscription et le renvoie dans la fiche", () => {
    const admin = read("server/routers/admin.ts");
    expect(admin).toContain("candidateRecord?.visaType,");
    expect(admin).toContain("procedureKind: resolvedProcedureKind,");
  });

  it("le poste de travail n'affiche employeurs, offres et Protocole N°02 que pour le travail", () => {
    const source = read("client/src/components/Candidate360Workspace.tsx");
    expect(source).toContain("const serverProcedureKind");
    expect(source).toContain('serverProcedureKind === "travail"');
    expect(source).toContain("(workProcedure || (data as any)?.employerSelection || (data as any)?.secondProtocol?.ready) && (");
    expect(source).toContain('candidate.id.startsWith("online_") && (workProcedure || (data as any)?.secondProtocol?.ready) && (');
    expect(source).toMatch(/workProcedure && isLuxembourgDestination/);
  });
});
