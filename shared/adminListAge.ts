/**
 * Filtres « ancienneté » et « sans mouvement » de la liste des candidats (admin).
 * Ancienneté = jours depuis la création du dossier ; sans mouvement = jours depuis le dernier changement d'étape
 * (à défaut, la création). Les dossiers clos (approuvé, refusé) et les comptes sans dossier ne sont jamais « sans mouvement ».
 */
export const AGE_FILTERS = ["all", "lt7", "7_30", "30_90", "gt90"] as const;
export type AgeFilter = (typeof AGE_FILTERS)[number];
export const AGE_FILTER_LABELS: Record<AgeFilter, string> = {
  all: "Toutes anciennetés",
  lt7: "Moins de 7 jours",
  "7_30": "7 à 30 jours",
  "30_90": "30 à 90 jours",
  gt90: "Plus de 90 jours",
};

export const IDLE_FILTERS = ["all", "7", "14", "30"] as const;
export type IdleFilter = (typeof IDLE_FILTERS)[number];
export const IDLE_FILTER_LABELS: Record<IdleFilter, string> = {
  all: "Peu importe",
  "7": "Sans mouvement depuis 7 jours et plus",
  "14": "Sans mouvement depuis 14 jours et plus",
  "30": "Sans mouvement depuis 30 jours et plus",
};

const DAY_MS = 24 * 60 * 60 * 1000;
const time = (value: Date | string | null | undefined): number | null => {
  if (!value) return null;
  const parsed = new Date(value).getTime();
  return Number.isFinite(parsed) ? parsed : null;
};

export const isAgeFilter = (value: unknown): value is AgeFilter => typeof value === "string" && (AGE_FILTERS as readonly string[]).includes(value);
export const isIdleFilter = (value: unknown): value is IdleFilter => typeof value === "string" && (IDLE_FILTERS as readonly string[]).includes(value);

/** Jours entiers écoulés depuis `value` (null si date absente ou illisible). */
export function daysSince(value: Date | string | null | undefined, now: Date = new Date()): number | null {
  const at = time(value);
  if (at === null) return null;
  return Math.max(0, Math.floor((now.getTime() - at) / DAY_MS));
}

export function matchesAgeFilter(createdAt: Date | string | null | undefined, filter: AgeFilter, now: Date = new Date()): boolean {
  if (filter === "all") return true;
  const days = daysSince(createdAt, now);
  if (days === null) return false;
  if (filter === "lt7") return days < 7;
  if (filter === "7_30") return days >= 7 && days < 30;
  if (filter === "30_90") return days >= 30 && days < 90;
  return days >= 90;
}

export type IdleCandidate = { createdAt: Date | string | null | undefined; lastMovementAt?: Date | string | null; stage?: string | null; source?: string | null };

export function matchesIdleFilter(candidate: IdleCandidate, filter: IdleFilter, now: Date = new Date()): boolean {
  if (filter === "all") return true;
  if (candidate.source === "compte" || candidate.stage === "approuve" || candidate.stage === "refuse") return false;
  const days = daysSince(candidate.lastMovementAt ?? candidate.createdAt, now);
  return days !== null && days >= Number(filter);
}
