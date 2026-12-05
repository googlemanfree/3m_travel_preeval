import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { CANDIDATE_SYNTHESIS_VALIDATED, SYNTHESIS_DISCLAIMER, buildCandidateSynthesis, candidateViewOf, synthesisToText, type SynthesisInput } from "../shared/candidateSynthesis";
import { summarizeCountryProcedureChecklist } from "../shared/countryProcedureChecklist";
import { OFFICIAL_SOURCE_CATALOG } from "../shared/officialSourceCatalog";

const read = (path: string) => readFileSync(resolve(__dirname, "..", path), "utf8");
const NOW = new Date("2026-12-05T10:00:00Z");

function input(overrides: Partial<SynthesisInput> & { destination?: string; procedure?: string; docs?: Array<{ documentType: string; verificationStatus?: string }> } = {}): SynthesisInput {
  const destination = overrides.destination ?? "France";
  const procedure = overrides.procedure ?? "Études";
  const docs = overrides.docs ?? [];
  return {
    now: NOW,
    candidate: { fullName: "Candidat Test", dateOfBirth: "1999-04-12", email: "test@example.com", phone: "+237600000000" },
    destination, visaType: procedure, procedureLabel: procedure, projectType: procedure.toLowerCase().startsWith("trav") ? "travail" : "etudes",
    details: null,
    columns: { educationLevel: "Licence", diplomaTitle: "Licence en gestion", graduationYear: "2022", frenchLevel: "B2", yearsOfExperience: "1" },
    checklist: summarizeCountryProcedureChecklist({ destination, procedureType: procedure, documents: docs.map((doc) => ({ documentType: doc.documentType, documentName: doc.documentType, verificationStatus: doc.verificationStatus ?? "pending" })) }),
    documents: docs.map((doc) => ({ documentType: doc.documentType, documentName: doc.documentType, reviewStatus: doc.verificationStatus ?? "pending" })),
    officialSources: Object.values(OFFICIAL_SOURCE_CATALOG).find((entry) => entry.country === destination)?.sources ?? [],
    ...overrides,
  } as SynthesisInput;
}

