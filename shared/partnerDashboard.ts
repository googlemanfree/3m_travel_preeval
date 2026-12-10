/**
 * Tableaux de bord des partenaires : calculs purs, sans base de données.
 *
 * - Employeurs et agences de placement (portail /employeurs) : besoins déposés, profils présentés, décisions attendues, entretiens.
 * - Universités et établissements (lien privé /universites-partenaires/suivi) : demande de partenariat et candidatures déposées par 3M.
 *
 * Règle de confidentialité commune : un partenaire ne voit JAMAIS le téléphone, l'e-mail, l'adresse ou le nom complet d'un candidat.
 * Les profils restent identifiés par leur code (employeurs) ou par « prénom + initiale » (universités, comme la fiche synthèse).
 * Une candidature n'apparaît à l'université qu'une fois déposée par 3M auprès de l'établissement : la vérification 3M reste
 * un simple compteur. Tous les chiffres viennent des lignes réelles ; un délai sans mesure reste « — ».
 */
import { EMPLOYER_STATUS_LABELS, NEED_STATUS_LABELS, type NeedCandidateStatus, type NeedStatus } from "./recruitment";

const DAY = 24 * 60 * 60 * 1000;
type DateLike = Date | string | null | undefined;
type Bilingual = { fr: string; en: string };
const time = (value: DateLike): number | null => {
  if (!value) return null;
  const ms = new Date(value).getTime();
  return Number.isFinite(ms) ? ms : null;
};
const iso = (value: DateLike) => { const ms = time(value); return ms === null ? null : new Date(ms).toISOString(); };
const round1 = (value: number) => Math.round(value * 10) / 10;
const mean = (values: number[]) => (values.length ? round1(values.reduce((sum, value) => sum + value, 0) / values.length) : null);
const median = (values: number[]) => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return round1(sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2);
};

// ─── Employeurs et agences ────────────────────────────────────────────────────────────────────────────────────────────

export const OPEN_NEED_STATUSES: readonly NeedStatus[] = ["received", "under_review", "verified", "needs_info"];
const NEED_STATUS_EN: Record<NeedStatus, string> = {
  received: "Received by 3M",
  under_review: "Under review",
  verified: "Offer and employer reviewed by 3M",
  needs_info: "More information requested",
  closed: "Closed",
  rejected: "Not accepted by 3M",
};
export const needStatusLabel = (status: string): Bilingual => ({
  fr: NEED_STATUS_LABELS[status as NeedStatus] ?? status,
  en: NEED_STATUS_EN[status as NeedStatus] ?? status,
});

/** Candidats d'un besoin que 3M prépare encore (le partenaire ne voit qu'un compteur). */
const NEED_CANDIDATE_PREPARING: ReadonlySet<string> = new Set(["proposed", "admin_review", "candidate_contacted", "candidate_interested"]);
/** Candidats présentés au partenaire (visibles par leur code dans « Besoins »). */
const NEED_CANDIDATE_PRESENTED: ReadonlySet<string> = new Set(["presented", "interview_requested", "interview_scheduled", "interview_done", "employer_selected", "employer_not_selected"]);
/** Étapes où le partenaire peut enregistrer sa décision (mêmes règles que recruitment.needGet). */
const NEED_CANDIDATE_DECIDABLE: ReadonlySet<string> = new Set(["presented", "interview_done", "interview_scheduled"]);

export const PARTNER_SUBMISSION_STATUSES = ["submitted", "under_review", "shortlisted", "selected", "not_selected", "documents_requested", "procedure_ready"] as const;
export const PARTNER_SUBMISSION_LABELS: Record<(typeof PARTNER_SUBMISSION_STATUSES)[number], Bilingual> = {
  submitted: { fr: "Profil reçu", en: "Profile received" },
  under_review: { fr: "En cours d’étude", en: "Under review" },
  shortlisted: { fr: "Présélectionné", en: "Shortlisted" },
  selected: { fr: "Retenu", en: "Selected" },
  not_selected: { fr: "Non retenu", en: "Not selected" },
  documents_requested: { fr: "Pièces demandées", en: "Documents requested" },
  procedure_ready: { fr: "Procédure engagée par 3M", en: "Procedure started by 3M" },
};
const SUBMISSION_AWAITING = new Set(["submitted", "under_review"]);

export const PENDING_INTERVIEW_STATUSES = new Set(["received", "accepted", "candidate_confirmed"]);

