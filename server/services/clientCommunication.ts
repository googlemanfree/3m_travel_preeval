/**
 * Bureau « Communication » : ce qui demande une réponse ou un signe de l'agence, et point d'étape automatique vers les clients.
 * Lecture seule pour le bureau ; le point d'étape écrit une notification et un compteur par client (agency_settings).
 */

import { and, eq, inArray, isNotNull, isNull, lt, sql } from "drizzle-orm";
import { agencySettings, candidateFiles, candidateMessages, candidates, documentClarificationRequests } from "../../drizzle/schema";
import { clientNotifications } from "../../drizzle/caseTrackingSchema";
import { candidateNotificationPrefs } from "../../drizzle/remoteSupportSchema";
import { isWithinSendWindow } from "../../shared/bilanRelanceAuto";
import type { ClientLanguage } from "../../shared/clientCase";
import { buildProgressUpdate, formatWait, messageWait, planProgressUpdate, silenceState, type WaitLevel } from "../../shared/clientCommunication";
import { procedureStageLabel, silenceTargetDays } from "../../shared/procedureStages";
import { firstName } from "../../shared/remoteSupport";
import { toE164WhatsApp } from "../../shared/whatsappPhone";
import { sendClientNotificationEmail } from "../emailService";
import type { getDb } from "../db";
import { isWhatsAppConfigured, sendWhatsAppMessage } from "../whatsappService";
import { loadCandidateProcedures } from "./candidateProcedure";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

export const PROGRESS_UPDATE_PREFIX = "progress_update:";
export const PROGRESS_AUTO_SETTING = "progress_update_auto";
export const PROGRESS_UPDATE_NOTIFICATION = "progress_update";
export const PROGRESS_BATCH = 20;

const siteUrl = () => (process.env.SITE_URL || process.env.VITE_SITE_URL || "https://www.3mtravelagency.com").replace(/\/+$/, "");
const rows = <T,>(result: unknown): T[] => ((Array.isArray(result) && Array.isArray(result[0]) ? result[0] : result) as T[]) ?? [];

export type UnansweredMessage = { candidateId: number; fullName: string; email: string; dossierRef: string | null; waitingHours: number; waitLabel: string; level: WaitLevel; preview: string; at: string };
export type SilentDossier = { candidateId: number; fullName: string; dossierRef: string; status: string; procedure: string | null; days: number; target: number; over: number; lastContactAt: string | null };
export type OverdueRequest = { id: number; candidateId: number; fullName: string; documentLabel: string; overdueHours: number };

