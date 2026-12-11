/**
 * Statistiques par pays et par corridor (administration) : calculs purs, sans base de données.
 *
 * Un « corridor » = pays (ou zone) de destination × type de procédure (travail, études, visiteur…), le même découpage que
 * le vocabulaire des dossiers (shared/procedureKind). Pour chaque pays et chaque corridor :
 *  - combien de dossiers, en cours, approuvés, refusés ;
 *  - où ils sont (mêmes étapes que la liste des candidats : shared/dossierStages) ;
 *  - où ils bloquent (dossiers en cours sans aucune action depuis N jours, par étape) ;
 *  - combien avancent (au moins un changement d'étape pendant la période) ;
 *  - délai moyen passé dans chaque étape (reconstitué par shared/adminTracking.stageDurations, mêmes règles que le tableau de bord de suivi).
 * Un corridor admission (candidatures études) est compté à part, par pays de l'établissement.
 *
 * Aucun chiffre n'est estimé : sans sortie d'étape pendant la période, le délai reste « — ». Le serveur charge les lignes
 * (server/routers/adminCorridorStats.ts) ; tout le calcul est ici pour être testé sans base.
 */
import { CLOSED_STAGES, isTrackedDossierStatus, lastActionAt, stageDurations, type StatusTransition, type TrackedDossier } from "./adminTracking";
import { DOSSIER_STAGES, dossierStageOf, formatDestinationLabel, type DossierStage } from "./dossierStages";
import { procedureKindLabel, resolveProcedureKind, type ProcedureKind } from "./procedureKind";

const DAY = 24 * 60 * 60 * 1000;

type DateLike = Date | string | null | undefined;
const time = (value: DateLike): number | null => {
  if (!value) return null;
  const ms = new Date(value).getTime();
  return Number.isFinite(ms) ? ms : null;
};
const round1 = (value: number) => Math.round(value * 10) / 10;
const mean = (values: number[]) => (values.length ? round1(values.reduce((sum, value) => sum + value, 0) / values.length) : null);

/** Dossier suivi + libellé libre de la procédure (applications.visaType, agency_dossiers.visaType). */
export type CorridorDossier = TrackedDossier & { procedure: string | null };

