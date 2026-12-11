/**
 * Rapport hebdomadaire automatique à l'équipe : inscriptions par canal, fuite de l'entonnoir, dossiers en cours, relances
 * (alertes de relance + rappels automatiques), blocages (dossiers bloqués, passeports, relevés bancaires), e-mails en échec.
 * Réglage et dernier envoi dans agency_settings (« weekly_report_settings »). Tant que le réglage n'a jamais été enregistré,
 * le rapport part à l'adresse de l'équipe (hello@) ; un administrateur peut changer les destinataires ou le couper.
 * Envoi : le lundi, par la tâche quotidienne (document-reminders) et par la minuterie interne, une seule fois par semaine ISO.
 */

import { and, eq, gte, isNull, like } from "drizzle-orm";
import { agencyDossiers, applications, emailDeliveryLogs } from "../../drizzle/schema";
import { BANK_STATEMENT_SUBJECT_PREFIX, bankValidityStatus, isBankStatementLabel } from "../../shared/bankStatementValidity";
import { CLOSED_STAGES } from "../../shared/adminTracking";
import { buildCorridorStats, buildWeeklyCountryDigest } from "../../shared/corridorStats";
import { OFFICIAL_DEADLINE_SUBJECT_PREFIX, countDeadlinesByKind } from "../../shared/officialDeadlines";
import { countryNameFr } from "../../shared/publicJobOffers";
import { loadCorridorInputs } from "./corridorStatsLoader";
import { DOSSIER_STAGES, dossierStageOf } from "../../shared/dossierStages";
import { DEFAULT_FOLLOW_UP_DAYS, FOLLOW_UP_KIND_LABELS } from "../../shared/followUpAlerts";
import { PASSPORT_RENEWAL_SUBJECT_PREFIX } from "../../shared/passportRenewalReminder";
import { isReportDay, isReportWindow, isoWeekKey, renderWeeklyReportHtml, renderWeeklyReportText, WEEKLY_REPORT_SUBJECT, type WeeklyReport } from "../../shared/weeklyReport";
import { loadApprovedBankRequirementsWithoutDate, loadBankValidityDue } from "./bankStatementValidityStore";
import { REMINDER_SUBJECT_PREFIX } from "./documentReminders";
import { loadFollowUpAlerts } from "./followUpAlertsLoader";
import { loadPassportAlerts } from "./passportAlerts";
import { RECRUITMENT_TEAM_EMAIL } from "./recruitmentRelay";
import { sendEmail } from "../_core/email";
import { readDraftSetting, writeDraftSetting } from "./documentDrafts";
import { summarizeEmailLogs } from "./emailDeliverability";
import { loadCircuitBoard } from "./procedureCircuit";
import { loadRegistrationFunnel } from "./registrationFunnel";
import type { getDb } from "../db";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;
export const WEEKLY_REPORT_KEY = "weekly_report_settings";
export const MAX_RECIPIENTS = 10;
const STUCK_DAYS = 14;

/** Destinataire par défaut tant qu'aucun administrateur n'a enregistré de réglage : la boîte de l'équipe. */
export const DEFAULT_WEEKLY_REPORT_EMAIL = RECRUITMENT_TEAM_EMAIL;

export type WeeklyReportSettings = { enabled: boolean; emails: string[]; lastSentWeek: string | null; lastSentAt: string | null; isDefault?: boolean };

export async function readWeeklyReportSettings(db: Db): Promise<WeeklyReportSettings> {
  try {
    const raw = await readDraftSetting(db, WEEKLY_REPORT_KEY);
    const parsed = JSON.parse(raw ?? "{}") as Partial<WeeklyReportSettings>;
    // Jamais réglé (ou seulement marqué « envoyé » par un passage par défaut) : l'équipe reçoit le rapport à hello@.
    if (!raw || (!Array.isArray(parsed.emails) && parsed.enabled === undefined)) {
      return { enabled: true, emails: [DEFAULT_WEEKLY_REPORT_EMAIL], lastSentWeek: parsed.lastSentWeek ?? null, lastSentAt: parsed.lastSentAt ?? null, isDefault: true };
    }
    return { enabled: Boolean(parsed.enabled), emails: Array.isArray(parsed.emails) ? parsed.emails.filter((item) => typeof item === "string") : [], lastSentWeek: parsed.lastSentWeek ?? null, lastSentAt: parsed.lastSentAt ?? null };
  } catch {
    return { enabled: false, emails: [], lastSentWeek: null, lastSentAt: null };
  }
}