describe("synthèse candidat : croisement déclaré / pièces du pays et du visa / pièces reçues", () => {
  it("un dossier sans pièce est « à compléter » et demande les pièces propres au pays et au visa", () => {
    const synthesis = buildCandidateSynthesis(input());
    expect(synthesis.country).toBe("France");
    expect(synthesis.readiness.level).toBe("a_completer");
    expect(synthesis.documents.total).toBeGreaterThan(0);
    expect(synthesis.documents.missing).toBe(synthesis.documents.total);
    expect(synthesis.actions.some((action) => /pièce\(s\) manquante/.test(action.label))).toBe(true);
  });

  it("la liste de pièces change avec le pays et le type de visa", () => {
    const franceEtudes = buildCandidateSynthesis(input({ destination: "France", procedure: "Études" })).documents.pieces.map((piece) => piece.label).join("|");
    const canadaTravail = buildCandidateSynthesis(input({ destination: "Canada", procedure: "Travail" })).documents.pieces.map((piece) => piece.label).join("|");
    expect(franceEtudes).not.toBe(canadaTravail);
  });

  it("toutes les pièces reçues mais non vérifiées : « en vérification » ; toutes vérifiées : « prêt pour la revue finale »", () => {
    const base = buildCandidateSynthesis(input());
    const docs = base.documents.pieces.map((piece) => ({ documentType: piece.label, verificationStatus: "pending" }));
    const received = buildCandidateSynthesis(input({ docs }));
    expect(received.readiness.level).toBe("en_verification");
    const verified = buildCandidateSynthesis(input({ docs: docs.map((doc) => ({ ...doc, verificationStatus: "verified" })) }));
    expect(verified.readiness.level).toBe("pret_revue");
    expect(verified.readiness.label).toBe("Prêt pour la revue finale");
  });

  it("une pièce refusée est à remplacer et passe avant les pièces manquantes", () => {
    const base = buildCandidateSynthesis(input());
    const first = base.documents.pieces[0].label;
    const synthesis = buildCandidateSynthesis(input({ docs: [{ documentType: first, verificationStatus: "rejected" }] }));
    expect(synthesis.documents.replace).toBe(1);
    const labels = synthesis.actions.map((action) => action.label);
    expect(labels.findIndex((label) => label.startsWith("Demander le remplacement"))).toBeLessThan(labels.findIndex((label) => /manquante/.test(label)));
  });

  it("signale les informations manquantes du profil selon le type de projet", () => {
    const synthesis = buildCandidateSynthesis(input({ columns: { educationLevel: "Licence" } }));
    expect(synthesis.profile.missing).toEqual(expect.arrayContaining(["Dernier diplôme", "Année d'obtention", "Niveau de langue"]));
    expect(synthesis.profile.rows.find((row) => row.label === "Dernier diplôme")?.value).toBeNull();
  });

  it("passeport expiré : incohérence en erreur, première action ; identité différente de la fiche : signalée", () => {
    const identity = { kind: "passport_identity_v1" as const, surname: "AUTRE", givenNames: "Personne", dateOfBirth: "1990-01-01", passportNumber: "A1234567", expiryDate: "2026-01-01", plannedTravelDate: null, enteredBy: "agent", enteredAt: "2026-12-01T00:00:00Z" };
    const synthesis = buildCandidateSynthesis(input({ passportIdentity: identity }));
    expect(synthesis.issues.find((issue) => issue.code === "PASSEPORT_EXPIRE")?.severity).toBe("erreur");
    expect(synthesis.issues.some((issue) => issue.code === "PASSEPORT_NAME")).toBe(true);
    expect(synthesis.issues.some((issue) => issue.code === "PASSEPORT_DATEOFBIRTH")).toBe(true);
    expect(synthesis.actions[0].label).toBe("Corriger l'incohérence signalée");
    expect(synthesis.readiness.level).toBe("a_completer");
  });

  it("déclaré sans justificatif : niveau de langue, diplôme, expérience", () => {
    const synthesis = buildCandidateSynthesis(input({ columns: { educationLevel: "Master", diplomaTitle: "Master", graduationYear: "2020", frenchLevel: "C1", yearsOfExperience: "4" } }));
    const codes = synthesis.issues.map((issue) => issue.code);
    expect(codes).toEqual(expect.arrayContaining(["LANGUE_SANS_JUSTIFICATIF", "DIPLOME_SANS_COPIE", "EXPERIENCE_SANS_JUSTIFICATIF"]));
    const withDocs = buildCandidateSynthesis(input({ columns: { educationLevel: "Master", diplomaTitle: "Master", graduationYear: "2020", frenchLevel: "C1", yearsOfExperience: "4" }, docs: [{ documentType: "Résultat test de langue TCF" }, { documentType: "Diplôme" }, { documentType: "CV" }] }));
    expect(withDocs.issues.map((issue) => issue.code)).not.toEqual(expect.arrayContaining(["LANGUE_SANS_JUSTIFICATIF"]));
    expect(withDocs.issues.map((issue) => issue.code)).not.toContain("DIPLOME_SANS_COPIE");
    expect(withDocs.issues.map((issue) => issue.code)).not.toContain("EXPERIENCE_SANS_JUSTIFICATIF");
  });

  it("la dernière action renvoie toujours à la source officielle du pays", () => {
    const synthesis = buildCandidateSynthesis(input());
    const last = synthesis.actions[synthesis.actions.length - 1];
    expect(last.label).toBe("Vérifier les exigences à jour pour France");
    expect(last.reason).toMatch(/Source officielle/);
  });

  it("aucune promesse de résultat ni seuil : la synthèse rappelle que seule l'autorité décide", () => {
    const synthesis = buildCandidateSynthesis(input());
    const text = synthesisToText(synthesis);
    expect(text).toContain(SYNTHESIS_DISCLAIMER);
    expect(SYNTHESIS_DISCLAIMER).toMatch(/Elle ne garantit aucune décision/);
    expect(text).not.toMatch(/probabilit|chances? de|vous allez obtenir|visa garanti|admissible/i);
  });

  it("la version candidat n'expose ni points de vigilance ni appréciation interne", () => {
    const identity = { kind: "passport_identity_v1" as const, surname: "AUTRE", givenNames: "Personne", dateOfBirth: "1990-01-01", passportNumber: "A1234567", expiryDate: "2026-01-01", plannedTravelDate: null, enteredBy: "agent", enteredAt: "2026-12-01T00:00:00Z" };
    const view = candidateViewOf(buildCandidateSynthesis(input({ passportIdentity: identity })));
    const serialized = JSON.stringify(view).toLowerCase();
    expect(serialized).not.toContain("incohérence");
    expect(serialized).not.toContain("passeport expiré");
    expect(serialized).not.toContain("niveau de préparation");
    expect(view.toProvide.length).toBeGreaterThan(0);
    expect(view.nextStep.length).toBeGreaterThan(10);
  });
});