export type PartnerNeedRow = { id: number; title: string; country: string; status: string; createdAt: DateLike; updatedAt: DateLike };
export type PartnerNeedCandidateRow = { needId: number; status: string; employerDecision: string; updatedAt: DateLike };
export type PartnerSubmissionRow = { status: string; submittedAt: DateLike; lastResponseAt: DateLike };
export type PartnerInterviewRow = { status: string; scheduledAt: DateLike };

export type PartnerOverview = {
  generatedAt: string;
  needs: {
    total: number;
    open: number;
    needsInfo: number;
    byStatus: Array<{ status: string; label: Bilingual; count: number }>;
    rows: Array<{
      id: number; title: string; country: string; status: string; statusLabel: Bilingual;
      preparing: number; presented: number; awaitingDecision: number; selected: number; notSelected: number; lastActivityAt: string | null;
    }>;
  };
  presentedViaNeeds: { preparing: number; presented: number; awaitingDecision: number; selected: number; notSelected: number };
  submissions: {
    total: number;
    awaitingDecision: number;
    shortlisted: number;
    selected: number;
    byStatus: Array<{ status: string; label: Bilingual; count: number }>;
    /** Délai médian (jours) entre la réception d'un profil et votre premier retour. */
    medianResponseDays: number | null;
  };
  interviews: { pending: number; upcoming: number; done: number; nextAt: string | null };
  /** Ce que le partenaire peut faire maintenant (compteurs, jamais d'identité). */
  actions: { profilesAwaitingDecision: number; needsAwaitingInfo: number };
};

export function buildPartnerOverview(input: {
  now: Date;
  needs: PartnerNeedRow[];
  needCandidates: PartnerNeedCandidateRow[];
  submissions: PartnerSubmissionRow[];
  interviews: PartnerInterviewRow[];
}): PartnerOverview {
  const now = input.now.getTime();
  const byNeed = new Map<number, PartnerNeedCandidateRow[]>();
  for (const row of input.needCandidates) byNeed.set(row.needId, [...(byNeed.get(row.needId) ?? []), row]);

  const tally = (rows: PartnerNeedCandidateRow[]) => ({
    preparing: rows.filter((row) => NEED_CANDIDATE_PREPARING.has(row.status)).length,
    presented: rows.filter((row) => NEED_CANDIDATE_PRESENTED.has(row.status)).length,
    awaitingDecision: rows.filter((row) => NEED_CANDIDATE_DECIDABLE.has(row.status) && row.employerDecision === "pending").length,
    selected: rows.filter((row) => row.status === "employer_selected" || row.employerDecision === "selected").length,
    notSelected: rows.filter((row) => row.status === "employer_not_selected" || row.employerDecision === "not_selected").length,
  });

  const needRows = [...input.needs]
    .sort((a, b) => (time(b.createdAt) ?? 0) - (time(a.createdAt) ?? 0))
    .map((need) => {
      const links = byNeed.get(need.id) ?? [];
      const last = Math.max(time(need.updatedAt) ?? 0, ...links.map((link) => time(link.updatedAt) ?? 0));
      return { id: need.id, title: need.title, country: need.country, status: need.status, statusLabel: needStatusLabel(need.status), ...tally(links), lastActivityAt: last ? new Date(last).toISOString() : null };
    });
  const needCounts = new Map<string, number>();
  for (const need of input.needs) needCounts.set(need.status, (needCounts.get(need.status) ?? 0) + 1);
  const ownLinks = input.needCandidates.filter((row) => input.needs.some((need) => need.id === row.needId));

  const visibleSubmissions = input.submissions.filter((row) => row.status !== "withdrawn");
  const submissionCounts = new Map<string, number>();
  for (const row of visibleSubmissions) submissionCounts.set(row.status, (submissionCounts.get(row.status) ?? 0) + 1);
  const responseDelays: number[] = [];
  for (const row of visibleSubmissions) {
    const sent = time(row.submittedAt);
    const answered = time(row.lastResponseAt);
    if (sent !== null && answered !== null && answered >= sent) responseDelays.push((answered - sent) / DAY);
  }

  const upcoming = input.interviews
    .filter((row) => row.status === "scheduled" && (time(row.scheduledAt) ?? -Infinity) >= now)
    .map((row) => time(row.scheduledAt)!)
    .sort((a, b) => a - b);

  const viaNeeds = tally(ownLinks);
  const awaitingSubmissions = visibleSubmissions.filter((row) => SUBMISSION_AWAITING.has(row.status)).length;
  const needsInfo = needCounts.get("needs_info") ?? 0;
  return {
    generatedAt: input.now.toISOString(),
    needs: {
      total: input.needs.length,
      open: input.needs.filter((need) => (OPEN_NEED_STATUSES as readonly string[]).includes(need.status)).length,
      needsInfo,
      byStatus: Array.from(needCounts.entries()).map(([status, count]) => ({ status, label: needStatusLabel(status), count })),
      rows: needRows,
    },
    presentedViaNeeds: viaNeeds,
    submissions: {
      total: visibleSubmissions.length,
      awaitingDecision: awaitingSubmissions,
      shortlisted: submissionCounts.get("shortlisted") ?? 0,
      selected: (submissionCounts.get("selected") ?? 0) + (submissionCounts.get("procedure_ready") ?? 0),
      byStatus: PARTNER_SUBMISSION_STATUSES.map((status) => ({ status, label: PARTNER_SUBMISSION_LABELS[status], count: submissionCounts.get(status) ?? 0 })).filter((row) => row.count > 0),
      medianResponseDays: median(responseDelays),
    },
    interviews: {
      pending: input.interviews.filter((row) => PENDING_INTERVIEW_STATUSES.has(row.status)).length,
      upcoming: upcoming.length,
      done: input.interviews.filter((row) => row.status === "done").length,
      nextAt: upcoming.length ? new Date(upcoming[0]).toISOString() : null,
    },
    actions: { profilesAwaitingDecision: awaitingSubmissions + viaNeeds.awaitingDecision, needsAwaitingInfo: needsInfo },
  };
}

