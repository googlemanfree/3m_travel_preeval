// @vitest-environment jsdom
import React from "react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import {
  compareProgramDocuments,
  documentMatchesKind,
  normalizeProgramDocuments,
  programDocumentsView,
  uploadTargetFor,
} from "../shared/studyProgramDocuments";

(globalThis as any).React = React;
const read = (file: string) => readFileSync(resolve(process.cwd(), file), "utf8").replace(/\r\n/g, "\n");

const state = vi.hoisted(() => ({ targets: [] as any[], mine: [] as any[], schools: [] as any[], saveProgram: vi.fn() }));
vi.mock("@/lib/trpc", () => ({
  trpc: {
    useUtils: () => ({ studyCatalog: { myApplications: { invalidate: vi.fn() } } }),
    evaluation: { uploadSupportingDocument: { useMutation: () => ({ mutateAsync: vi.fn(), isPending: false }) } },
    studyCatalog: {
      adminCandidateProgramDocuments: { useQuery: () => ({ data: state.targets }) },
      schools: { useQuery: () => ({ data: state.schools, isLoading: false }) },
      partnerShowcase: { useQuery: () => ({ data: [], isLoading: false }) },
      myApplications: { useQuery: () => ({ data: state.mine }) },
      applyToIntake: { useMutation: () => ({ mutate: vi.fn(), isPending: false }) },
      withdraw: { useMutation: () => ({ mutate: vi.fn(), isPending: false }) },
      requestAdmissionDirect: { useMutation: () => ({ mutateAsync: vi.fn(), isPending: false }) },
    },
  },
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/analytics", () => ({ trackEvent: vi.fn() }));

import AdminCandidateProgramDocuments from "@/components/AdminCandidateProgramDocuments";
import { StudyOpportunities } from "@/components/StudyOpportunities";

afterEach(() => { cleanup(); state.targets = []; state.mine = []; state.schools = []; });

const list = normalizeProgramDocuments([
  { kind: "passport", required: true },
  { kind: "transcripts", label: "3 dernières années", required: true, note: "Copies certifiées" },
  { kind: "motivation_letter", required: true },
  { kind: "financial_proof", required: false },
  { kind: "other", label: "Portfolio", required: true },
]);

describe("pièces exigées par programme : règles partagées", () => {
  it("normalise la saisie : type inconnu ignoré, « Autre » sans intitulé ignoré, doublons retirés, obligatoire par défaut", () => {
    const items = normalizeProgramDocuments([{ kind: "passport" }, { kind: "passport" }, { kind: "inventé" }, { kind: "other", label: "  " }, { kind: "cv", required: false }]);
    expect(items).toEqual([{ kind: "passport", label: null, required: true, note: null }, { kind: "cv", label: null, required: false, note: null }]);
    expect(normalizeProgramDocuments("pas du json")).toEqual([]);
    expect(normalizeProgramDocuments(JSON.stringify(items))).toEqual(items);
  });

  it("affiche au candidat l'intitulé, la précision et la consigne", () => {
    const view = programDocumentsView(list);
    expect(view[1]).toEqual({ kind: "transcripts", label: "Relevés de notes — 3 dernières années", required: true, note: "Copies certifiées" });
    expect(view[4].label).toBe("Portfolio");
    expect(programDocumentsView(list, "en")[0].label).toBe("Passport");
  });

  it("reconnaît une pièce par son type enregistré ou par son nom de fichier", () => {
    expect(documentMatchesKind({ kind: "passport", label: null }, { type: "passeport", name: "scan.pdf" })).toBe(true);
    expect(documentMatchesKind({ kind: "transcripts", label: null }, { type: "other", name: "Releve_de_notes_L3.pdf" })).toBe(true);
    expect(documentMatchesKind({ kind: "motivation_letter", label: null }, { type: "cover_letter", name: "x.pdf" })).toBe(true);
    expect(documentMatchesKind({ kind: "financial_proof", label: null }, { type: "bank_statement", name: "x.pdf" })).toBe(true);
    expect(documentMatchesKind({ kind: "other", label: "Portfolio" }, { type: "other", name: "piece_portfolio_travaux.pdf" })).toBe(true);
    expect(documentMatchesKind({ kind: "last_diploma", label: null }, { type: "other", name: "lettre_recommandation_prof.pdf" })).toBe(false);
  });

  it("le nom de fichier envoyé sans compte porte un préfixe qui permet de reconnaître la pièce ensuite", () => {
    const motivation = uploadTargetFor({ kind: "motivation_letter", label: null }, "Ma lettre (finale).pdf");
    expect(motivation.documentType).toBe("other");
    expect(motivation.fileName).toMatch(/^lettre_motivation_/);
    expect(documentMatchesKind({ kind: "motivation_letter", label: null }, { type: motivation.documentType, name: motivation.fileName })).toBe(true);
    const portfolio = uploadTargetFor({ kind: "other", label: "Portfolio créatif" }, "a.pdf");
    expect(documentMatchesKind({ kind: "other", label: "Portfolio créatif" }, { type: "other", name: portfolio.fileName })).toBe(true);
    expect(uploadTargetFor({ kind: "transcripts", label: null }, "notes.pdf")).toEqual({ documentType: "educational_transcript", fileName: "notes.pdf" });
    // Le serveur garde les 150 derniers caractères du nom : le préfixe doit tenir dedans.
    expect(uploadTargetFor({ kind: "photo", label: null }, `${"x".repeat(300)}.jpg`).fileName.length).toBeLessThanOrEqual(150);
  });

  it("signale les pièces obligatoires manquantes ou refusées, et ne compte pas les facultatives", () => {
    const result = compareProgramDocuments(list, [
      { type: "passeport", name: "passeport.pdf", status: "verified" },
      { type: "educational_transcript", name: "notes.pdf", status: "rejected" },
      { type: "other", name: "lettre_motivation_v2.pdf", status: "pending" },
    ]);
    expect(result.rows.map((row) => row.state)).toEqual(["verified", "rejected", "received", "missing", "to_check"]);
    expect(result.counts).toMatchObject({ required: 4, requiredMissing: 0, requiredRejected: 1, received: 1, verified: 1 });
    expect(result.missingLabels).toEqual(["Relevés de notes — 3 dernières années"]);
    const empty = compareProgramDocuments(list, []);
    expect(empty.missingLabels).toHaveLength(4);
    expect(empty.rows.find((row) => row.kind === "other")?.state).toBe("missing");
  });
});

describe("pièces exigées : affichage", () => {
  it("fiche 360 : liste les pièces de chaque programme demandé et ce qu'il faut demander au candidat", () => {
    state.targets = [{
      key: "application:1", source: "application", target: "École A · Master B · Automne", hasList: true,
      ...compareProgramDocuments(list, [{ type: "passeport", name: "passeport.pdf", status: "verified" }]),
    }, { key: "admission_request:9", source: "admission_request", target: "École C · Licence D · Hiver", hasList: false, rows: [], counts: { required: 0, requiredMissing: 0, requiredRejected: 0, received: 0, verified: 0 }, missingLabels: [] }];
    render(<AdminCandidateProgramDocuments sessionToken="s" candidateRef="online_1" candidateId={3} />);
    const card = screen.getByTestId("program-documents-application:1");
    expect(within(card).getByText("2 pièce(s) obligatoire(s) à obtenir")).toBeTruthy();
    expect(within(card).getByText(/À demander au candidat/).parentElement?.textContent).toContain("Lettre de motivation");
    expect(within(screen.getByTestId("program-documents-admission_request:9")).getByText(/Aucune liste de pièces/)).toBeTruthy();
  });

  it("n'affiche rien quand la personne n'a demandé aucun programme", () => {
    render(<AdminCandidateProgramDocuments sessionToken="s" candidateRef="online_1" candidateId={0} />);
    expect(screen.queryByTestId("candidate360-program-documents")).toBeNull();
  });

  it("candidat : voit les pièces du programme dans la vitrine, dans sa demande et dans ses candidatures", () => {
    const docs = programDocumentsView(list);
    state.schools = [{ id: 1, name: "École A", countryName: "Pays", city: null, institutionType: "university", publicPrivate: null, agencyRelation: "partner", accreditationNote: null, programs: [{ id: 2, name: "Master B", level: "master", field: null, teachingLanguage: null, durationMonths: null, mode: "on_site", admissionNote: null, languageNote: null, requiredDocuments: docs, fees: [], intakes: [{ id: 3, label: "Automne", startDate: "2027-09-01", applicationsOpenAt: null, applicationDeadline: null, availability: "open", canApply: true }] }] }];
    state.mine = [{ id: 7, rank: 1, status: "agency_review", statusLabel: "En revue", next: "…", institutionName: "École Z", programName: "P", intakeLabel: "I", canWithdraw: false, documents: compareProgramDocuments(list, []).rows.map(({ proofs: _p, ...row }) => row) }];
    render(<StudyOpportunities countryCode="FR" countryName="France" />);
    expect(screen.getByTestId("program-required-documents").textContent).toContain("Relevés de notes — 3 dernières années");
    expect(screen.getByTestId("program-required-documents").textContent).toContain("(facultative)");
    expect(screen.getByTestId("study-application-documents-7").textContent).toContain("À fournir");
    fireEvent.click(screen.getByTestId("study-apply-3"));
    expect(screen.getByText("Pièces à préparer pour ce programme")).toBeTruthy();
  });

  it("le serveur ne montre jamais au candidat le nom des fichiers, et la table se crée sans migration manuelle", () => {
    const router = read("server/routers/studyCatalog.ts");
    expect(router).toContain("documents: comparison.rows.map(({ proofs: _proofs, ...item }) => item)");
    const store = read("server/services/studyProgramDocumentsStore.ts");
    expect(store).toContain("CREATE TABLE IF NOT EXISTS study_program_documents");
    expect(read("drizzle/0101_study_program_documents.sql")).toContain("CREATE TABLE IF NOT EXISTS study_program_documents");
  });
});
