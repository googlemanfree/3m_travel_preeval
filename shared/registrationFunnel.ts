/**
 * Entonnoir inscription → activation → évaluation → bilan → ouverture du dossier → protocole signé.
 * Cohorte : les comptes créés pendant la période. Un compte compte à chaque étape qu'il a atteinte (jamais deux fois).
 */

import { resolveProcedureKind, type ProcedureKind } from "./procedureKind";

export const FUNNEL_STAGES = [
  { key: "registered", label: "Inscrits" },
  { key: "activated", label: "E-mail confirmé" },
  { key: "evaluated", label: "Évaluation envoyée" },
  { key: "bilan", label: "Bilan reçu" },
  { key: "opened", label: "Dossier ouvert (paiement)" },
  { key: "signed", label: "Protocole signé" },
] as const;
export type FunnelStageKey = (typeof FUNNEL_STAGES)[number]["key"];

export type FunnelAccount = {
  createdAt: string | Date;
  country: string | null;
  procedure: string | null;
  activated: boolean;
  evaluated: boolean;
  bilan: boolean;
  opened: boolean;
  signed: boolean;
  /** Canal d'arrivée (facebook | whatsapp | direct | other) et campagne éventuelle. */
  source?: string | null;
  campaign?: string | null;
  /** Date d'activation (jours entre l'inscription et l'activation). */
  activatedAt?: string | Date | null;
};

export type FunnelFilters = { days: number; country?: string | null; source?: string | null; kind?: ProcedureKind | "all" | null; now?: Date };

export type FunnelStageRow = { key: FunnelStageKey; label: string; count: number; percentOfRegistered: number; percentOfPrevious: number; lost: number };
export const SOURCE_LABELS: Record<string, string> = { facebook: "Facebook", whatsapp: "WhatsApp", direct: "Accès direct", other: "Autre canal" };
export type FunnelSourceRow = { source: string; label: string; registered: number; activated: number; evaluated: number; opened: number; signed: number; activationRate: number; openedRate: number };
export type FunnelCampaignRow = { campaign: string; source: string; registered: number; activated: number; opened: number; openedRate: number };

export type FunnelResult = {
  total: number;
  stages: FunnelStageRow[];
  /** Étape où l'on perd le plus de monde, par rapport à l'étape précédente (null si personne ne se perd). */
  biggestLoss: { from: string; to: string; lost: number; percent: number } | null;
  medianActivationHours: number | null;
  byCountry: Array<{ country: string; registered: number; activated: number; opened: number }>;
  /** Même cohorte, ventilée par canal d'arrivée (le filtre canal n'est pas appliqué ici, pour comparer les canaux entre eux). */
  bySource: FunnelSourceRow[];
  byCampaign: FunnelCampaignRow[];
};

const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);

