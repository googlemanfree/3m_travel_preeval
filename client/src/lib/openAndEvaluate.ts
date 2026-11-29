/**
 * « Ouvrir le dossier et commencer l'évaluation » depuis une liste : lien direct vers la fiche 360° avec l'éditeur d'évaluation ouvert.
 * Références de dossier : online_<n> (dossier en ligne), agency_<n> (dossier agence), account_<n> (compte sans dossier) ;
 * evaluation_<n> (évaluation reçue sans compte) se traite dans le tableau des évaluations.
 */

const DOSSIER_REF = /^(online|agency|account)_\d+$/;
const EVALUATION_REF = /^evaluation_\d+$/;

export function openAndEvaluateUrl(candidateId: string | number | null | undefined): string | null {
  const ref = String(candidateId ?? "");
  if (DOSSIER_REF.test(ref)) return `/admin?open=${ref}&evaluation=1`;
  if (EVALUATION_REF.test(ref)) return `/admin/ai-evaluations?q=${encodeURIComponent(ref)}`;
  return null;
}

/** Lecture de ?open=<référence>&evaluation=1 dans l'adresse de l'administration (null si absent ou invalide). */
export function parseOpenRequest(search: string): { candidateId: string; evaluation: boolean; review: boolean } | null {
  const params = new URLSearchParams(search);
  const candidateId = params.get("open") ?? "";
  if (!DOSSIER_REF.test(candidateId)) return null;
  return { candidateId, evaluation: params.get("evaluation") === "1", review: params.get("review") === "1" };
}

/** Contrôle des pièces en série : fiche 360° ouverte sur l'onglet des documents, avec la barre « dossier suivant ». */
export function reviewSeriesUrl(candidateId: string | null | undefined): string | null {
  const ref = String(candidateId ?? "");
  return DOSSIER_REF.test(ref) ? `/admin?open=${ref}&review=1` : null;
}