export async function saveWeeklyReportSettings(db: Db, input: { enabled: boolean; emails: string[] }): Promise<WeeklyReportSettings> {
  const current = await readWeeklyReportSettings(db);
  const emails = Array.from(new Set(input.emails.map((email) => email.trim().toLowerCase()).filter(Boolean))).slice(0, MAX_RECIPIENTS);
  const { isDefault: _default, ...rest } = current;
  const next = { ...rest, enabled: input.enabled && emails.length > 0, emails };
  await writeDraftSetting(db, WEEKLY_REPORT_KEY, JSON.stringify(next));
  return next;
}

const optional = async <T,>(label: string, run: () => Promise<T>): Promise<T | undefined> => {
  try { return await run(); } catch (error) {
    console.warn(`[rapport-hebdo] section « ${label} » indisponible :`, error instanceof Error ? error.message : error);
    return undefined;
  }
};

/** Dossiers en cours (non supprimés, ni approuvés ni refusés), par étape du vocabulaire commun ; nouveaux sur 7 jours. */
async function loadOpenDossiers(db: Db, now: Date): Promise<NonNullable<WeeklyReport["dossiers"]>> {
  const since = new Date(now.getTime() - 7 * 86_400_000);
  const [online, agency] = await Promise.all([
    db.select({ status: applications.dossierStatus, createdAt: applications.createdAt }).from(applications).where(isNull(applications.deletedAt)).limit(20000),
    db.select({ status: agencyDossiers.status, createdAt: agencyDossiers.createdAt }).from(agencyDossiers).where(isNull(agencyDossiers.deletedAt)).limit(20000),
  ]);
  const counts = new Map<string, number>();
  let open = 0; let newThisWeek = 0;
  for (const row of [...online, ...agency]) {
    const stage = dossierStageOf(row.status ?? "");
    if (row.createdAt && new Date(row.createdAt).getTime() >= since.getTime()) newThisWeek += 1;
    if (CLOSED_STAGES.includes(stage)) continue;
    open += 1;
    counts.set(stage, (counts.get(stage) ?? 0) + 1);
  }
  return { open, newThisWeek, byStage: DOSSIER_STAGES.filter((stage) => counts.get(stage.id)).map((stage) => ({ label: stage.label, count: counts.get(stage.id) ?? 0 })) };
}

/** Rappels automatiques réellement partis sur 7 jours (journal des e-mails, par préfixe d'objet). */
async function countAutomaticReminders(db: Db, now: Date): Promise<{ documents: number; passport: number; bankStatement: number; officialDeadline: number }> {
  const since = new Date(now.getTime() - 7 * 86_400_000);
  const countFor = async (prefix: string) => (await db.select({ id: emailDeliveryLogs.id }).from(emailDeliveryLogs).where(and(like(emailDeliveryLogs.subject, `${prefix}%`), eq(emailDeliveryLogs.status, "sent"), gte(emailDeliveryLogs.createdAt, since))).limit(5000)).length;
  const [documents, passport, bankStatement, officialDeadline] = await Promise.all([countFor(REMINDER_SUBJECT_PREFIX), countFor(PASSPORT_RENEWAL_SUBJECT_PREFIX), countFor(BANK_STATEMENT_SUBJECT_PREFIX), countFor(OFFICIAL_DEADLINE_SUBJECT_PREFIX)]);
  return { documents, passport, bankStatement, officialDeadline };
}

