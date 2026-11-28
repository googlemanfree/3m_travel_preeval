import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ADMIN_STAGE_SEQUENCE, adminStageDefinitionFor, resolveGuidedNextAdminAction } from "../shared/adminStageCatalog";
import { describeClientDossierPhase, processingDetailFor } from "../shared/clientDossierPhases";
import { buildProtocolTwoRichText } from "../shared/agreementProtocolCountryTemplates";
import { dossierStatusLabel } from "../shared/dossierStages";
import { describeSecondProtocolState, resolveSecondProtocolFormulas } from "../shared/secondAgreementProtocol";
import { isWorkProcedure, procedureClientMessage, procedureStatusVariant, procedureTimelineLabels } from "../shared/procedureVocabulary";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const WORK_WORDS = /employeur|partenaires?\b|recrutement|contrat|agences?\b/i;
const NON_WORK = ["Luxembourg · Études", "Canada · Tourisme / visite", "France · Regroupement familial", "Canada · Canada RP", "Canada · e-Visa / autorisation électronique"];
const WORK_STATUSES = ["soumis_agences", "en_cours_recrutement", "contrat_obtenu", "recherche_employeur", "validation_adem", "soumis"];

describe("statuts : jamais « recrutement », « contrat » ou « employeur » hors procédure travail", () => {
  it("Luxembourg · Études : candidatures et admission", () => {
    expect(dossierStatusLabel("soumis_agences", "Luxembourg · Études")).toBe("Candidatures transmises");
    expect(dossierStatusLabel("en_cours_recrutement", "Luxembourg · Études")).toBe("Candidatures en cours d'examen");
    expect(dossierStatusLabel("contrat_obtenu", "Luxembourg · Études")).toBe("Admission obtenue");
    expect(dossierStatusLabel("validation_adem", "Luxembourg · Études")).toBe("Validation de l'admission");
  });
  it("visiteur : demande déposée, jamais « soumis aux agences »", () => {
    expect(dossierStatusLabel("soumis_agences", "Canada · Tourisme / visite")).toBe("Demande déposée");
    expect(dossierStatusLabel("recherche_employeur", "Canada · Tourisme / visite")).toBe("Préparation de la demande");
  });
  it("travail : les libellés du placement restent", () => {
    expect(dossierStatusLabel("soumis_agences", "Luxembourg · Travail")).toBe("Soumis aux agences");
    expect(dossierStatusLabel("en_cours_recrutement", "Luxembourg · Travail")).toBe("Recrutement en cours");
    expect(dossierStatusLabel("contrat_obtenu")).toBe("Contrat obtenu");
  });
  it("aucun libellé de statut hors travail ne contient un mot du placement", () => {
    for (const procedure of NON_WORK) for (const status of WORK_STATUSES) {
      const fr = procedureStatusVariant(status, procedure, "fr");
      const en = procedureStatusVariant(status, procedure, "en");
      expect(fr, `${procedure} ${status}`).not.toBeNull();
      expect(`${fr} ${en}`, `${procedure} ${status}`).not.toMatch(WORK_WORDS);
    }
  });
  it("les statuts neutres ne changent pas", () => {
    expect(dossierStatusLabel("paye", "Luxembourg · Études")).toBe("Payé");
    expect(dossierStatusLabel("nouveau", "Luxembourg · Études")).toBe("Nouveau");
  });
});

