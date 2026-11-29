/**
 * Délai de traitement d'un dossier dans la liste : depuis son dernier mouvement, par rapport au délai indicatif de son étape.
 * Les délais reprennent ceux du parcours (ADMIN_STAGE_SLA_DAYS) : ce sont des repères internes de l'agence, jamais des délais officiels.
 */
import type { DossierStage } from "./dossierStages";

export const STAGE_TARGET_DAYS: Partial<Record<DossierStage, number>> = { nouveau: 2, evaluation: 2, paiement: 5, documents: 10, traitement: 21 };
const DAY_MS = 86_400_000;

export type ProcessingDelay = { tone: "ok" | "soon" | "late" | "none"; daysIn: number; targetDays: number | null; daysLate: number; label: string };

export function processingDelay(input: { stage: DossierStage | string; source?: string; lastMovementAt: Date | string | null | undefined; now?: Date }): ProcessingDelay {
  const target = STAGE_TARGET_DAYS[input.stage as DossierStage] ?? null;
  const last = input.lastMovementAt ? new Date(input.lastMovementAt) : null;
  // Un compte sans dossier n'a pas de délai de traitement ; un dossier décidé non plus.
  if (target === null || input.source === "compte" || !last || Number.isNaN(last.getTime())) return { tone: "none", daysIn: 0, targetDays: target, daysLate: 0, label: "" };
  const daysIn = Math.max(0, Math.floor(((input.now ?? new Date()).getTime() - last.getTime()) / DAY_MS));
  if (daysIn > target) return { tone: "late", daysIn, targetDays: target, daysLate: daysIn - target, label: `En retard de ${daysIn - target} j` };
  if (daysIn >= target - 1) return { tone: "soon", daysIn, targetDays: target, daysLate: 0, label: daysIn === target ? "Échéance aujourd’hui" : "Échéance demain" };
  return { tone: "ok", daysIn, targetDays: target, daysLate: 0, label: "Dans les délais" };
}
