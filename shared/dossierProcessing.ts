/**
 * « Envoyer mon dossier en traitement » : le candidat remet son dossier à l'équipe quand il l'estime prêt, puis suit où il en est.
 * Un seul envoi ouvert à la fois. Des pièces manquantes n'empêchent pas l'envoi : elles sont signalées des deux côtés.
 */
export const PROCESSING_STATUSES = ["submitted", "in_review", "needs_info", "completed"] as const;
export type ProcessingStatus = (typeof PROCESSING_STATUSES)[number];

export const PROCESSING_LABELS: Record<ProcessingStatus, string> = {
  submitted: "Envoyé à l'équipe",
  in_review: "Pris en charge",
  needs_info: "Complément attendu de votre part",
  completed: "Contrôle terminé",
};

export const PROCESSING_TRANSITIONS: Record<ProcessingStatus, readonly ProcessingStatus[]> = {
  submitted: ["in_review", "needs_info"],
  in_review: ["needs_info", "completed"],
  needs_info: ["in_review", "completed"],
  completed: ["in_review"],
};

/** Demander un complément ou conclure engage le candidat : il doit pouvoir lire quoi faire ou ce que l'équipe a décidé. */
export function processingTransitionProblem(from: ProcessingStatus, to: ProcessingStatus, note: string): string | null {
  if (!PROCESSING_TRANSITIONS[from].includes(to)) return `Un dossier « ${PROCESSING_LABELS[from]} » ne peut pas passer à « ${PROCESSING_LABELS[to]} ».`;
  if ((to === "needs_info" || to === "completed") && note.trim().length < 10) return to === "needs_info" ? "Précisez au candidat ce qu'il doit compléter (10 caractères minimum)." : "Expliquez au candidat le résultat du contrôle et la suite (10 caractères minimum).";
  return null;
}

/** Trois étapes affichées au candidat ; un complément demandé reste à l'étape « Contrôle », en attente de lui. */
export const PROCESSING_STEPS = ["Envoyé", "Contrôle par l'équipe", "Résultat"] as const;
export const processingStepIndex = (status: ProcessingStatus): number => (status === "submitted" ? 0 : status === "completed" ? 2 : 1);

export const PROCESSING_LIMITS = { message: 2000, note: 2000, missingLabels: 40 } as const;
