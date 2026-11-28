/**
 * Catalogue des 5 étapes admin Kanban — libellés, détails et phase client correspondante.
 * Source unique pour le sélecteur de statut et la « prochaine action utile ».
 */

import type { AdminOperationalStage } from "./adminProcedureJourney";
import type { ClientDossierPhase } from "./clientDossierPhases";
import { detectAdminProcedureKind, type AdminProcedureKind } from "./adminDynamicPilotage";
import { buildApprovalPrerequisitesChecklist, type ApprovalChecklist } from "./approvalChecklist";

export type AdminStageDefinition = {
  stage: AdminOperationalStage;
  /** Libellé court dans le sélecteur / Kanban. */
  label: string;
  /** Sous-titre métier (ce que l’admin doit avoir fait). */
  detail: string;
  /** Ce que le client verra après validation de cette étape. */
  clientPhase: ClientDossierPhase;
  clientLabel: string;
  /** Prérequis affichés dans l’UI avant validation. */
  prerequisites: string[];
};

export const ADMIN_STAGE_CATALOG: Record<AdminOperationalStage, AdminStageDefinition> = {
  PENDING_48H: {
    stage: "PENDING_48H",
    label: "Évaluation",
    detail: "Qualifier le profil, préparer ou valider le bilan d’évaluation.",
    clientPhase: "evaluation",
    clientLabel: "Évaluation en cours",
    prerequisites: ["Identité et projet vérifiés", "Bilan en préparation ou déjà remis"],
  },
  PUBLISHED: {
    stage: "PUBLISHED",
    label: "Ouverture (bilan & paiement)",
    detail: "Bilan remis au candidat ; paiement d’ouverture et protocole N°01 à suivre.",
    clientPhase: "opening",
    clientLabel: "Ouverture du dossier",
    prerequisites: ["Bilan d’évaluation remis", "Paiement d’ouverture confirmé avant documents"],
  },
  DOCUMENTS_CHECK: {
    stage: "DOCUMENTS_CHECK",
    label: "Documents",
    detail: "Collecte et contrôle des pièces de la procédure (pays / visa).",
    clientPhase: "documents",
    clientLabel: "Documents à compléter",
    prerequisites: ["Paiement confirmé", "Protocole N°01 signé", "Bilan confirmé par le candidat"],
  },
  SUBMITTED: {
    stage: "SUBMITTED",
    label: "Suivi & dépôt",
    detail: "Dossier transmis ; suivi des retours selon la procédure (précisez la procédure pour voir les étapes adaptées).",
    clientPhase: "processing",
    clientLabel: "Traitement en cours",
    prerequisites: ["Pièces essentielles reçues ou validées", "Checklist procédure ≥ 80 %"],
  },
  APPROVED: {
    stage: "APPROVED",
    label: "Décision favorable",
    detail: "Clôture positive uniquement quand les prérequis de la procédure sont remplis.",
    clientPhase: "approved",
    clientLabel: "Décision favorable",
    prerequisites: ["Parcours soumis / suivi abouti", "Prérequis de la procédure remplis", "Protocole N°02 signé s’il a été proposé"],
  },
};

/**
 * Variantes des étapes « Suivi & dépôt » et « Décision favorable » selon la procédure : employeur et partenaires pour le travail,
 * établissements et admission pour les études, autorité et décision pour une visite, un regroupement familial, une résidence ou un e-Visa.
 */
