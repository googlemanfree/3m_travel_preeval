/**
 * Tableau de bord de suivi (administration) : calculs purs, sans base de données.
 *
 * Il répond à cinq questions de pilotage :
 *  1. combien de dossiers à chaque étape de traitement (mêmes étapes et libellés que la liste des candidats : `dossierStages`) ;
 *  2. combien de temps un dossier reste en moyenne dans chaque étape ;
 *  3. quels dossiers en cours sont bloqués (aucune action depuis N jours) ;
 *  4. combien de fiches synthèse candidat sont produites et de profils présentés aux agences de placement et employeurs ;
 *  5. quelle part des personnes évaluées devient un dossier actif (payé).
 *
 * Le serveur charge les lignes (server/routers/adminTracking.ts) ; tout le calcul est ici pour être testé sans base.
 */
import { DOSSIER_STAGES, dossierStageOf, dossierStatusLabel, type DossierStage } from "./dossierStages";

const DAY = 24 * 60 * 60 * 1000;

/** Seuils proposés pour « bloqué » : 7 jours est le seuil déjà utilisé par le rapport hebdomadaire (BLOCKED_AFTER_DAYS). */
export const TRACKING_STALE_DAY_OPTIONS = [7, 14, 30] as const;
export const TRACKING_PERIOD_DAY_OPTIONS = [30, 90, 365] as const;

/** Étapes terminées : un dossier approuvé ou refusé n'est ni « en cours » ni « bloqué ». */
export const CLOSED_STAGES: ReadonlyArray<DossierStage> = ["approuve", "refuse"];

/** Statuts réels des dossiers en ligne et des dossiers agence (les seuls qui changent l'étape d'un dossier). */
export const TRACKED_DOSSIER_STATUSES = [
  "nouveau", "en_evaluation", "bilan_envoye", "en_attente_paiement", "paye", "en_attente_documents", "documents_recus", "soumis_agences",
  "en_cours_recrutement", "contrat_obtenu", "visa_approuve", "refuse",
  "en_cours", "documents_requis", "recherche_employeur", "validation_adem", "soumis", "approuve",
] as const;
const TRACKED_STATUS_SET = new Set<string>(TRACKED_DOSSIER_STATUSES);

export const SUMMARY_STATUS_LABELS: Record<string, string> = { draft: "Brouillon", approved: "Validée", needs_revalidation: "À revalider", rejected: "Refusée" };
export const SUBMISSION_STATUS_LABELS: Record<string, string> = {
  submitted: "Soumis",
  under_review: "En revue",
  shortlisted: "Présélectionné",
  selected: "Sélectionné",
  not_selected: "Non retenu",
  documents_requested: "Pièces demandées",
  procedure_ready: "Procédure à ouvrir",
  withdrawn: "Retiré",
};
/** Une présentation sans réponse du recruteur. */
const AWAITING_SUBMISSION_STATUSES = new Set(["submitted", "under_review"]);
const POSITIVE_SUBMISSION_STATUSES = new Set(["shortlisted", "selected", "procedure_ready"]);

type DateLike = Date | string | null | undefined;
const time = (value: DateLike): number | null => {
  if (!value) return null;
  const ms = new Date(value).getTime();
  return Number.isFinite(ms) ? ms : null;
};
const round1 = (value: number) => Math.round(value * 10) / 10;
const mean = (values: number[]) => (values.length ? round1(values.reduce((sum, value) => sum + value, 0) / values.length) : null);
const median = (values: number[]) => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return round1(sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2);
};

export type TrackedDossier = {
  /** Référence de la fiche 360 : « online_12 » ou « agency_4 ». */
  ref: string;
  source: "online" | "agency";
  reference: string;
  fullName: string;
  status: string;
  destination: string | null;
  createdAt: DateLike;
  lastStatusAt: DateLike;
  updatedAt: DateLike;
};

export type StatusTransition = { ref: string; from: string | null; to: string; at: DateLike };

export type SummaryRow = { summaryStatus: string; summaryValidatedAt: DateLike; createdAt: DateLike };
export type SubmissionRow = { status: string; organizationType: string; submittedAt: DateLike; lastResponseAt: DateLike };
export type EvaluationRow = { candidateId: number | null; email: string; createdAt: DateLike };
export type CandidateActivationRow = { id: number; email: string; activeDossierSetAt: DateLike };

export function isTrackedDossierStatus(value: string | null | undefined): boolean {
  return TRACKED_STATUS_SET.has(String(value ?? "").trim());
}

/** Dernière action connue sur un dossier : changement de statut ou toute autre modification enregistrée. */
export function lastActionAt(dossier: Pick<TrackedDossier, "createdAt" | "lastStatusAt" | "updatedAt">): number | null {
  const values = [time(dossier.createdAt), time(dossier.lastStatusAt), time(dossier.updatedAt)].filter((value): value is number => value !== null);
  return values.length ? Math.max(...values) : null;
}