export async function loadCommunicationDesk(db: Db, now: Date = new Date()): Promise<{
  unanswered: UnansweredMessage[];
  silent: SilentDossier[];
  overdueRequests: OverdueRequest[];
  counts: { unanswered: number; lateMessages: number; silent: number; overdueRequests: number };
}> {
  // Dernier message de chaque client : il compte s'il vient du client (aucune réponse de l'équipe depuis).
  const lastRows = rows<{ candidateId: number; content: string; createdAt: Date | string; fullName: string; email: string; activeDossierNumber: string | null }>(await db.execute(sql`
    SELECT m.candidateId AS candidateId, m.content AS content, m.createdAt AS createdAt, c.fullName AS fullName, c.email AS email, c.activeDossierNumber AS activeDossierNumber
    FROM candidate_messages m
    JOIN (SELECT candidateId, MAX(id) AS lastId FROM candidate_messages GROUP BY candidateId) l ON l.lastId = m.id
    JOIN candidates c ON c.id = m.candidateId
    WHERE m.senderRole = 'candidate' AND c.deletedAt IS NULL
    ORDER BY m.createdAt ASC LIMIT 200`));
  const unanswered: UnansweredMessage[] = lastRows.map((row) => {
    const wait = messageWait(row.createdAt, now);
    return {
      candidateId: row.candidateId, fullName: row.fullName, email: row.email, dossierRef: row.activeDossierNumber ?? null,
      waitingHours: Math.round(wait.hours), waitLabel: formatWait(wait.hours), level: wait.level,
      preview: String(row.content ?? "").replace(/\s+/g, " ").trim().slice(0, 160), at: new Date(row.createdAt).toISOString(),
    };
  }).sort((a, b) => b.waitingHours - a.waitingHours);

  // Silence de l'agence : dossiers actifs dont le dernier contact (message du conseiller ou notification) dépasse le délai de l'étape.
  const active = await db
    .select({ id: candidates.id, fullName: candidates.fullName, email: candidates.email, status: candidates.dossierStatus, ref: candidates.activeDossierNumber, since: candidates.activeDossierSetAt, createdAt: candidates.createdAt })
    .from(candidates)
    .where(and(isNull(candidates.deletedAt), isNotNull(candidates.activeDossierNumber), inArray(candidates.dossierStatus, ["nouveau", "evaluation", "documents", "traitement", "soumis"])))
    .limit(600);
  const ids = active.map((row) => row.id);
  const contact = new Map<number, Date>();
  if (ids.length > 0) {
    const lastAdvisor = rows<{ candidateId: number; at: Date | string }>(await db.execute(sql`SELECT candidateId, MAX(createdAt) AS at FROM candidate_messages WHERE senderRole = 'advisor' AND candidateId IN (${sql.join(ids.map((id) => sql`${id}`), sql`, `)}) GROUP BY candidateId`));
    const lastNotice = rows<{ candidateId: number; at: Date | string }>(await db.execute(sql`SELECT candidateId, MAX(createdAt) AS at FROM client_notifications WHERE candidateId IN (${sql.join(ids.map((id) => sql`${id}`), sql`, `)}) GROUP BY candidateId`));
    for (const row of [...lastAdvisor, ...lastNotice]) {
      const at = new Date(row.at);
      if (!contact.has(row.candidateId) || at > (contact.get(row.candidateId) as Date)) contact.set(row.candidateId, at);
    }
  }
  // Le délai dépend de la procédure du dossier (pays + type de visa) : un e-Visa se suit de plus près qu'une attente chez des employeurs.
  const procedures = await loadCandidateProcedures(db, active.map((row) => ({ id: row.id, email: row.email }))).catch(() => new Map());
  const silent: SilentDossier[] = active.flatMap((row) => {
    const last = contact.get(row.id) ?? null;
    const procedure = procedures.get(row.id)?.label ?? null;
    const state = silenceState({ status: row.status, lastContactAt: last, since: row.since ?? row.createdAt, now, targetDays: silenceTargetDays(row.status, procedure) });
    return state?.overdue ? [{ candidateId: row.id, fullName: row.fullName, dossierRef: row.ref as string, status: row.status, procedure, days: state.days, target: state.target, over: state.over, lastContactAt: last ? last.toISOString() : null }] : [];
  }).sort((a, b) => b.over - a.over).slice(0, 100);

  const overdue = await db
    .select({ id: documentClarificationRequests.id, candidateId: documentClarificationRequests.candidateId, label: documentClarificationRequests.documentLabel, dueAt: documentClarificationRequests.dueAt, fullName: candidates.fullName })
    .from(documentClarificationRequests)
    .innerJoin(candidates, eq(candidates.id, documentClarificationRequests.candidateId))
    .where(and(eq(documentClarificationRequests.status, "pending"), isNotNull(documentClarificationRequests.dueAt), lt(documentClarificationRequests.dueAt, now)))
    .limit(100);
  const overdueRequests: OverdueRequest[] = overdue.map((row) => ({ id: row.id, candidateId: row.candidateId, fullName: row.fullName, documentLabel: row.label, overdueHours: Math.round((now.getTime() - new Date(row.dueAt as Date).getTime()) / 3_600_000) })).sort((a, b) => b.overdueHours - a.overdueHours);

  return {
    unanswered, silent, overdueRequests,
    counts: { unanswered: unanswered.length, lateMessages: unanswered.filter((item) => item.level !== "ok").length, silent: silent.length, overdueRequests: overdueRequests.length },
  };
}

// ── Point d'étape automatique ───────────────────────────────────────────────
/** Désactivé par défaut : c'est un nouveau message envoyé à tous les clients actifs, l'administrateur l'active en connaissance de cause. */
export async function isProgressUpdateEnabled(db: Db): Promise<boolean> {
  if ((process.env.PROGRESS_UPDATE_AUTO || "").toLowerCase() === "off") return false;
  const [row] = await db.select({ value: agencySettings.settingValue }).from(agencySettings).where(eq(agencySettings.settingKey, PROGRESS_AUTO_SETTING)).limit(1);
  return (row?.value ?? "off").toLowerCase() === "on";
}