async function loadFollowUpSection(db: Db, now: Date): Promise<NonNullable<WeeklyReport["followUps"]>> {
  const [{ alerts, counts }, automatic] = await Promise.all([loadFollowUpAlerts(db, { staleDays: DEFAULT_FOLLOW_UP_DAYS, now, limit: 200 }), countAutomaticReminders(db, now)]);
  return {
    staleDays: DEFAULT_FOLLOW_UP_DAYS,
    missingDocuments: counts.missing_documents,
    universityPending: counts.university_pending,
    top: alerts.slice(0, 5).map((alert) => ({ fullName: alert.fullName, reference: alert.reference, reason: FOLLOW_UP_KIND_LABELS[alert.kind], idleDays: alert.idleDays })),
    automatic,
  };
}

async function loadValiditySection(db: Db, now: Date): Promise<NonNullable<WeeklyReport["validity"]>> {
  const horizon = new Date(now.getTime() + 14 * 86_400_000).toISOString().slice(0, 10);
  const [passports, bank, withoutDate] = await Promise.all([
    loadPassportAlerts(db, now).catch(() => []),
    loadBankValidityDue(db, horizon).catch(() => []),
    loadApprovedBankRequirementsWithoutDate(db, isBankStatementLabel),
  ]);
  const states = bank.map((row) => bankValidityStatus(row.validUntil, now)?.status);
  return { passportAlerts: passports.length, bankExpired: states.filter((state) => state === "expired").length, bankSoon: states.filter((state) => state === "soon").length, bankWithoutDate: withoutDate.length };
}

/** Seuil « bloqué » du rapport par pays (jours sans action) et période des délais moyens (plus stable qu'une semaine). */
export const COUNTRY_STALE_DAYS = 14;
export const COUNTRY_AVERAGE_DAYS = 90;

/** Par pays : avancés cette semaine, bloqués, délais moyens. Mêmes calculs que l'onglet « Pays et corridors ». */
async function loadCountrySection(db: Db, now: Date): Promise<NonNullable<WeeklyReport["byCountry"]>> {
  const inputs = await loadCorridorInputs(db, now);
  const common = { now, staleDays: COUNTRY_STALE_DAYS, dossiers: inputs.dossiers, transitions: inputs.transitions, countryLabel: countryNameFr };
  return buildWeeklyCountryDigest(buildCorridorStats({ ...common, periodDays: 7 }), buildCorridorStats({ ...common, periodDays: COUNTRY_AVERAGE_DAYS }));
}

export async function buildWeeklyReport(db: Db, now: Date = new Date()): Promise<WeeklyReport> {
  const [week, fortnight, emailLogs, board, dossiers, followUps, validity, byCountry] = await Promise.all([
    loadRegistrationFunnel(db, { days: 7, now }),
    loadRegistrationFunnel(db, { days: 14, now }),
    summarizeEmailLogs(db, now),
    loadCircuitBoard(db, now),
    optional("dossiers", () => loadOpenDossiers(db, now)),
    optional("relances", () => loadFollowUpSection(db, now)),
    optional("validité des pièces", () => loadValiditySection(db, now)),
    optional("par pays", () => loadCountrySection(db, now)),
  ]);
  const officialByKind = countDeadlinesByKind(board.deadlines);
  const stage = (key: string) => week.stages.find((item) => item.key === key)?.count ?? 0;
  const stuck = board.rows.filter((row) => row.daysInStep >= STUCK_DAYS && row.stepKey !== "unknown").sort((a, b) => b.daysInStep - a.daysInStep).slice(0, 5);
  return {
    generatedAt: now.toISOString(),
    periodDays: 7,
    registrations: { total: week.total, previous: Math.max(0, fortnight.total - week.total), activated: stage("activated"), opened: stage("opened"), signed: stage("signed") },
    biggestLoss: week.biggestLoss,
    bySource: week.bySource.map((row) => ({ label: row.label, registered: row.registered, activated: row.activated, opened: row.opened, openedRate: row.openedRate })),
    email: { sent: emailLogs.sent, failed: emailLogs.failed, failureRate: emailLogs.failureRate, topReason: emailLogs.reasons[0]?.reason ?? null },
    blocked: { incoherent: board.incoherent.length, overdueDeadlines: board.deadlines.filter((item) => item.state === "overdue").length, stuck: stuck.map((row) => ({ fullName: row.fullName, dossierNumber: row.dossierNumber, stepLabel: row.stepLabel, daysInStep: row.daysInStep })) },
    ...(dossiers ? { dossiers } : {}),
    ...(followUps ? { followUps } : {}),
    ...(validity ? { validity } : {}),
    officialDeadlines: { overdue: board.deadlines.filter((item) => item.state === "overdue").length, soon: board.deadlines.filter((item) => item.state === "soon").length, byKind: officialByKind.map(({ label, overdue, soon }) => ({ label, overdue, soon })) },
    ...(byCountry ? { byCountry } : {}),
  };
}