export function computeRegistrationFunnel(accounts: FunnelAccount[], filters: FunnelFilters): FunnelResult {
  const now = filters.now ?? new Date();
  const since = now.getTime() - Math.max(1, filters.days) * 86_400_000;
  const country = filters.country?.trim().toLowerCase() || null;
  const kind = filters.kind && filters.kind !== "all" ? filters.kind : null;
  const source = filters.source?.trim().toLowerCase() || null;
  const baseCohort = accounts.filter((account) => {
    if (new Date(account.createdAt).getTime() < since) return false;
    if (country && (account.country ?? "").trim().toLowerCase() !== country) return false;
    if (kind && resolveProcedureKind(account.procedure) !== kind) return false;
    return true;
  });
  const sourceOf = (account: FunnelAccount) => (account.source ?? "").trim().toLowerCase() || "direct";
  const cohort = source ? baseCohort.filter((account) => sourceOf(account) === source) : baseCohort;
  const reachedOf = (account: FunnelAccount) => {
    const signed = account.signed;
    const opened = account.opened || signed;
    const bilan = account.bilan || opened;
    const evaluated = account.evaluated || bilan;
    const activated = account.activated || evaluated;
    return { registered: true, activated, evaluated, bilan, opened, signed };
  };
  // Une étape atteinte implique les précédentes : un dossier ouvert est forcément un compte activé, même si un champ manque.
  const reached = cohort.map(reachedOf);
  const counts = FUNNEL_STAGES.map((stage) => reached.filter((entry) => entry[stage.key]).length);
  const stages = FUNNEL_STAGES.map((stage, index) => ({
    key: stage.key,
    label: stage.label,
    count: counts[index],
    percentOfRegistered: pct(counts[index], counts[0]),
    percentOfPrevious: index === 0 ? 100 : pct(counts[index], counts[index - 1]),
    lost: index === 0 ? 0 : Math.max(0, counts[index - 1] - counts[index]),
  }));
  let biggestLoss: FunnelResult["biggestLoss"] = null;
  stages.forEach((stage, index) => {
    if (index === 0 || stage.lost <= 0) return;
    if (!biggestLoss || stage.lost > biggestLoss.lost) biggestLoss = { from: stages[index - 1].label, to: stage.label, lost: stage.lost, percent: 100 - stage.percentOfPrevious };
  });
  const delays = cohort
    .filter((account) => account.activated && account.activatedAt)
    .map((account) => (new Date(account.activatedAt as string | Date).getTime() - new Date(account.createdAt).getTime()) / 3_600_000)
    .filter((hours) => Number.isFinite(hours) && hours >= 0)
    .sort((a, b) => a - b);
  const medianActivationHours = delays.length ? Math.round(delays[Math.floor((delays.length - 1) / 2)] * 10) / 10 : null;
  const byCountryMap = new Map<string, { country: string; registered: number; activated: number; opened: number }>();
  cohort.forEach((account, index) => {
    const name = (account.country ?? "").trim() || "Pays non précisé";
    const row = byCountryMap.get(name) ?? { country: name, registered: 0, activated: 0, opened: 0 };
    row.registered += 1;
    if (reached[index].activated) row.activated += 1;
    if (reached[index].opened) row.opened += 1;
    byCountryMap.set(name, row);
  });
  const byCountry = Array.from(byCountryMap.values()).sort((a, b) => b.registered - a.registered).slice(0, 12);
  const bySourceMap = new Map<string, FunnelSourceRow>();
  const byCampaignMap = new Map<string, FunnelCampaignRow>();
  for (const account of baseCohort) {
    const r = reachedOf(account);
    const key = sourceOf(account);
    const row = bySourceMap.get(key) ?? { source: key, label: SOURCE_LABELS[key] ?? "Autre canal", registered: 0, activated: 0, evaluated: 0, opened: 0, signed: 0, activationRate: 0, openedRate: 0 };
    row.registered += 1;
    if (r.activated) row.activated += 1;
    if (r.evaluated) row.evaluated += 1;
    if (r.opened) row.opened += 1;
    if (r.signed) row.signed += 1;
    bySourceMap.set(key, row);
    const campaign = (account.campaign ?? "").trim();
    if (campaign) {
      const campaignKey = `${key}|${campaign.toLowerCase()}`;
      const entry = byCampaignMap.get(campaignKey) ?? { campaign, source: key, registered: 0, activated: 0, opened: 0, openedRate: 0 };
      entry.registered += 1;
      if (r.activated) entry.activated += 1;
      if (r.opened) entry.opened += 1;
      byCampaignMap.set(campaignKey, entry);
    }
  }
  const bySource = Array.from(bySourceMap.values())
    .map((row) => ({ ...row, activationRate: pct(row.activated, row.registered), openedRate: pct(row.opened, row.registered) }))
    .sort((a, b) => b.registered - a.registered);
  const byCampaign = Array.from(byCampaignMap.values())
    .map((row) => ({ ...row, openedRate: pct(row.opened, row.registered) }))
    .sort((a, b) => b.registered - a.registered)
    .slice(0, 10);
  return { total: counts[0], stages, biggestLoss, medianActivationHours, byCountry, bySource, byCampaign };
}
