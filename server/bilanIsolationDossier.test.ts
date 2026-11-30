import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { cvOwnerVerdict } from "../shared/cvOwner";
import { buildDossierCockpit } from "../shared/dossierCockpit";
import { bilanIdentityError } from "./services/bilanIdentityGuard";
import { canAutoDeliverEvaluation } from "./scheduled/evaluationBilanJob";

const read = (path: string) => readFileSync(resolve(__dirname, "..", path), "utf8");
const BILAN_TEMNANG = "<p>BILAN PRÉLIMINAIRE PROFESSIONNEL<br>CLIENT : Monsieur TEMNANG ISSA CLOVIS.<br>PROFIL : Ingénieur de génie civil.<br>Monsieur,<br>Votre CV présente un profil technique et managérial intéressant en construction civile et industrielle.</p>";
const app = (fullName: string, bilanHtml: string | null) => ({ fullName, dossierNumber: "COMPTE-6390001", destination: "luxembourg", visaType: "travail", paymentAmount: null, scoringDetails: JSON.stringify({ adminDraft: bilanHtml ? { bilanHtml } : {} }) });

describe("isolation des bilans entre dossiers · garde serveur", () => {
  it("refuse tout envoi dont le bilan désigne un autre client (cas signalé)", () => {
    const error = bilanIdentityError(app("Djizo djizo Laurette jenny", BILAN_TEMNANG));
    expect(error).toMatch(/Envoi bloqué/);
    expect(error).toContain("TEMNANG ISSA CLOVIS");
  });
  it("laisse passer le bilan du bon candidat, un dossier sans bilan libre et des données illisibles", () => {
    expect(bilanIdentityError(app("Issa Clovis Temnang", BILAN_TEMNANG))).toBeNull();
    expect(bilanIdentityError(app("Awa Ndiaye", null))).toBeNull();
    expect(bilanIdentityError({ ...app("Awa Ndiaye", null), scoringDetails: "pas du json" })).toBeNull();
  });
  it("une alerte de nom levée par un conseiller (motif écrit) ne vaut que pour CE nom : un autre nom ajouté ensuite re-bloque", () => {
    const withOverride = (html: string, foreignName = "TEMNANG ISSA CLOVIS") => ({ ...app("Djizo Laurette", null), scoringDetails: JSON.stringify({ adminDraft: { bilanHtml: html, identityOverride: { reason: "Le nom du dossier est erroné", foreignName } } }) });
    expect(bilanIdentityError(withOverride(BILAN_TEMNANG))).toBeNull();
    expect(bilanIdentityError(withOverride(BILAN_TEMNANG.replace("TEMNANG ISSA CLOVIS", "AUTRE PERSONNE")))).toMatch(/Envoi bloqué/);
    expect(bilanIdentityError({ ...app("Djizo Laurette", null), scoringDetails: JSON.stringify({ adminDraft: { bilanHtml: BILAN_TEMNANG, identityOverride: { foreignName: "TEMNANG ISSA CLOVIS" } } }) })).toMatch(/Envoi bloqué/);
  });
  it("l'envoi planifié automatique ne part jamais avec le bilan d'un autre client", () => {
    const base = { dossierStatus: "en_evaluation", evaluationDeliveryStatus: "scheduled", evaluationScheduledAt: new Date(Date.now() - 3_600_000), createdAt: new Date(Date.now() - 9 * 86_400_000), evaluationRequiresSecondApproval: false, evaluationApprovalStatus: "not_required" };
    const draft = (name: string) => JSON.stringify({ adminDraft: { advisorValidated: true, bilanHtml: BILAN_TEMNANG.replace("TEMNANG ISSA CLOVIS", name) } });
    expect(canAutoDeliverEvaluation({ ...base, ...app("Issa Clovis Temnang", null), scoringDetails: draft("TEMNANG ISSA CLOVIS") } as never)).toBe(true);
    expect(canAutoDeliverEvaluation({ ...base, ...app("Djizo Laurette", null), scoringDetails: draft("TEMNANG ISSA CLOVIS") } as never)).toBe(false);
  });
  it("la garde est appelée à l'envoi, à la programmation et à l'envoi automatique", () => {
    const router = read("server/routers/unifiedRequests.ts");
    expect((router.match(/bilanIdentityError\(application\)/g) ?? []).length).toBe(2);
    expect(read("server/scheduled/evaluationBilanJob.ts")).toContain("!bilanIdentityError(application as never)");
  });
});