describe("synthèse candidat : branchement", () => {
  it("la fiche conseiller reçoit la synthèse et l'aperçu candidat dans getCandidate360", () => {
    const router = read("server/routers/admin.ts");
    expect(router).toContain("buildCandidateSynthesis({");
    expect(router).toContain("synthesis: { advisor: candidateSynthesis, candidatePreview: candidateViewOf(candidateSynthesis) }");
    expect(router).toContain("parsePassportIdentity(passportFile.extractedData)");
  });

  it("le panneau conseiller est dans l'onglet Vue d'ensemble, en lecture seule (copier, imprimer, aucun envoi)", () => {
    expect(read("client/src/components/Candidate360Workspace.tsx")).toContain("<CandidateSynthesisPanel");
    const panel = read("client/src/components/CandidateSynthesisPanel.tsx");
    for (const needle of ["synthesis-readiness", "synthesis-profile", "synthesis-documents", "synthesis-issues", "synthesis-actions", "Aperçu de la version candidat (non publiée)"]) expect(panel).toContain(needle);
    expect(panel).not.toMatch(/useMutation|sendEmail|wa\.me/);
  });

  it("la version candidat reste désactivée tant que les formulations ne sont pas validées", () => {
    expect(CANDIDATE_SYNTHESIS_VALIDATED).toBe(false);
    expect(read("client/src/components/CandidateSynthesisCard.tsx")).toContain("!CANDIDATE_SYNTHESIS_VALIDATED");
    expect(read("client/src/pages/EvaluationSpace.tsx")).toContain("<CandidateSynthesisCard");
  });
});

describe("synthèse candidat : fiabilité des pièces", () => {
  it("reconnaît une pièce reçue sous un autre nom (« CV du candidat » pour « CV actualisé ») et ne compte pas deux fois la même pièce", () => {
    const docs = [{ documentType: "cv", verificationStatus: "pending" }];
    const synthesis = buildCandidateSynthesis(input({ destination: "Canada", procedure: "Travail", docs: [{ documentType: "CV du candidat", verificationStatus: "pending" }] }));
    const cv = synthesis.documents.pieces.filter((piece) => /^cv/i.test(piece.label));
    expect(cv).toHaveLength(1);
    expect(cv[0].state).toBe("received");
    expect(docs).toHaveLength(1);
    const labels = synthesis.documents.pieces.map((piece) => piece.label);
    expect(new Set(labels).size).toBe(labels.length);
  });

  it("n'exige pas d'emblée les étapes ultérieures du parcours (rendez-vous, notification officielle)", () => {
    const synthesis = buildCandidateSynthesis(input({ destination: "Canada", procedure: "Travail" }));
    expect(synthesis.documents.pieces.map((piece) => piece.label).join("|")).not.toMatch(/Notification officielle|Référence de demande/);
  });

  it("ne signale pas à tort un « code de visa non reconnu » quand le dossier porte un libellé de procédure", () => {
    const synthesis = buildCandidateSynthesis(input({ destination: "Canada", procedure: "Travail" }));
    expect(synthesis.issues.map((issue) => issue.message).join("|")).not.toMatch(/non reconnu/i);
  });
});
