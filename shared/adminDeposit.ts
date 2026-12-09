/**
 * Pièces déposées par l'administration (conseiller, agence) pour un candidat : elles sont validées d'office (c'est l'agence elle-même
 * qui les remet ou les scanne, il n'y a rien à vérifier) et restent visibles du client. Ce module regroupe la règle pour que l'écran,
 * l'espace client et les synchronisations la lisent de la même façon, y compris pour les pièces déposées avant cette règle.
 */

/** Texte écrit dans `correctionComment` par le dépôt administrateur (candidateFiles n'a pas de colonne « source »). */
export const ADMIN_DEPOSIT_COMMENT = "Document déposé par l’administration";
export const ADMIN_RECEIPT_COMMENT = "Décharge automatique du document remis en main propre";
export const ADMIN_AUTO_VALIDATION_NOTE = "Validé automatiquement : pièce déposée par l’administration.";

const ADMIN_EXTRACTED_SOURCES = new Set(["admin_ai_suggestion", "agency_handover_receipt"]);

type CandidateFileLike = { correctionComment?: string | null; extractedData?: unknown };

/** Vrai si la pièce du candidat a été déposée par l'administration (texte du dépôt, ou source relevée dans les données extraites). */
export function isAdminDepositedCandidateFile(file: CandidateFileLike): boolean {
  const comment = String(file.correctionComment ?? "").trim();
  if (comment.startsWith(ADMIN_DEPOSIT_COMMENT) || comment.startsWith(ADMIN_RECEIPT_COMMENT)) return true;
  const raw = file.extractedData;
  if (!raw) return false;
  try {
    const data = typeof raw === "string" ? JSON.parse(raw) : raw;
    return ADMIN_EXTRACTED_SOURCES.has(String((data as { source?: unknown })?.source ?? ""));
  } catch {
    return false;
  }
}

/** Pièce de dossier d'agence remise ou scannée par l'agence (et non déposée par le candidat). */
export const isAgencyDepositedSource = (source: string | null | undefined): boolean => source === "admin_upload" || source === "agency_scan";

/** Statut effectif : une pièce déposée par l'administration est validée sauf si un conseiller l'a refusée. */
export function effectiveDepositStatus<T extends string>(status: T | null | undefined, depositedByAdmin: boolean, verified: T): T | null | undefined {
  if (!depositedByAdmin) return status;
  return String(status ?? "").toLowerCase() === "rejected" ? status : verified;
}