/**
 * Durées passées dans chaque étape, reconstituées à partir du journal des changements de statut.
 * Une durée compte quand le dossier QUITTE l'étape pendant la période (sortie ≥ `since`). Un changement de statut qui ne change pas
 * d'étape (ex. « Payé » → « Documents attendus ») ne coupe pas la durée ; un statut inconnu (paiement, e-mail…) est ignoré.
 */
export function stageDurations(dossiers: TrackedDossier[], transitions: StatusTransition[], since: number): Map<DossierStage, number[]> {
  const byRef = new Map<string, StatusTransition[]>();
  for (const transition of transitions) {
    if (!isTrackedDossierStatus(transition.to) || time(transition.at) === null) continue;
    byRef.set(transition.ref, [...(byRef.get(transition.ref) ?? []), transition]);
  }
  const durations = new Map<DossierStage, number[]>();
  for (const dossier of dossiers) {
    const list = (byRef.get(dossier.ref) ?? []).sort((a, b) => time(a.at)! - time(b.at)!);
    if (!list.length) continue;
    const first = list[0];
    let stage = dossierStageOf(isTrackedDossierStatus(first.from) ? first.from : "nouveau");
    let enteredAt = time(dossier.createdAt) ?? time(first.at)!;
    for (const transition of list) {
      const next = dossierStageOf(transition.to);
      if (next === stage) continue;
      const leftAt = time(transition.at)!;
      if (leftAt >= since && leftAt >= enteredAt) durations.set(stage, [...(durations.get(stage) ?? []), (leftAt - enteredAt) / DAY]);
      stage = next;
      enteredAt = leftAt;
    }
  }
  return durations;
}

export type TrackingStageRow = {
  stage: DossierStage;
  label: string;
  tone: string;
  count: number;
  /** Délai moyen (jours) des dossiers sortis de l'étape pendant la période. */
  averageDays: number | null;
  exits: number;
  /** Ancienneté moyenne (jours) dans l'étape des dossiers qui y sont aujourd'hui. */
  currentAgeDays: number | null;
  stale: number;
};

export type StaleDossier = { ref: string; source: "online" | "agency"; reference: string; fullName: string; status: string; statusLabel: string; stage: DossierStage; stageLabel: string; destination: string | null; idleDays: number };

export type TrackingDashboard = {
  generatedAt: string;
  periodDays: number;
  staleDays: number;
  totals: { dossiers: number; open: number; stale: number };
  stages: TrackingStageRow[];
  staleDossiers: StaleDossier[];
  summaries: { total: number; byStatus: Array<{ status: string; label: string; count: number }>; validatedInPeriod: number; createdInPeriod: number };
  submissions: {
    inPeriod: number;
    toPlacementAgencies: number;
    toEmployers: number;
    byStatus: Array<{ status: string; label: string; count: number }>;
    answeredPercent: number | null;
    positiveInPeriod: number;
    awaitingResponse: number;
    awaitingOverdue: number;
  };
  conversion: { evaluatedPeople: number; activated: number; ratePercent: number | null; medianDaysToActivation: number | null };
};

