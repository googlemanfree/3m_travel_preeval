/**
 * Rapport hebdomadaire automatique à l'équipe : inscriptions par canal, fuite de l'entonnoir, dossiers bloqués, e-mails en échec.
 * Réglage et dernier envoi dans agency_settings (« weekly_report_settings »). Aucun envoi tant qu'aucune adresse n'est enregistrée et activée.
 */

import { isReportWindow, isoWeekKey, renderWeeklyReportHtml, renderWeeklyReportText, WEEKLY_REPORT_SUBJECT, type WeeklyReport } from "../../shared/weeklyReport";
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

export type WeeklyReportSettings = { enabled: boolean; emails: string[]; lastSentWeek: string | null; lastSentAt: string | null };

export async function readWeeklyReportSettings(db: Db): Promise<WeeklyReportSettings> {
  try {
    const parsed = JSON.parse((await readDraftSetting(db, WEEKLY_REPORT_KEY)) ?? "{}") as Partial<WeeklyReportSettings>;
    return { enabled: Boolean(parsed.enabled), emails: Array.isArray(parsed.emails) ? parsed.emails.filter((item) => typeof item === "string") : [], lastSentWeek: parsed.lastSentWeek ?? null, lastSentAt: parsed.lastSentAt ?? null };
  } catch {
    return { enabled: false, emails: [], lastSentWeek: null, lastSentAt: null };
  }
}

export async function saveWeeklyReportSettings(db: Db, input: { enabled: boolean; emails: string[] }): Promise<WeeklyReportSettings> {
  const current = await readWeeklyReportSettings(db);
  const emails = Array.from(new Set(input.emails.map((email) => email.trim().toLowerCase()).filter(Boolean))).slice(0, MAX_RECIPIENTS);
  const next = { ...current, enabled: input.enabled && emails.length > 0, emails };
  await writeDraftSetting(db, WEEKLY_REPORT_KEY, JSON.stringify(next));
  return next;
}

export async function buildWeeklyReport(db: Db, now: Date = new Date()): Promise<WeeklyReport> {
  const [week, fortnight, emailLogs, board] = await Promise.all([
    loadRegistrationFunnel(db, { days: 7, now }),
    loadRegistrationFunnel(db, { days: 14, now }),
    summarizeEmailLogs(db, now),
    loadCircuitBoard(db, now),
  ]);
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

/** Un passage : envoie le rapport le lundi matin, une seule fois par semaine ISO, si le réglage est activé. */
export async function runWeeklyReport(db: Db, now: Date = new Date()): Promise<{ sent: number; skipped: string | null }> {
  const settings = await readWeeklyReportSettings(db);
  if (!settings.enabled || !settings.emails.length) return { sent: 0, skipped: "désactivé" };
  if (!isReportWindow(now)) return { sent: 0, skipped: "hors fenêtre" };
  const week = isoWeekKey(now);
  if (settings.lastSentWeek === week) return { sent: 0, skipped: "déjà envoyé cette semaine" };
  // On marque la semaine AVANT l'envoi : une panne en cours de route ne doit jamais provoquer de doublon.
  await writeDraftSetting(db, WEEKLY_REPORT_KEY, JSON.stringify({ ...settings, lastSentWeek: week, lastSentAt: now.toISOString() }));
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
