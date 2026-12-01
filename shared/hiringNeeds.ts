/**
 * Besoins de recrutement déposés par des employeurs ou des agences (page « Hire African Talent »)
 * et mini-pipeline commercial suivi par l'administration.
 * Aucun profil de candidat n'est donné à ce stade : la demande arrive à l'équipe, rien de plus.
 */
export const HIRING_NEED_PREFIX = "hiring_need:";

export const HIRING_STAGES = ["prospect", "contacted", "need_received", "profiles_sent", "interview", "placed"] as const;
export type HiringStage = (typeof HIRING_STAGES)[number];
export const HIRING_STAGE_LABEL: Record<HiringStage, string> = {
  prospect: "Prospect",
  contacted: "Contacté",
  need_received: "Besoin reçu",
  profiles_sent: "Profils envoyés",
  interview: "Entretien",
  placed: "Placement",
};

export const HIRING_SOURCES = ["linkedin", "salon", "recommendation", "site", "other"] as const;
export type HiringSource = (typeof HIRING_SOURCES)[number];
export const HIRING_SOURCE_LABEL: Record<HiringSource, string> = {
  linkedin: "LinkedIn",
  salon: "Salon / événement",
  recommendation: "Recommandation",
  site: "Site web",
  other: "Autre",
};

export interface HiringNeed {
  code: string;
  createdAt: string;
  company: string;
  country: string;
  role: string;
  positions: number;
  startDate: string | null;
  contactName: string;
  contactEmail: string;
  contactPhone: string | null;
  message: string | null;
  stage: HiringStage;
  source: HiringSource;
  lastContactAt: string | null;
  nextFollowUpAt: string | null;
  notes: string | null;
}

/** Une relance est à faire quand sa date est atteinte et que le dossier n'est pas clos par un placement. */
export function followUpDue(need: Pick<HiringNeed, "nextFollowUpAt" | "stage">, now = new Date()): boolean {
  if (need.stage === "placed" || !need.nextFollowUpAt) return false;
  const due = new Date(need.nextFollowUpAt);
  if (Number.isNaN(due.getTime())) return false;
  return due.getTime() <= now.getTime();
}

/** Tri : relances dues d'abord, puis les demandes les plus récentes. */
export function sortHiringNeeds(needs: HiringNeed[], now = new Date()): HiringNeed[] {
  return [...needs].sort((a, b) => {
    const da = followUpDue(a, now) ? 0 : 1;
    const db = followUpDue(b, now) ? 0 : 1;
    if (da !== db) return da - db;
    return b.createdAt.localeCompare(a.createdAt);
  });
}

/** Comptage par source : sert à savoir ce qui fonctionne (hors demandes déjà placées ou non, toutes comptées). */
export function countBySource(needs: Array<Pick<HiringNeed, "source">>): Record<HiringSource, number> {
  const out = Object.fromEntries(HIRING_SOURCES.map((source) => [source, 0])) as Record<HiringSource, number>;
  for (const need of needs) out[need.source] = (out[need.source] ?? 0) + 1;
  return out;
}