describe("isolation des bilans entre dossiers · éditeur", () => {
  const editor = read("client/src/components/EvaluationDeliveryEditor.tsx");
  it("un éditeur NEUF par dossier : la série d'évaluation ne laisse rien du candidat précédent", () => {
    expect(editor).toContain("<EvaluationDeliveryEditorForRecord key={`${props.sourceType ?? \"application\"}:${props.sourceRecordId}`} {...props} />");
    expect(editor).toContain("export function EvaluationDeliveryEditor(props: Props)");
  });
  it("la copie locale est liée au type de dossier ET au nom du candidat, et n'est jamais restaurée chez un autre", () => {
    expect(editor).toContain("const backupKey = `bilan-draft:${sourceType}:${sourceRecordId}`;");
    expect(editor).toContain("name: backupOwnerName.current");
    expect(editor).toContain("saved.name !== owner");
    expect(editor).not.toContain('"bilan-draft:" + sourceRecordId');
  });
});

describe("CV au nom d'une autre personne", () => {
  const body = "Ingénieur de génie civil. Expérience professionnelle : conduite de travaux, calcul de structures, suivi de chantiers à Ebolowa et Yaoundé. Formation : diplôme d'ingénieur. Langues : français, anglais. Compétences : AutoCAD, gestion d'équipe.";
  it("détecte le nom en tête du CV et le compare au dossier", () => {
    expect(cvOwnerVerdict(`TEMNANG ISSA CLOVIS\n${body}`, "Djizo djizo Laurette jenny")).toEqual({ status: "mismatch", headerName: "TEMNANG ISSA CLOVIS" });
    expect(cvOwnerVerdict(`CURRICULUM VITAE\nDjizo Laurette Jenny\n${body}`, "Djizo djizo Laurette jenny").status).toBe("match");
    expect(cvOwnerVerdict(`CURRICULUM VITAE\nINGENIEUR GENIE CIVIL\n${body}`, "Awa Ndiaye").status).toBe("unknown");
    expect(cvOwnerVerdict("trop court", "Awa Ndiaye").status).toBe("unreadable");
  });
  it("le cockpit signale le CV d'un autre nom et se tait quand le CV n'est pas lu", () => {
    const input = { evaluationConfirmed: true, paymentConfirmed: true, protocolSigned: true, checklist: null, pendingDocuments: 0, guided: null, sla: null };
    expect(buildDossierCockpit({ ...input, cvOwner: { status: "mismatch", headerName: "TEMNANG ISSA CLOVIS" } }).items.find((item) => item.key === "cv_owner")).toMatchObject({ state: "blocked", tab: "documents" });
    expect(buildDossierCockpit({ ...input, cvOwner: { status: "match", headerName: null } }).items.find((item) => item.key === "cv_owner")?.state).toBe("ok");
    expect(buildDossierCockpit({ ...input, cvOwner: { status: "no_consent", headerName: null } }).items.some((item) => item.key === "cv_owner")).toBe(false);
  });
  it("la lecture du CV exige le consentement du candidat et ne conserve que le verdict", () => {
    const service = read("server/services/cvOwnerCheck.ts");
    expect(service).toContain("cvAnalysisConsented");
    expect(service).toContain('"no_consent"');
    expect(service).not.toMatch(/writeDraftSetting\(db, key, JSON\.stringify\(\{[^}]*text/);
    expect(read("client/src/components/EvaluationDeliveryEditor.tsx")).toContain('data-testid="bilan-cv-owner-confirm"');
  });
});