/** Libellé employeur d'un statut de candidat sur un besoin (réexport pour l'écran). */
export const employerNeedCandidateLabel = (status: string) => EMPLOYER_STATUS_LABELS[status as NeedCandidateStatus] ?? status;

// ─── Universités ──────────────────────────────────────────────────────────────────────────────────────────────────────

/** Statuts qui supposent un dépôt de 3M auprès de l'établissement. */
export const UNIVERSITY_VISIBLE_STATUSES = ["submitted_to_institution", "offer_conditional", "offer_unconditional", "deposit_paid", "admission_letter_received", "visa_phase"] as const;
/** Vérification 3M avant dépôt : jamais montrée en détail à l'établissement. */
export const UNIVERSITY_PRE_TRANSMISSION_STATUSES = ["submitted_to_agency", "agency_review", "documents_requested"] as const;
const VISIBLE_SET = new Set<string>(UNIVERSITY_VISIBLE_STATUSES);
const PRE_SET = new Set<string>(UNIVERSITY_PRE_TRANSMISSION_STATUSES);
const TRANSMISSION_ACTIONS = new Set(UNIVERSITY_VISIBLE_STATUSES.map((status) => `status:${status}`));

export const UNIVERSITY_APPLICATION_LABELS: Record<string, Bilingual> = {
  submitted_to_institution: { fr: "Déposée — décision de l’établissement attendue", en: "Filed — awaiting your decision" },
  offer_conditional: { fr: "Admission sous conditions", en: "Conditional offer" },
  offer_unconditional: { fr: "Admission confirmée", en: "Unconditional offer" },
  deposit_paid: { fr: "Acompte réglé", en: "Deposit paid" },
  admission_letter_received: { fr: "Lettre d’admission reçue", en: "Admission letter received" },
  visa_phase: { fr: "Étape visa études", en: "Study visa stage" },
  rejected: { fr: "Non retenue", en: "Not admitted" },
  withdrawn: { fr: "Retirée par le candidat", en: "Withdrawn by the candidate" },
};

