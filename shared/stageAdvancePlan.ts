/**
 * Faire avancer plusieurs dossiers d'un coup : le plan est lu dans la même « prochaine étape guidée » que la fiche du dossier
 * (aucune règle n'est dupliquée ici). La décision favorable reste dossier par dossier.
 */
import { ADMIN_STAGE_CATALOG } from "./adminStageCatalog";

export const BATCH_ADVANCE_MAX = 25;
export const ADVANCE_TARGETS = ["PENDING_48H", "PUBLISHED", "DOCUMENTS_CHECK", "SUBMITTED"] as const;
export type AdvanceTarget = (typeof ADVANCE_TARGETS)[number];

/** Réponse de la fiche complète (getCandidate360) : seule « stageCoherence » est lue. */
export type AdvanceDetails = {
  stageCoherence?: { adminStatus?: string | null; guided?: { canAdvance?: boolean; nextStage?: string | null; reason?: string | null } | null } | null;
} | null | undefined;

export type AdvanceLine = { ref: string; fullName: string; reference: string; from: string | null; to: AdvanceTarget | null; canAdvance: boolean; reason: string };

const stageLabel = (stage: string | null | undefined) => (stage && stage in ADMIN_STAGE_CATALOG ? ADMIN_STAGE_CATALOG[stage as keyof typeof ADMIN_STAGE_CATALOG].label : stage ?? "—");
export const advanceStageLabel = stageLabel;

export function planStageAdvance(ref: string, details: AdvanceDetails, failure?: string, info?: { fullName?: string | null; reference?: string | null }): AdvanceLine {
  const fullName = info?.fullName?.trim() || ref;
  const reference = info?.reference?.trim() || ref;
  const base = { ref, fullName, reference, from: details?.stageCoherence?.adminStatus ?? null };
  if (!/^(online|agency)_\d+$/.test(ref)) return { ...base, to: null, canAdvance: false, reason: "Seuls les dossiers ouverts (en ligne ou agence) avancent par étape." };
  if (failure || !details) return { ...base, to: null, canAdvance: false, reason: failure || "Fiche illisible : réessayez." };
  const guided = details.stageCoherence?.guided;
  // Sans le calcul des prérequis (fiche incomplète), on n'avance jamais « à l'aveugle ».
  if (!guided) return { ...base, to: null, canAdvance: false, reason: "Prérequis non calculables pour ce dossier : ouvrez sa fiche pour l’avancer." };
  const next = guided?.nextStage ?? null;
  if (!guided?.canAdvance || !next) return { ...base, to: null, canAdvance: false, reason: guided?.reason?.trim() || "Aucune étape suivante possible." };
  if (!(ADVANCE_TARGETS as readonly string[]).includes(next)) return { ...base, to: null, canAdvance: false, reason: "La décision favorable se valide dossier par dossier." };
  return { ...base, to: next as AdvanceTarget, canAdvance: true, reason: `${stageLabel(base.from)} → ${stageLabel(next)}` };
}