export async function setProgressUpdateEnabled(db: Db, enabled: boolean): Promise<void> {
  const [existing] = await db.select({ id: agencySettings.id }).from(agencySettings).where(eq(agencySettings.settingKey, PROGRESS_AUTO_SETTING)).limit(1);
  const value = enabled ? "on" : "off";
  if (existing) await db.update(agencySettings).set({ settingValue: value }).where(eq(agencySettings.id, existing.id));
  else await db.insert(agencySettings).values({ settingKey: PROGRESS_AUTO_SETTING, settingValue: value });
}

export type ProgressUpdateReport = { enabled: boolean; dryRun: boolean; due: number; deferred: number; sent: number; outcomes: Array<{ candidateId: number; emailSent: boolean; whatsappSent: boolean; notified: boolean }> };

const inQuietHours = (from: number | null, to: number | null, now: Date): boolean => {
  if (from == null || to == null || from === to) return false;
  const hour = (now.getUTCHours() + 1) % 24; // heure de Yaoundé (UTC+1)
  return from < to ? hour >= from && hour < to : hour >= from || hour < to;
};

export async function runProgressUpdates(db: Db, options: { dryRun?: boolean; now?: Date; ignoreWindow?: boolean; force?: boolean } = {}): Promise<ProgressUpdateReport> {
  const now = options.now ?? new Date();
  const dryRun = Boolean(options.dryRun);
  const enabled = await isProgressUpdateEnabled(db);
  const report: ProgressUpdateReport = { enabled, dryRun, due: 0, deferred: 0, sent: 0, outcomes: [] };
  // L'aperçu (dryRun) fonctionne même désactivé : il montre combien de clients recevraient un point d'étape.
  if (!enabled && !dryRun) return report;
  if (!dryRun && !options.ignoreWindow && !isWithinSendWindow(now)) return report;

  const active = await db
    .select({ id: candidates.id, fullName: candidates.fullName, email: candidates.email, phone: candidates.phone, status: candidates.dossierStatus, ref: candidates.activeDossierNumber, language: candidates.preferredLanguage })
    .from(candidates)
    .where(and(isNull(candidates.deletedAt), isNotNull(candidates.activeDossierNumber), inArray(candidates.dossierStatus, ["nouveau", "evaluation", "documents", "traitement", "soumis"])))
    .limit(600);
  const ids = active.map((row) => row.id);
  if (ids.length === 0) return report;
  const idList = sql.join(ids.map((id) => sql`${id}`), sql`, `);
  const lastAdvisor = rows<{ candidateId: number; at: Date | string }>(await db.execute(sql`SELECT candidateId, MAX(createdAt) AS at FROM candidate_messages WHERE senderRole = 'advisor' AND candidateId IN (${idList}) GROUP BY candidateId`));
  const lastNotice = rows<{ candidateId: number; at: Date | string }>(await db.execute(sql`SELECT candidateId, MAX(createdAt) AS at FROM client_notifications WHERE candidateId IN (${idList}) GROUP BY candidateId`));
  const contact = new Map<number, Date>();
  for (const row of [...lastAdvisor, ...lastNotice]) {
    const at = new Date(row.at);
    if (!contact.has(row.candidateId) || at > (contact.get(row.candidateId) as Date)) contact.set(row.candidateId, at);
  }
  const prefsRows = await db.select().from(candidateNotificationPrefs).where(inArray(candidateNotificationPrefs.candidateId, ids));
  const prefs = new Map(prefsRows.map((row) => [row.candidateId, row] as const));
  const counterRows = await db.select({ key: agencySettings.settingKey, value: agencySettings.settingValue }).from(agencySettings).where(inArray(agencySettings.settingKey, ids.map((id) => `${PROGRESS_UPDATE_PREFIX}${id}`)));
  const lastUpdate = new Map(counterRows.map((row) => [Number(String(row.key).slice(PROGRESS_UPDATE_PREFIX.length)), row.value ? new Date(row.value) : null] as const));

  const planned = active.filter((row) => planProgressUpdate({ hasActiveDossier: true, status: row.status, lastProgressUpdateAt: lastUpdate.get(row.id) ?? null, lastAgencyContactAt: contact.get(row.id) ?? null, optedOut: prefs.get(row.id)?.emailEnabled === 0 && prefs.get(row.id)?.whatsappOptIn !== 1 }, now).due);
  const batch = planned.slice(0, PROGRESS_BATCH);
  report.due = batch.length;
  report.deferred = Math.max(0, planned.length - batch.length);
  if (dryRun) return report;

  const batchProcedures = await loadCandidateProcedures(db, batch.map((row) => ({ id: row.id, email: row.email }))).catch(() => new Map());
  for (const row of batch) {
    const pref = prefs.get(row.id);
    if (inQuietHours(pref?.quietFrom ?? null, pref?.quietTo ?? null, now)) { report.deferred += 1; continue; }
    const language: ClientLanguage = row.language === "en" ? "en" : "fr";
    const rejected = await db.select({ id: candidateFiles.id }).from(candidateFiles).where(and(eq(candidateFiles.candidateId, row.id), eq(candidateFiles.status, "rejected"))).limit(20).catch(() => []);
    const pending = await db.select({ id: documentClarificationRequests.id }).from(documentClarificationRequests).where(and(eq(documentClarificationRequests.candidateId, row.id), eq(documentClarificationRequests.status, "pending"))).limit(20).catch(() => []);
    const myTurn: string[] = [];
    if (rejected.length) myTurn.push(language === "en" ? `Resend ${rejected.length} document(s) to replace.` : `Renvoyer ${rejected.length} pièce(s) à remplacer.`);
    if (pending.length) myTurn.push(language === "en" ? `Answer ${pending.length} document request(s) from your adviser.` : `Répondre à ${pending.length} demande(s) de pièce de votre conseiller.`);
    const message = buildProgressUpdate({ language, firstName: firstName(row.fullName), dossierRef: row.ref ?? "", stageLabel: procedureStageLabel(batchProcedures.get(row.id)?.label ?? null, row.status, language), teamDoing: null, myTurn, spaceUrl: `${siteUrl()}/mon-espace` });

    let notified = false;
    try {
      await db.insert(clientNotifications).values({ candidateId: row.id, type: PROGRESS_UPDATE_NOTIFICATION, title: message.title, body: message.body, actionUrl: "/mon-espace" });
      notified = true;
    } catch { /* l'e-mail reste tenté */ }
    let emailSent = false;
    if (pref?.emailEnabled !== 0 && row.email) emailSent = await sendClientNotificationEmail({ to: row.email, fullName: row.fullName, title: message.title, body: message.body, actionUrl: "/mon-espace", sourceLabel: "3M TRAVEL AGENCY" }).catch(() => false);
    let whatsappSent = false;
    // WhatsApp seulement avec l'accord explicite du client (opt-in), comme pour toutes les autres relances.
    if (pref?.whatsappOptIn === 1 && isWhatsAppConfigured() && toE164WhatsApp(row.phone)) whatsappSent = Boolean((await sendWhatsAppMessage(row.phone as string, message.whatsapp).catch(() => ({ success: false }))).success);

    const key = `${PROGRESS_UPDATE_PREFIX}${row.id}`;
    const [existing] = await db.select({ id: agencySettings.id }).from(agencySettings).where(eq(agencySettings.settingKey, key)).limit(1);
    if (existing) await db.update(agencySettings).set({ settingValue: now.toISOString() }).where(eq(agencySettings.id, existing.id));
    else await db.insert(agencySettings).values({ settingKey: key, settingValue: now.toISOString() });
    report.outcomes.push({ candidateId: row.id, emailSent, whatsappSent, notified });
    if (notified || emailSent || whatsappSent) report.sent += 1;
  }
  return report;
}

let timer: ReturnType<typeof setInterval> | null = null;
const INTERVAL_MS = 6 * 60 * 60 * 1000;

/** Démarre le point d'étape automatique (quatre minutes après le démarrage, puis toutes les 6 heures, aux heures de bureau). */
export function startProgressUpdateAuto(): void {
  if (timer || (process.env.PROGRESS_UPDATE_AUTO || "").toLowerCase() === "off") return;
  const run = async () => {
    try {
      const { getDb } = await import("../db");
      const db = await getDb();
      if (!db) return;
      const report = await runProgressUpdates(db);
      if (report.sent > 0) console.log(`[point-etape-auto] ${report.sent} point(s) d'étape envoyé(s), ${report.deferred} en attente`);
    } catch (error) {
      console.warn("[point-etape-auto] passage impossible :", error instanceof Error ? error.message : error);
    }
  };
  setTimeout(() => void run(), 240_000).unref?.();
  timer = setInterval(() => void run(), INTERVAL_MS);
  timer.unref?.();
}

export function stopProgressUpdateAuto(): void {
  if (timer) clearInterval(timer);
  timer = null;
}