export async function sendWeeklyReport(db: Db, recipients: string[], now: Date = new Date()): Promise<{ sent: number; failed: number }> {
  const report = await buildWeeklyReport(db, now);
  const html = renderWeeklyReportHtml(report);
  let sent = 0; let failed = 0;
  for (const to of recipients) {
    try { await sendEmail({ to, subject: WEEKLY_REPORT_SUBJECT, html, brand: false }); sent += 1; } catch { failed += 1; }
  }
  return { sent, failed };
}

/**
 * Un passage : envoie le rapport le lundi, une seule fois par semaine ISO, si le réglage est activé.
 * Minuterie interne : lundi 6 h–10 h (Douala). Tâche quotidienne (wholeMonday) : tout le lundi, elle ne passe qu'une fois.
 * En aperçu (dryRun), rien n'est envoyé ni marqué.
 */
export async function runWeeklyReport(db: Db, now: Date = new Date(), options: { wholeMonday?: boolean; dryRun?: boolean } = {}): Promise<{ sent: number; skipped: string | null }> {
  const settings = await readWeeklyReportSettings(db);
  if (!settings.enabled || !settings.emails.length) return { sent: 0, skipped: "désactivé" };
  if (!(options.wholeMonday ? isReportDay(now) : isReportWindow(now))) return { sent: 0, skipped: "hors fenêtre" };
  const week = isoWeekKey(now);
  if (settings.lastSentWeek === week) return { sent: 0, skipped: "déjà envoyé cette semaine" };
  if (options.dryRun) return { sent: 0, skipped: "aperçu" };
  // On marque la semaine AVANT l'envoi : une panne en cours de route ne doit jamais provoquer de doublon.
  // Réglage par défaut : seule la semaine est notée, pour que le destinataire reste « par défaut » (hello@).
  const { isDefault, ...stored } = settings;
  await writeDraftSetting(db, WEEKLY_REPORT_KEY, JSON.stringify(isDefault ? { lastSentWeek: week, lastSentAt: now.toISOString() } : { ...stored, lastSentWeek: week, lastSentAt: now.toISOString() }));
  const result = await sendWeeklyReport(db, settings.emails, now);
  return { sent: result.sent, skipped: null };
}

let timer: ReturnType<typeof setInterval> | null = null;
export function startWeeklyReportAuto(): void {
  if (timer || (process.env.WEEKLY_REPORT_AUTO || "").toLowerCase() === "off") return;
  const run = async () => {
    try {
      const { getDb } = await import("../db");
      const db = await getDb();
      if (!db) return;
      const { sent } = await runWeeklyReport(db);
      if (sent > 0) console.log(`[rapport-hebdo] ${sent} rapport(s) envoyé(s)`);
    } catch (error) {
      console.warn("[rapport-hebdo] passage impossible :", error instanceof Error ? error.message : error);
    }
  };
  setTimeout(() => void run(), 420_000).unref?.();
  timer = setInterval(() => void run(), 30 * 60 * 1000);
  timer.unref?.();
}

export { renderWeeklyReportText };
