/**
 * Téléchargement de la « Fiche synthèse candidat » par un recruteur depuis la CVthèque.
 *
 * Règles (décision 3M, décembre 2026) :
 * - la CVthèque reste anonyme ; la fiche synthèse (prénom + initiale, portrait si accord photo) n'est remise
 *   qu'après une autorisation explicite de 3M, organisation par organisation ;
 * - le candidat doit avoir accepté le partage anonymisé ET le partage de la fiche PDF ;
 * - la fiche ne contient jamais le téléphone ni l'e-mail du candidat : tout contact passe par 3M ;
 * - chaque téléchargement est tracé (qui, quand, langue) et le candidat en est prévenu.
 */

export const SUMMARY_ACCESS_STATUSES = ["pending", "approved", "rejected", "revoked"] as const;
export type SummaryAccessStatus = (typeof SUMMARY_ACCESS_STATUSES)[number];

export const SUMMARY_ACCESS_LABELS: Record<SummaryAccessStatus, { fr: string; employer: string }> = {
  pending: { fr: "En attente", employer: "Demande envoyée — en attente de validation par 3M" },
  approved: { fr: "Autorisée", employer: "Fiche synthèse autorisée par 3M" },
  rejected: { fr: "Refusée", employer: "Demande non retenue par 3M" },
  revoked: { fr: "Retirée", employer: "Accès à la fiche retiré par 3M" },
};

/** Transitions possibles d'une demande. Un refus ou un retrait peut être revu (nouvelle autorisation). */
const TRANSITIONS: Record<SummaryAccessStatus, SummaryAccessStatus[]> = {
  pending: ["approved", "rejected"],
  approved: ["revoked"],
  rejected: ["approved"],
  revoked: ["approved"],
};

export function canTransitionSummaryAccess(from: SummaryAccessStatus, to: SummaryAccessStatus): boolean {
  return TRANSITIONS[from]?.includes(to) ?? false;
}

/** Un recruteur peut (re)demander tant qu'aucune demande n'est en attente ou autorisée. */
export function canRequestSummaryAccess(current: SummaryAccessStatus | null | undefined): boolean {
  return !current || current === "rejected" || current === "revoked";
}

export type SummaryDownloadConditions = {
  requestStatus: SummaryAccessStatus | null | undefined;
  cvthequeVisible: boolean;
  placementConsentGranted: boolean;
  pdfShareConsent: boolean;
  summaryApproved: boolean;
  hasValidatedPdf: boolean;
};

/**
 * Le téléchargement n'est possible que si TOUT est réuni, au moment même du téléchargement :
 * un retrait du candidat (CVthèque, partage, PDF) ou une fiche à revalider coupe l'accès sans autre action de 3M.
 */
export function summaryDownloadBlocker(conditions: SummaryDownloadConditions): string | null {
  if (conditions.requestStatus !== "approved") return "La fiche synthèse n’est remise qu’après autorisation de 3M.";
  if (!conditions.cvthequeVisible || !conditions.placementConsentGranted) return "Ce profil n’est plus disponible.";
  if (!conditions.pdfShareConsent) return "Le candidat n’autorise pas actuellement la remise de sa fiche synthèse.";
  if (!conditions.summaryApproved || !conditions.hasValidatedPdf) return "La fiche synthèse est en cours de mise à jour par 3M.";
  return null;
}

/** Libellé lu par le candidat : jamais le nom de l'organisation (même règle que pour les présentations). */
export function candidateDownloadNotice(recipient: string, profileCode: string): { title: string; body: string } {
  return {
    title: "Votre fiche synthèse a été consultée par un recruteur",
    body: `Avec l’autorisation de 3M, ${recipient} a téléchargé votre fiche synthèse (réf. ${profileCode}) depuis la CVthèque. Vos coordonnées n’y figurent pas : toute prise de contact passe par 3M, qui vous informera de la suite.`,
  };
}