export function buildTrackingDashboard(input: {
  now: Date;
  periodDays: number;
  staleDays: number;
  dossiers: TrackedDossier[];
  transitions: StatusTransition[];
  summaries: SummaryRow[];
  submissions: SubmissionRow[];
  evaluations: EvaluationRow[];
  candidates: CandidateActivationRow[];
  staleLimit?: number;
}): TrackingDashboard {
  const now = input.now.getTime();
  const since = now - input.periodDays * DAY;
  const staleBefore = now - input.staleDays * DAY;
  const durations = stageDurations(input.dossiers, input.transitions, since);

  const stageOfDossier = new Map(input.dossiers.map((dossier) => [dossier.ref, dossierStageOf(dossier.status)] as const));
  const staleDossiers: StaleDossier[] = [];
  const ages = new Map<DossierStage, number[]>();
  for (const dossier of input.dossiers) {
    const stage = stageOfDossier.get(dossier.ref)!;
    const enteredAt = time(dossier.lastStatusAt) ?? time(dossier.createdAt);
    if (enteredAt !== null) ages.set(stage, [...(ages.get(stage) ?? []), Math.max(0, now - enteredAt) / DAY]);
    if (CLOSED_STAGES.includes(stage)) continue;
    const last = lastActionAt(dossier);
    if (last === null || last > staleBefore) continue;
    staleDossiers.push({
      ref: dossier.ref, source: dossier.source, reference: dossier.reference, fullName: dossier.fullName, status: dossier.status,
      statusLabel: dossierStatusLabel(dossier.status), stage, stageLabel: DOSSIER_STAGES.find((item) => item.id === stage)!.label,
      destination: dossier.destination, idleDays: Math.floor((now - last) / DAY),
    });
  }
  staleDossiers.sort((a, b) => b.idleDays - a.idleDays);

  const stages: TrackingStageRow[] = DOSSIER_STAGES.map((meta) => {
    const exits = durations.get(meta.id) ?? [];
    return {
      stage: meta.id, label: meta.label, tone: meta.tone,
      count: input.dossiers.filter((dossier) => stageOfDossier.get(dossier.ref) === meta.id).length,
      averageDays: mean(exits), exits: exits.length,
      currentAgeDays: mean(ages.get(meta.id) ?? []),
      stale: staleDossiers.filter((dossier) => dossier.stage === meta.id).length,
    };
  });

  const inPeriod = (value: DateLike) => { const ms = time(value); return ms !== null && ms >= since && ms <= now; };

  const summaryCounts = new Map<string, number>();
  for (const row of input.summaries) summaryCounts.set(row.summaryStatus, (summaryCounts.get(row.summaryStatus) ?? 0) + 1);

  const periodSubmissions = input.submissions.filter((row) => inPeriod(row.submittedAt));
  const submissionCounts = new Map<string, number>();
  for (const row of periodSubmissions) submissionCounts.set(row.status, (submissionCounts.get(row.status) ?? 0) + 1);
  const answered = periodSubmissions.filter((row) => time(row.lastResponseAt) !== null || !AWAITING_SUBMISSION_STATUSES.has(row.status)).length;
  const awaiting = input.submissions.filter((row) => AWAITING_SUBMISSION_STATUSES.has(row.status) && time(row.lastResponseAt) === null);

  // Conversion : une personne (e-mail) évaluée pendant la période devient-elle un dossier actif (payé) ?
  const byId = new Map(input.candidates.map((row) => [row.id, row] as const));
  const byEmail = new Map(input.candidates.map((row) => [row.email.trim().toLowerCase(), row] as const));
  const people = new Map<string, { firstAt: number; candidate: CandidateActivationRow | undefined }>();
  for (const row of input.evaluations) {
    const at = time(row.createdAt);
    if (at === null || at < since || at > now) continue;
    const email = row.email.trim().toLowerCase();
    const key = email || `candidate:${row.candidateId}`;
    const candidate = (row.candidateId ? byId.get(row.candidateId) : undefined) ?? (email ? byEmail.get(email) : undefined);
    const previous = people.get(key);
    if (!previous || at < previous.firstAt) people.set(key, { firstAt: at, candidate: candidate ?? previous?.candidate });
    else if (!previous.candidate && candidate) previous.candidate = candidate;
  }
  const activationDelays: number[] = [];
  let activated = 0;
  for (const person of Array.from(people.values())) {
    const activeAt = time(person.candidate?.activeDossierSetAt);
    if (activeAt === null) continue;
    activated += 1;
    if (activeAt >= person.firstAt) activationDelays.push((activeAt - person.firstAt) / DAY);
  }

  const open = input.dossiers.filter((dossier) => !CLOSED_STAGES.includes(stageOfDossier.get(dossier.ref)!)).length;
  return {
    generatedAt: input.now.toISOString(),
    periodDays: input.periodDays,
    staleDays: input.staleDays,
    totals: { dossiers: input.dossiers.length, open, stale: staleDossiers.length },
    stages,
    staleDossiers: staleDossiers.slice(0, input.staleLimit ?? 50),
    summaries: {
      total: input.summaries.length,
      byStatus: Object.keys(SUMMARY_STATUS_LABELS).map((status) => ({ status, label: SUMMARY_STATUS_LABELS[status], count: summaryCounts.get(status) ?? 0 })),
      validatedInPeriod: input.summaries.filter((row) => row.summaryStatus === "approved" && inPeriod(row.summaryValidatedAt)).length,
      createdInPeriod: input.summaries.filter((row) => inPeriod(row.createdAt)).length,
    },
    submissions: {
      inPeriod: periodSubmissions.length,
      toPlacementAgencies: periodSubmissions.filter((row) => row.organizationType === "placement_partner").length,
      toEmployers: periodSubmissions.filter((row) => row.organizationType === "employer").length,
      byStatus: Object.keys(SUBMISSION_STATUS_LABELS).map((status) => ({ status, label: SUBMISSION_STATUS_LABELS[status], count: submissionCounts.get(status) ?? 0 })).filter((row) => row.count > 0),
      answeredPercent: periodSubmissions.length ? Math.round((answered / periodSubmissions.length) * 100) : null,
      positiveInPeriod: periodSubmissions.filter((row) => POSITIVE_SUBMISSION_STATUSES.has(row.status)).length,
      awaitingResponse: awaiting.length,
      awaitingOverdue: awaiting.filter((row) => { const ms = time(row.submittedAt); return ms !== null && ms <= staleBefore; }).length,
    },
    conversion: {
      evaluatedPeople: people.size,
      activated,
      ratePercent: people.size ? Math.round((activated / people.size) * 100) : null,
      medianDaysToActivation: median(activationDelays),
    },
  };
}

/** « 0,5 j », « 12 j », « — » : un délai lisible, jamais « NaN ». */
export function formatTrackingDays(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return `${value.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} j`;
}