describe("espace candidat : messages et frise de la procédure choisie", () => {
  it("message de chaque statut propre à la procédure, sans employeur ni contrat hors travail", () => {
    for (const procedure of NON_WORK) for (const status of ["soumis_agences", "en_cours_recrutement", "contrat_obtenu"]) {
      const message = procedureClientMessage(status, procedure);
      expect(message, `${procedure} ${status}`).toBeTruthy();
      expect(message, `${procedure} ${status}`).not.toMatch(WORK_WORDS);
    }
    expect(procedureClientMessage("contrat_obtenu", "Luxembourg · Études")).toContain("admission");
    expect(procedureClientMessage("soumis_agences", "Luxembourg · Travail")).toBeNull();
  });
  it("étapes « soumission » et « décision » de la frise nommées selon la procédure", () => {
    expect(procedureTimelineLabels("Luxembourg · Études")).toEqual({ submission: "Candidatures", decision: "Admission et décision" });
    expect(procedureTimelineLabels("Canada · Tourisme / visite").submission).toBe("Dépôt de la demande");
    expect(procedureTimelineLabels("Luxembourg · Travail").submission).toBe("Soumission");
  });
  it("phase « traitement » : établissements pour les études, autorité pour une visite, employeurs seulement pour le travail", () => {
    expect(processingDetailFor("Luxembourg · Études")).toContain("établissements");
    expect(processingDetailFor("Luxembourg · Études")).not.toMatch(/employeur/i);
    expect(processingDetailFor("Canada · Tourisme / visite")).toContain("autorité");
    expect(processingDetailFor("Canada · Tourisme / visite")).not.toMatch(WORK_WORDS);
    expect(processingDetailFor("Luxembourg · Travail")).toContain("employeurs");
    expect(describeClientDossierPhase("soumis_agences", "Luxembourg · Études").detail).toContain("établissements");
    expect(describeClientDossierPhase("paye", "Luxembourg · Études").detail).toBe(describeClientDossierPhase("paye").detail);
  });
  it("les outils du placement (profil sélectionnable, consentement, CVthèque, offres) ne s'affichent que pour le travail", () => {
    expect(isWorkProcedure("Luxembourg · Travail")).toBe(true);
    for (const procedure of NON_WORK) expect(isWorkProcedure(procedure)).toBe(false);
    const space = read("../client/src/pages/EvaluationSpace.tsx");
    expect(space).toContain("{workProcedure && (");
    expect(space).toMatch(/\{workProcedure && \(\s*<>\s*<SelectableProfileCard \/>\s*<PlacementConsentCard \/>/);
    expect(space).toContain("<DossierProgressTimeline procedure={procedureForUi}");
    expect(space).toContain("<ClientPhaseGuide procedure={procedureForUi}");
  });
});

describe("administration : étapes et outils de la procédure choisie", () => {
  it("étapes « Suivi & dépôt » et « Décision favorable » décrites sans employeur ni partenaire hors travail", () => {
    for (const kind of ["study", "visitor", "family", "residence", "evisa"] as const) for (const stage of ADMIN_STAGE_SEQUENCE) {
      const def = adminStageDefinitionFor(stage, kind);
      expect(`${def.label} ${def.detail} ${def.clientLabel} ${def.prerequisites.join(" ")}`, `${kind} ${stage}`).not.toMatch(/employeur|partenaires?\b|recrutement|contrat|placement/i);
    }
    expect(adminStageDefinitionFor("SUBMITTED", "study").label).toBe("Candidatures & admission");
    expect(adminStageDefinitionFor("APPROVED", "study").prerequisites.join(" ")).toContain("admission");
    expect(adminStageDefinitionFor("SUBMITTED", "work").label).toBe("Suivi partenaires & employeurs");
    expect(adminStageDefinitionFor("APPROVED", "work").prerequisites.join(" ")).toContain("Employeur / partenaire sélectionné");
  });
  it("la prochaine action guidée parle d'admission pour les études, d'employeur seulement pour le travail", () => {
    const study = resolveGuidedNextAdminAction({ currentStatus: "DOCUMENTS_CHECK", paymentConfirmed: true, protocolSigned: true, evaluationDelivered: true, documentsReady: true, checklistPercent: 100, visaType: "Études", procedureLabel: "Luxembourg · Études" });
    expect(`${study.buttonLabel} ${study.reason}`).not.toMatch(/employeur|partenaire/i);
    const work = resolveGuidedNextAdminAction({ currentStatus: "SUBMITTED", paymentConfirmed: true, protocolSigned: true, evaluationDelivered: true, documentsReady: true, checklistPercent: 100, visaType: "Travail", procedureLabel: "Luxembourg · Travail", employerSelected: false });
    expect(work.subStage).toBe("employer_placement");
  });
  it("le barème du Protocole N°02 (placement salarié, ex. Luxembourg) n'existe que pour le travail", () => {
    expect(resolveSecondProtocolFormulas("Luxembourg", "Études")).toBeNull();
    expect(resolveSecondProtocolFormulas("Luxembourg", "Tourisme / visite")).toBeNull();
    expect(resolveSecondProtocolFormulas("Luxembourg", "Travail")).not.toBeNull();
    const study = describeSecondProtocolState({ destination: "Luxembourg", visaType: "Études", paymentConfirmed: true, protocolOneSigned: true, secondProtocolReady: true });
    expect(study.formulas).toBeNull();
    expect(study.blockers.join(" ")).toContain("Établissement d’accueil");
    expect(study.blockers.join(" ")).not.toContain("Employeur");
    const text = buildProtocolTwoRichText({ clientNomComplet: "A", dossierRef: "3M-1", employeurNom: "X", posteRetenu: "Y", systemTimestamp: "t", clientIpAddress: "-", dateDuJour: "d" }, "Luxembourg", "Études");
    expect(text).not.toMatch(/FORMULE 1/);
  });
  it("fiche 360° : bureau d'offres Luxembourg et synthèse de placement réservés au travail ; libellés de statut avec la procédure", () => {
    const workspace = read("../client/src/components/Candidate360Workspace.tsx");
    expect(workspace).toContain("{workProcedure && isLuxembourgDestination(");
    expect(workspace).toContain("{workProcedure && (data as any)?.placementSummary && (");
    const router = read("./routers/adminCandidateManagement.ts");
    expect(router).toContain("dossierStatusLabel(application.dossierStatus, [application.destination, application.visaType]");
    expect(router).toContain("dossierStatusLabel(dossier.status, [dossier.destination, dossier.visaType]");
    expect(read("./services/candidateListQuery.ts")).toContain("dossierStatusLabel(status, `${String(row.destination)} · ${String(row.visa)}`)");
    expect(read("../client/src/pages/AdminDashboard.tsx")).toContain("adminStageDefinitionFor(key,");
  });
});
