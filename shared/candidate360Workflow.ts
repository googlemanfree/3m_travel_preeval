/**
 * Étapes de pilotage de la fiche 360 (table `cases.currentStatus`).
 *
 * Incohérence corrigée : à la création du dossier opérationnel, `currentStatus` reçoit le statut BRUT du dossier source
 * (« en_attente_documents », « documents_requis », « paye »…), alors que la fiche 360 ne connaît que ses propres étapes
 * (« documents_review », « processing »…). Résultat : badge en code brut, barre d'avancement bloquée à 8 %, liste « Étape de
 * traitement » vide, action suivante générique, et enregistrement refusé. Toute lecture passe désormais par
 * `toCandidate360WorkflowStatus`, qui ramène un statut brut à l'étape équivalente (sans rien réécrire en base).
 */

export const CANDIDATE360_WORKFLOW_STATUSES = ["new", "qualifying", "waiting_customer", "documents_review", "payment_review", "processing", "submitted", "completed", "closed", "rejected"] as const;
export type Candidate360WorkflowStatus = (typeof CANDIDATE360_WORKFLOW_STATUSES)[number];

export const CANDIDATE360_WORKFLOW_LABELS: Record<Candidate360WorkflowStatus, string> = {
  new: "Nouveau",
  qualifying: "À qualifier",
  waiting_customer: "En attente du client",
  documents_review: "Documents à vérifier",
  payment_review: "Paiement à valider",
  processing: "En traitement",
  submitted: "Soumis",
  completed: "Terminé",
  closed: "Clôturé",
  rejected: "Refusé",
};

/** Statuts bruts des dossiers en ligne, des dossiers agence et des comptes candidats → étape de pilotage équivalente. */
const LEGACY_TO_WORKFLOW: Record<string, Candidate360WorkflowStatus> = {
  nouveau: "new",
  en_evaluation: "qualifying",
  evaluation: "qualifying",
  evaluation_complete: "qualifying",
  bilan_envoye: "qualifying",
  en_attente_paiement: "payment_review",
  en_attente: "payment_review",
  paye: "documents_review",
  en_attente_documents: "documents_review",
  documents_requis: "documents_review",
  documents: "documents_review",
  documents_recus: "documents_review",
  en_cours: "processing",
  traitement: "processing",
  en_cours_recrutement: "processing",
  recherche_employeur: "processing",
  validation_adem: "processing",
  contrat_obtenu: "processing",
  soumis_agences: "submitted",
  soumis: "submitted",
  visa_approuve: "completed",
  approuve: "completed",
  refuse: "rejected",
};

export function isCandidate360WorkflowStatus(value: unknown): value is Candidate360WorkflowStatus {
  return typeof value === "string" && (CANDIDATE360_WORKFLOW_STATUSES as readonly string[]).includes(value);
}

/** Étape de pilotage d'un statut quelconque ; un statut inconnu ou vide revient à « Nouveau ». */
export function toCandidate360WorkflowStatus(raw: string | null | undefined): Candidate360WorkflowStatus {
  const value = String(raw ?? "").trim();
  if (isCandidate360WorkflowStatus(value)) return value;
  return LEGACY_TO_WORKFLOW[value] ?? "new";
}

export function candidate360WorkflowLabel(raw: string | null | undefined): string {
  return CANDIDATE360_WORKFLOW_LABELS[toCandidate360WorkflowStatus(raw)];
}