/** « Canada », « canada », « CANADA » : un seul pays. Sans destination : « non précisée ». */
export function destinationKey(value: string | null | undefined): string {
  const folded = String(value ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  return folded || "non-precisee";
}

export type CorridorStageCell = { stage: DossierStage; label: string; tone: string; count: number; averageDays: number | null; exits: number; stale: number };

export type CorridorRow = {
  key: string;
  label: string;
  countryKey: string;
  countryLabel: string;
  procedureKind: ProcedureKind | null;
  procedureLabel: string | null;
  total: number;
  open: number;
  approved: number;
  refused: number;
  stale: number;
  /** Approuvés / (approuvés + refusés) ; null tant qu'aucune décision n'est connue. */
  approvalPercent: number | null;
  /** Dossiers ayant changé d'étape au moins une fois pendant la période. */
  movedInPeriod: number;
  stages: CorridorStageCell[];
  /** Étape où se trouvent le plus de dossiers bloqués (null : aucun dossier bloqué). */
  bottleneck: { stage: DossierStage; label: string; stale: number } | null;
  /** Étape la plus longue sur la période (null : aucune sortie d'étape mesurée). */
  slowest: { stage: DossierStage; label: string; averageDays: number; exits: number } | null;
};

export const ADMISSION_GROUPS = ["verification", "awaiting_institution", "admitted", "rejected", "withdrawn"] as const;
export type AdmissionGroup = (typeof ADMISSION_GROUPS)[number];
export const ADMISSION_GROUP_LABELS: Record<AdmissionGroup, string> = {
  verification: "Vérification 3M",
  awaiting_institution: "Réponse de l'établissement attendue",
  admitted: "Admission obtenue",
  rejected: "Non retenue",
  withdrawn: "Retirée",
};
const ADMISSION_GROUP_OF: Record<string, AdmissionGroup> = {
  submitted_to_agency: "verification",
  agency_review: "verification",
  documents_requested: "verification",
  submitted_to_institution: "awaiting_institution",
  offer_conditional: "admitted",
  offer_unconditional: "admitted",
  deposit_paid: "admitted",
  admission_letter_received: "admitted",
  visa_phase: "admitted",
  rejected: "rejected",
  withdrawn: "withdrawn",
};
export const admissionGroupOf = (status: string): AdmissionGroup | null => ADMISSION_GROUP_OF[String(status ?? "").trim()] ?? null;
const ADMISSION_DECISION_ACTIONS = new Set(["status:offer_conditional", "status:offer_unconditional", "status:rejected"]);
const ADMISSION_TRANSMITTED_ACTION = "status:submitted_to_institution";

export type AdmissionApplicationRow = { id: number; status: string; countryCode: string; submittedAt: DateLike; lastStatusAt: DateLike };
export type AdmissionEventRow = { applicationId: number; action: string; at: DateLike };

export type AdmissionCountryRow = {
  countryCode: string;
  countryLabel: string;
  total: number;
  byGroup: Record<AdmissionGroup, number>;
  stale: number;
  /** Délai moyen (jours) entre la demande et le dépôt auprès de l'établissement, dépôts de la période. */
  verificationDays: number | null;
  verificationCount: number;
  /** Délai moyen (jours) entre le dépôt et la réponse (admission ou refus), réponses de la période. */
  answerDays: number | null;
  answerCount: number;
};

export type CorridorStats = {
  generatedAt: string;
  periodDays: number;
  staleDays: number;
  totals: { dossiers: number; open: number; stale: number; countries: number; corridors: number; unqualifiedProcedure: number };
  byCountry: CorridorRow[];
  byCorridor: CorridorRow[];
  admissions: AdmissionCountryRow[];
};

/** Dossiers ayant changé d'étape (pas seulement de statut) pendant la période. */
export function movedRefs(dossiers: TrackedDossier[], transitions: StatusTransition[], since: number): Set<string> {
  const wanted = new Set(dossiers.map((dossier) => dossier.ref));
  const byRef = new Map<string, StatusTransition[]>();
  for (const transition of transitions) {
    if (!wanted.has(transition.ref) || !isTrackedDossierStatus(transition.to) || time(transition.at) === null) continue;
    byRef.set(transition.ref, [...(byRef.get(transition.ref) ?? []), transition]);
  }
  const moved = new Set<string>();
  for (const [ref, list] of Array.from(byRef.entries())) {
    list.sort((a, b) => time(a.at)! - time(b.at)!);
    let stage = dossierStageOf(isTrackedDossierStatus(list[0].from) ? list[0].from : "nouveau");
    for (const transition of list) {
      const next = dossierStageOf(transition.to);
      if (next !== stage && time(transition.at)! >= since) { moved.add(ref); break; }
      stage = next;
    }
  }
  return moved;
}

function buildRow(input: {
  key: string; label: string; countryKey: string; countryLabel: string; procedureKind: ProcedureKind | null;
  dossiers: CorridorDossier[]; transitions: StatusTransition[]; since: number; staleBefore: number;
}): CorridorRow {
  const durations = stageDurations(input.dossiers, input.transitions, input.since);
  const moved = movedRefs(input.dossiers, input.transitions, input.since);
  const counts = new Map<DossierStage, number>();
  const staleCounts = new Map<DossierStage, number>();
  let stale = 0;
  for (const dossier of input.dossiers) {
    const stage = dossierStageOf(dossier.status);
    counts.set(stage, (counts.get(stage) ?? 0) + 1);
    if (CLOSED_STAGES.includes(stage)) continue;
    const last = lastActionAt(dossier);
    if (last !== null && last <= input.staleBefore) {
      stale += 1;
      staleCounts.set(stage, (staleCounts.get(stage) ?? 0) + 1);
    }
  }
  const stages: CorridorStageCell[] = DOSSIER_STAGES.map((meta) => {
    const exits = durations.get(meta.id) ?? [];
    return { stage: meta.id, label: meta.label, tone: meta.tone, count: counts.get(meta.id) ?? 0, averageDays: mean(exits), exits: exits.length, stale: staleCounts.get(meta.id) ?? 0 };
  });
  const approved = counts.get("approuve") ?? 0;
  const refused = counts.get("refuse") ?? 0;
  const bottleneckCell = stages.filter((cell) => cell.stale > 0).sort((a, b) => b.stale - a.stale || b.count - a.count)[0];
  const slowestCell = stages.filter((cell) => cell.averageDays !== null).sort((a, b) => b.averageDays! - a.averageDays! || b.exits - a.exits)[0];
  return {
    key: input.key,
    label: input.label,
    countryKey: input.countryKey,
    countryLabel: input.countryLabel,
    procedureKind: input.procedureKind,
    procedureLabel: input.procedureKind ? procedureKindLabel(input.procedureKind) : null,
    total: input.dossiers.length,
    open: input.dossiers.length - approved - refused,
    approved,
    refused,
    stale,
    approvalPercent: approved + refused > 0 ? Math.round((approved / (approved + refused)) * 100) : null,
    movedInPeriod: moved.size,
    stages,
    bottleneck: bottleneckCell ? { stage: bottleneckCell.stage, label: bottleneckCell.label, stale: bottleneckCell.stale } : null,
    slowest: slowestCell ? { stage: slowestCell.stage, label: slowestCell.label, averageDays: slowestCell.averageDays!, exits: slowestCell.exits } : null,
  };
}

const byActivity = (a: CorridorRow, b: CorridorRow) => b.open - a.open || b.total - a.total || a.label.localeCompare(b.label, "fr");

export function buildAdmissionStats(input: {
  now: number; since: number; staleBefore: number;
  applications: AdmissionApplicationRow[]; events: AdmissionEventRow[]; countryLabel: (code: string) => string;
}): AdmissionCountryRow[] {
  const eventsByApp = new Map<number, AdmissionEventRow[]>();
  for (const event of input.events) {
    if (time(event.at) === null) continue;
    eventsByApp.set(event.applicationId, [...(eventsByApp.get(event.applicationId) ?? []), event]);
  }
  const rows = new Map<string, AdmissionCountryRow & { verification: number[]; answers: number[] }>();
  for (const application of input.applications) {
    const group = admissionGroupOf(application.status);
    if (!group) continue;
    const code = String(application.countryCode ?? "").trim().toUpperCase() || "??";
    const row = rows.get(code) ?? {
      countryCode: code, countryLabel: code === "??" ? "Non précisé" : input.countryLabel(code), total: 0,
      byGroup: { verification: 0, awaiting_institution: 0, admitted: 0, rejected: 0, withdrawn: 0 }, stale: 0,
      verificationDays: null, verificationCount: 0, answerDays: null, answerCount: 0, verification: [], answers: [],
    };
    row.total += 1;
    row.byGroup[group] += 1;
    const last = time(application.lastStatusAt) ?? time(application.submittedAt);
    if ((group === "verification" || group === "awaiting_institution") && last !== null && last <= input.staleBefore) row.stale += 1;
    const events = (eventsByApp.get(application.id) ?? []).sort((a, b) => time(a.at)! - time(b.at)!);
    const transmitted = events.find((event) => event.action === ADMISSION_TRANSMITTED_ACTION);
    const transmittedAt = transmitted ? time(transmitted.at)! : null;
    const startedAt = time(application.submittedAt);
    if (transmittedAt !== null && startedAt !== null && transmittedAt >= input.since && transmittedAt >= startedAt) row.verification.push((transmittedAt - startedAt) / DAY);
    if (transmittedAt !== null) {
      const decision = events.find((event) => ADMISSION_DECISION_ACTIONS.has(event.action) && time(event.at)! >= transmittedAt);
      const decidedAt = decision ? time(decision.at)! : null;
      if (decidedAt !== null && decidedAt >= input.since) row.answers.push((decidedAt - transmittedAt) / DAY);
    }
    rows.set(code, row);
  }
  return Array.from(rows.values())
    .map(({ verification, answers, ...row }) => ({ ...row, verificationDays: mean(verification), verificationCount: verification.length, answerDays: mean(answers), answerCount: answers.length }))
    .sort((a, b) => b.total - a.total || a.countryLabel.localeCompare(b.countryLabel, "fr"));
}

export function buildCorridorStats(input: {
  now: Date;
  periodDays: number;
  staleDays: number;
  dossiers: CorridorDossier[];
  transitions: StatusTransition[];
  admissionApplications?: AdmissionApplicationRow[];
  admissionEvents?: AdmissionEventRow[];
  countryLabel?: (code: string) => string;
}): CorridorStats {
  const now = input.now.getTime();
  const since = now - input.periodDays * DAY;
  const staleBefore = now - input.staleDays * DAY;
  const refs = new Set(input.dossiers.map((dossier) => dossier.ref));
  const transitionsByRef = new Map<string, StatusTransition[]>();
  for (const transition of input.transitions) {
    if (!refs.has(transition.ref)) continue;
    transitionsByRef.set(transition.ref, [...(transitionsByRef.get(transition.ref) ?? []), transition]);
  }
  const transitionsOf = (dossiers: CorridorDossier[]) => dossiers.flatMap((dossier) => transitionsByRef.get(dossier.ref) ?? []);

  const countries = new Map<string, { label: string; dossiers: CorridorDossier[] }>();
  const corridors = new Map<string, { countryKey: string; kind: ProcedureKind; dossiers: CorridorDossier[] }>();
  let unqualifiedProcedure = 0;
  for (const dossier of input.dossiers) {
    const countryKey = destinationKey(dossier.destination);
    const country = countries.get(countryKey) ?? { label: countryKey === "non-precisee" ? "Destination non précisée" : formatDestinationLabel(dossier.destination), dossiers: [] };
    country.dossiers.push(dossier);
    countries.set(countryKey, country);
    const kind = resolveProcedureKind(dossier.procedure);
    if (kind === "autre") unqualifiedProcedure += 1;
    const corridorKey = `${countryKey}|${kind}`;
    const corridor = corridors.get(corridorKey) ?? { countryKey, kind, dossiers: [] };
    corridor.dossiers.push(dossier);
    corridors.set(corridorKey, corridor);
  }

  const byCountry = Array.from(countries.entries()).map(([key, country]) => buildRow({
    key, label: country.label, countryKey: key, countryLabel: country.label, procedureKind: null,
    dossiers: country.dossiers, transitions: transitionsOf(country.dossiers), since, staleBefore,
  })).sort(byActivity);
  const byCorridor = Array.from(corridors.entries()).map(([key, corridor]) => {
    const countryLabel = countries.get(corridor.countryKey)!.label;
    return buildRow({
      key, label: `${countryLabel} · ${procedureKindLabel(corridor.kind)}`, countryKey: corridor.countryKey, countryLabel, procedureKind: corridor.kind,
      dossiers: corridor.dossiers, transitions: transitionsOf(corridor.dossiers), since, staleBefore,
    });
  }).sort(byActivity);

  return {
    generatedAt: input.now.toISOString(),
    periodDays: input.periodDays,
    staleDays: input.staleDays,
    totals: {
      dossiers: input.dossiers.length,
      open: byCountry.reduce((sum, row) => sum + row.open, 0),
      stale: byCountry.reduce((sum, row) => sum + row.stale, 0),
      countries: byCountry.length,
      corridors: byCorridor.length,
      unqualifiedProcedure,
    },
    byCountry,
    byCorridor,
    admissions: buildAdmissionStats({
      now, since, staleBefore,
      applications: input.admissionApplications ?? [], events: input.admissionEvents ?? [],
      countryLabel: input.countryLabel ?? ((code) => code),
    }),
  };
}

/** Ligne « par pays » du rapport hebdomadaire. */
export type WeeklyCountryRow = {
  countryLabel: string;
  open: number;
  /** Dossiers ayant changé d'étape pendant les 7 derniers jours. */
  advancedThisWeek: number;
  /** Dossiers en cours sans aucune action depuis `staleDays` jours. */
  blocked: number;
  /** Étape où se trouvent le plus de dossiers bloqués. */
  blockedAt: string | null;
  /** Durée moyenne d'une étape (jours), sorties d'étape de la période longue ; null sans mesure. */
  averageStepDays: number | null;
  /** Étape la plus longue sur la période longue. */
  slowest: { label: string; averageDays: number } | null;
  /** Décisions connues (approuvés / refusés), tous dossiers du pays. */
  approved: number;
  refused: number;
};

export type WeeklyCountryDigest = { staleDays: number; averagePeriodDays: number; rows: WeeklyCountryRow[]; otherCountries: { countries: number; open: number } | null };

/**
 * Synthèse par pays pour le rapport hebdomadaire, à partir de deux calculs de buildCorridorStats sur les mêmes dossiers :
 * `week` (période de 7 jours : dossiers qui ont avancé) et `long` (période plus longue : délais moyens, plus stables).
 * Pays sans dossier en cours ni mouvement cette semaine : omis. Au-delà de `limit` pays, le reste est regroupé.
 */
export function buildWeeklyCountryDigest(week: CorridorStats, long: CorridorStats, limit = 8): WeeklyCountryDigest {
  const longByKey = new Map(long.byCountry.map((row) => [row.countryKey, row] as const));
  const active = week.byCountry.filter((row) => row.open > 0 || row.movedInPeriod > 0);
  const rows = active.map((row): WeeklyCountryRow => {
    const longRow = longByKey.get(row.countryKey);
    const cells = (longRow?.stages ?? []).filter((cell) => cell.averageDays !== null && cell.exits > 0);
    const exits = cells.reduce((sum, cell) => sum + cell.exits, 0);
    return {
      countryLabel: row.countryLabel,
      open: row.open,
      advancedThisWeek: row.movedInPeriod,
      blocked: row.stale,
      blockedAt: row.bottleneck?.label ?? null,
      averageStepDays: exits > 0 ? round1(cells.reduce((sum, cell) => sum + cell.averageDays! * cell.exits, 0) / exits) : null,
      slowest: longRow?.slowest ? { label: longRow.slowest.label, averageDays: longRow.slowest.averageDays } : null,
      approved: row.approved,
      refused: row.refused,
    };
  }).sort((a, b) => b.open - a.open || b.advancedThisWeek - a.advancedThisWeek || a.countryLabel.localeCompare(b.countryLabel, "fr"));
  const rest = rows.slice(limit);
  return {
    staleDays: week.staleDays,
    averagePeriodDays: long.periodDays,
    rows: rows.slice(0, limit),
    otherCountries: rest.length ? { countries: rest.length, open: rest.reduce((sum, row) => sum + row.open, 0) } : null,
  };
}