const STAGE_VARIANTS: Partial<Record<AdminProcedureKind, Partial<Record<AdminOperationalStage, Partial<AdminStageDefinition>>>>> = {
  work: {
    SUBMITTED: { label: "Suivi partenaires & employeurs", detail: "Profil transmis aux employeurs et agences partenaires ; suivi de leurs retours.", clientLabel: "Profil transmis aux partenaires" },
    APPROVED: { detail: "Clôture positive uniquement quand l’employeur / partenaire est sélectionné et les prérequis remplis.", prerequisites: ["Parcours soumis / suivi abouti", "Employeur / partenaire sélectionné", "Protocole N°02 signé s’il a été proposé"] },
  },
  study: {
    SUBMITTED: { label: "Candidatures & admission", detail: "Candidatures transmises aux établissements ; suivi des réponses d’admission.", clientLabel: "Candidatures transmises" },
    APPROVED: { detail: "Clôture positive quand l’admission (ou équivalent) est obtenue et la suite préparée.", prerequisites: ["Candidatures suivies jusqu’à la réponse", "Lettre d’admission ou équivalent obtenue", "Protocole N°02 signé s’il a été proposé"] },
  },
  visitor: {
    SUBMITTED: { label: "Dépôt & décision", detail: "Demande déposée auprès de l’autorité compétente ; suivi de la décision.", clientLabel: "Demande déposée" },
    APPROVED: { detail: "Clôture positive quand la décision favorable de l’autorité est enregistrée.", prerequisites: ["Demande déposée et suivie", "Décision favorable de l’autorité enregistrée"] },
  },
  family: {
    SUBMITTED: { label: "Dépôt & décision", detail: "Dossier de regroupement déposé ; suivi de la décision de l’autorité.", clientLabel: "Dossier déposé" },
    APPROVED: { detail: "Clôture positive quand la décision favorable de l’autorité est enregistrée.", prerequisites: ["Dossier déposé et suivi", "Décision favorable de l’autorité enregistrée"] },
  },
  residence: {
    SUBMITTED: { label: "Profil, invitation & décision", detail: "Profil ou demande transmis ; suivi de l’invitation ou de la décision de l’autorité.", clientLabel: "Profil ou demande transmis" },
    APPROVED: { detail: "Clôture positive quand l’invitation puis la décision favorable de l’autorité sont enregistrées.", prerequisites: ["Profil ou demande suivi", "Invitation ou décision favorable enregistrée", "Protocole N°02 signé s’il a été proposé"] },
  },
  evisa: {
    SUBMITTED: { label: "Demande en ligne", detail: "Demande d’e-Visa déposée sur le portail officiel ; suivi de la réponse.", clientLabel: "Demande en ligne déposée" },
    APPROVED: { detail: "Clôture positive quand l’autorisation électronique est reçue et transmise au candidat.", prerequisites: ["Demande déposée et suivie", "Autorisation électronique reçue"] },
  },
};

/** Définition d'une étape admin pour la procédure du dossier (libellés propres à la procédure, jamais « employeur » hors travail). */
export function adminStageDefinitionFor(stage: AdminOperationalStage, kind: AdminProcedureKind | null | undefined): AdminStageDefinition {
  const base = ADMIN_STAGE_CATALOG[stage];
  const variant = kind ? STAGE_VARIANTS[kind]?.[stage] : undefined;
  return variant ? { ...base, ...variant } : base;
}

export const ADMIN_STAGE_SEQUENCE: AdminOperationalStage[] = [
  "PENDING_48H",
  "PUBLISHED",
  "DOCUMENTS_CHECK",
  "SUBMITTED",
  "APPROVED",
];

export function adminStageLabel(stage: string | null | undefined): string {
  const key = String(stage ?? "") as AdminOperationalStage;
  return ADMIN_STAGE_CATALOG[key]?.label ?? String(stage ?? "");
}

export function adminStageDetail(stage: string | null | undefined): string {
  const key = String(stage ?? "") as AdminOperationalStage;
  return ADMIN_STAGE_CATALOG[key]?.detail ?? "";
}

export function getNextAdminStage(status?: string | null): AdminOperationalStage | null {
  const currentIndex = ADMIN_STAGE_SEQUENCE.indexOf(status as AdminOperationalStage);
  if (currentIndex < 0) return "PENDING_48H";
  return ADMIN_STAGE_SEQUENCE[currentIndex + 1] ?? null;
}

export function getPreviousAdminStage(status?: string | null): AdminOperationalStage | null {
  const currentIndex = ADMIN_STAGE_SEQUENCE.indexOf(status as AdminOperationalStage);
  if (currentIndex <= 0) return null;
  return ADMIN_STAGE_SEQUENCE[currentIndex - 1] ?? null;
}

export type GuidedNextAction = {
  /** true = on peut appeler updateCandidateStatus avec nextStage */
  canAdvance: boolean;
  nextStage: AdminOperationalStage | null;
  /** Sous-étape métier affichée sans changer le statut Kanban stocké. */
  subStage: "none" | "employer_placement" | "awaiting_protocol_two";
  /** Libellé du bouton principal */
  buttonLabel: string;
  /** Explication sous le bouton */
  reason: string;
  /** Onglet 360° à ouvrir si l’action n’est pas un simple avancement de statut */
  focusTab?: "overview" | "evaluation" | "documents" | "payments" | "messages";
  code: "advance" | "payment" | "employer_selection" | "protocol_two" | "documents" | "done";
  /** Checklist avant décision favorable (lecture seule). */
  approvalChecklist: ApprovalChecklist | null;
};

