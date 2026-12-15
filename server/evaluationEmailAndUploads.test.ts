import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { documentsForRequirement } from "../client/src/lib/documentChecklist";
import { registrationProjectTypeFromEvaluation } from "../client/src/lib/registerPrefill";
import { buildCandidateView } from "./services/evaluationValidationCore";

const root = resolve(import.meta.dirname, "..");
const read = (path: string) => readFileSync(join(root, path), "utf8");

function serverSources(dir: string): string[] {
  return readdirSync(join(root, dir)).flatMap((name) => {
    const path = `${dir}/${name}`;
    if (statSync(join(root, path)).isDirectory()) return name === "node_modules" ? [] : serverSources(path);
    return /\.ts$/.test(name) && !/\.test\.ts$/.test(name) ? [path] : [];
  });
}

/**
 * Retest du 15/12/2026 : une évaluation gratuite envoyée avec « Awa.Mbarga@Gmail.com » restait invisible depuis Mon espace
 * (compte en minuscules, base à collation binaire) ; le CV était réclamé à un candidat études ; le diplôme joint à
 * l'évaluation n'apparaissait pas dans le coffre ; un diplôme seul cochait aussi « Relevés de notes ».
 */
describe("évaluation gratuite ↔ Mon espace", () => {
  it("aucune lecture serveur ne compare l'e-mail d'une évaluation à l'identique", () => {
    const offenders = serverSources("server").filter((file) => !file.endsWith("services/evaluationEmail.ts") && read(file).includes("eq(evaluations.email"));
    expect(offenders).toEqual([]);
    expect(read("server/services/evaluationEmail.ts")).toContain("LOWER(TRIM(${evaluations.email}))");
  });

  it("les nouvelles évaluations et leurs pièces enregistrent l'e-mail en minuscules", () => {
    const router = read("server/routers/evaluation.ts");
    expect(router.match(/email: z\.string\(\)\.trim\(\)\.toLowerCase\(\)\.email\(/g)?.length).toBe(3);
    expect(router).not.toContain('email: z.string().email("Email invalide")');
  });

  it("le CV n'est pas réclamé quand il n'est pas obligatoire pour le projet", () => {
    expect(buildCandidateView({ latest: null, latestPublished: null, cv: { onFile: false, fileName: null, required: false } }).cv).toEqual({ onFile: false, fileName: null, required: false });
    expect(buildCandidateView({ latest: null, latestPublished: null, cv: { onFile: false, fileName: null } }).cv.required).toBe(true);
    expect(read("server/routers/evaluationValidation.ts")).toContain("evaluationRequiresCv(row.visaType, row.projectType, programIdOf(row.projectDetailsJson))");
    expect(read("client/src/components/CandidateEvaluationStatus.tsx")).toContain("view.cv?.required !== false && !view.cv?.onFile");
    expect(read("client/src/pages/EvaluationSpace.tsx")).toContain("structuredEvaluation.view.cv.required === false");
  });

  it("les pièces jointes à l'évaluation comptent dans le coffre et la checklist de Mon espace", () => {
    const candidate = read("server/routers/candidate.ts");
    expect(candidate).toContain("inArray(clientDocuments.evaluationId, evaluationIds), eq(clientDocuments.source, \"online\"), isNull(clientDocuments.uploadedByAdmin)");
    expect(candidate).toContain("      evaluationUploads,\n");
    const space = read("client/src/pages/EvaluationSpace.tsx");
    expect(space).toContain("...evaluationUploads,");
    expect(space).toContain("(candidateFiles ?? []).length + evaluationUploads.length");
  });

  it("un diplôme ne coche pas les relevés de notes, et inversement", () => {
    const diploma = { documentType: "diploma", documentName: "diplome.pdf" };
    const transcript = { documentType: "educational_transcript", documentName: "notes.pdf" };
    expect(documentsForRequirement({ label: "Relevés de notes" } as never, [diploma])).toEqual([]);
    expect(documentsForRequirement({ label: "Diplômes obtenus" } as never, [diploma])).toEqual([diploma]);
    expect(documentsForRequirement({ label: "Diplômes obtenus" } as never, [transcript])).toEqual([]);
    expect(documentsForRequirement({ label: "Relevés de notes" } as never, [transcript])).toEqual([transcript]);
  });

  it("l'inscription reprend le type de projet choisi dans l'évaluation", () => {
    expect(registrationProjectTypeFromEvaluation("etudes")).toBe("Études");
    expect(registrationProjectTypeFromEvaluation("travail")).toBe("Travail");
    expect(registrationProjectTypeFromEvaluation("tourisme")).toBe("Tourisme / visite");
    expect(registrationProjectTypeFromEvaluation(undefined)).toBe("");
    expect(read("client/src/components/SimpleMultiProjectForm.tsx")).toContain("projectType: formData.projectType, dossierCode: submittedDossierCode");
  });
});