/** « Awa Ndiaye Fall » → « Awa N. » : même règle que la fiche synthèse (jamais le nom complet). */
export function partnerIdentity(fullName: string | null | undefined): string {
  const parts = String(fullName ?? "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "Candidat";
  const first = parts[0].charAt(0).toUpperCase() + parts[0].slice(1).toLowerCase();
  return parts.length > 1 ? `${first} ${parts[1].charAt(0).toUpperCase()}.` : first;
}

/** Référence neutre de candidature pour l'établissement (aucune donnée personnelle). */
export const universityApplicationCode = (id: number) => `3M-ADM-${String(Math.trunc(id)).padStart(5, "0")}`;

export type UniversityApplicationInput = {
  id: number;
  status: string;
  fullName: string;
  nationality: string | null;
  programName: string;
  intakeLabel: string;
  institutionReference: string | null;
  submittedAt: DateLike;
  lastStatusAt: DateLike;
};
export type UniversityEventInput = { applicationId: number; action: string; at: DateLike };

export type UniversityOverview = {
  generatedAt: string;
  /** Candidatures en vérification chez 3M (avant dépôt) : un compteur, aucun profil. */
  inVerification: number;
  totals: { filed: number; awaitingDecision: number; admitted: number; notAdmitted: number };
  byStatus: Array<{ status: string; label: Bilingual; count: number }>;
  /** Délai moyen (jours) entre le dépôt par 3M et la décision de l'établissement (admission ou refus). */
  averageDecisionDays: number | null;
  decisionsMeasured: number;
  applications: Array<{
    code: string; identity: string; nationality: string | null; programName: string; intakeLabel: string;
    status: string; statusLabel: Bilingual; filedAt: string | null; lastStatusAt: string | null; institutionReference: string | null;
  }>;
};

export function buildUniversityOverview(input: { now: Date; applications: UniversityApplicationInput[]; events: UniversityEventInput[] }): UniversityOverview {
  const eventsByApp = new Map<number, UniversityEventInput[]>();
  for (const event of input.events) {
    if (time(event.at) === null) continue;
    eventsByApp.set(event.applicationId, [...(eventsByApp.get(event.applicationId) ?? []), event]);
  }
  let inVerification = 0;
  const decisionDelays: number[] = [];
  const rows: UniversityOverview["applications"] = [];
  for (const application of input.applications) {
    const events = (eventsByApp.get(application.id) ?? []).sort((a, b) => time(a.at)! - time(b.at)!);
    const filedEvent = events.find((event) => TRANSMISSION_ACTIONS.has(event.action));
    const wasFiled = VISIBLE_SET.has(application.status) || Boolean(filedEvent);
    if (PRE_SET.has(application.status)) { inVerification += 1; continue; }
    // Une candidature refusée ou retirée AVANT tout dépôt reste interne à 3M.
    if (!wasFiled) continue;
    const filedAt = filedEvent ? time(filedEvent.at) : time(application.lastStatusAt);
    const decision = filedAt === null ? undefined : events.find((event) => ["status:offer_conditional", "status:offer_unconditional", "status:rejected"].includes(event.action) && time(event.at)! >= filedAt);
    if (decision && filedAt !== null) decisionDelays.push((time(decision.at)! - filedAt) / DAY);
    rows.push({
      code: universityApplicationCode(application.id),
      identity: partnerIdentity(application.fullName),
      nationality: application.nationality?.trim() || null,
      programName: application.programName,
      intakeLabel: application.intakeLabel,
      status: application.status,
      statusLabel: UNIVERSITY_APPLICATION_LABELS[application.status] ?? { fr: application.status, en: application.status },
      filedAt: filedAt === null ? null : new Date(filedAt).toISOString(),
      lastStatusAt: iso(application.lastStatusAt),
      institutionReference: application.institutionReference?.trim() || null,
    });
  }
  rows.sort((a, b) => (time(b.lastStatusAt) ?? 0) - (time(a.lastStatusAt) ?? 0));
  const counts = new Map<string, number>();
  for (const row of rows) counts.set(row.status, (counts.get(row.status) ?? 0) + 1);
  const admittedStatuses = ["offer_conditional", "offer_unconditional", "deposit_paid", "admission_letter_received", "visa_phase"];
  return {
    generatedAt: input.now.toISOString(),
    inVerification,
    totals: {
      filed: rows.length,
      awaitingDecision: counts.get("submitted_to_institution") ?? 0,
      admitted: admittedStatuses.reduce((sum, status) => sum + (counts.get(status) ?? 0), 0),
      notAdmitted: counts.get("rejected") ?? 0,
    },
    byStatus: Object.keys(UNIVERSITY_APPLICATION_LABELS).map((status) => ({ status, label: UNIVERSITY_APPLICATION_LABELS[status], count: counts.get(status) ?? 0 })).filter((row) => row.count > 0),
    averageDecisionDays: mean(decisionDelays),
    decisionsMeasured: decisionDelays.length,
    applications: rows,
  };
}

/** Validité du lien privé de suivi d'une université (renouvelable par 3M). */
export const UNIVERSITY_LINK_VALIDITY_DAYS = 180;
export const UNIVERSITY_SPACE_PATH = "/universites-partenaires/suivi";
/** Un lien de suivi n'est remis qu'à un établissement dont la collaboration est engagée et dont la fiche catalogue est reliée. */
export const UNIVERSITY_LINK_ALLOWED_STATUSES = ["agreement_in_progress", "active"] as const;