/**
 * Prochaine action guidée cohérente : n’affiche jamais « Visa / Décision favorable »
 * tant que la sélection employeur manque sur une procédure travail.
 * Ne réécrit aucun statut de dossier actif.
 */
export function resolveGuidedNextAdminAction(input: {
  currentStatus?: string | null;
  paymentConfirmed?: boolean;
  protocolSigned?: boolean;
  evaluationDelivered?: boolean;
  documentsReady?: boolean;
  checklistPercent?: number | null;
  procedureKind?: AdminProcedureKind | null;
  visaType?: string | null;
  procedureLabel?: string | null;
  employerSelected?: boolean;
  secondProtocolReady?: boolean;
  secondProtocolSigned?: boolean;
}): GuidedNextAction {
  const kind = input.procedureKind ?? detectAdminProcedureKind(input.visaType, input.procedureLabel);
  const nextStage = getNextAdminStage(input.currentStatus);
  const approvalChecklist = nextStage === "APPROVED" || input.currentStatus === "SUBMITTED"
    ? buildApprovalPrerequisitesChecklist({
      paymentConfirmed: input.paymentConfirmed,
      protocolSigned: input.protocolSigned,
      evaluationDelivered: input.evaluationDelivered,
      documentsReady: input.documentsReady,
      checklistPercent: input.checklistPercent,
      procedureKind: kind,
      employerSelected: input.employerSelected,
      secondProtocolReady: input.secondProtocolReady,
      secondProtocolSigned: input.secondProtocolSigned,
    })
    : null;

  if (!input.paymentConfirmed) {
    return {
      canAdvance: false,
      nextStage,
      subStage: "none",
      buttonLabel: "Valider d’abord le paiement",
      reason: "Le paiement d’ouverture doit être confirmé avant d’avancer les étapes.",
      focusTab: "payments",
      code: "payment",
      approvalChecklist,
    };
  }

  if (!nextStage) {
    return {
      canAdvance: false,
      nextStage: null,
      subStage: "none",
      buttonLabel: "Parcours à jour",
      reason: "Aucune étape Kanban suivante pour ce dossier.",
      code: "done",
      approvalChecklist,
    };
  }

  // Sous-étape Placement (affichage seul) tant que le Kanban est SUBMITTED et l’employeur manque.
  if (
    (input.currentStatus === "SUBMITTED" || nextStage === "APPROVED")
    && kind === "work"
    && !input.employerSelected
  ) {
    return {
      canAdvance: false,
      nextStage,
      subStage: "employer_placement",
      buttonLabel: "Sous-étape : enregistrer l’employeur / partenaire",
      reason: "Placement / employeur — étape intermédiaire sans modifier le statut Kanban du dossier actif. Enregistrez la sélection puis reprenez.",
      focusTab: "evaluation",
      code: "employer_selection",
      approvalChecklist,
    };
  }

  if (nextStage === "APPROVED" && input.secondProtocolReady && !input.secondProtocolSigned) {
    return {
      canAdvance: false,
      nextStage,
      subStage: "awaiting_protocol_two",
      buttonLabel: "Attendre la signature du Protocole N°02",
      reason: "Le Protocole N°02 a été proposé : le candidat doit le signer avant la décision favorable.",
      focusTab: "evaluation",
      code: "protocol_two",
      approvalChecklist,
    };
  }

  if (nextStage === "APPROVED" && approvalChecklist && !approvalChecklist.ready) {
    return {
      canAdvance: false,
      nextStage,
      subStage: kind === "work" ? "employer_placement" : "none",
      buttonLabel: "Compléter les prérequis avant décision",
      reason: `Manque : ${approvalChecklist.missingRequired.join(" · ")}.`,
      focusTab: "overview",
      code: "documents",
      approvalChecklist,
    };
  }

  const def = adminStageDefinitionFor(nextStage, kind);
  return {
    canAdvance: true,
    nextStage,
    subStage: "none",
    buttonLabel: `Étape suivante : ${def.label}`,
    reason: `${def.detail} Côté client : « ${def.clientLabel} ».`,
    code: "advance",
    approvalChecklist,
  };
}
