/**
 * Circuit de traitement dynamique : tâches internes générées à chaque étape selon la procédure du dossier, alertes de validité du passeport
 * selon le pays et la procédure. Les tâches sont idempotentes (une étiquette « [auto:étape:clé] » en tête de description évite les doublons).
 */

import { and, desc, eq, inArray, isNotNull, isNull, like, notInArray } from "drizzle-orm";
import { agencyDossiers, agencySettings, applications, candidateFiles, candidates } from "../../drizzle/schema";
import { caseTasks, cases, clientNotifications } from "../../drizzle/caseTrackingSchema";
import { passportExpiryStatus, parsePassportIdentity } from "../../shared/passportIdentity";
import { AUTO_TASK_PREFIX, requiredPassportMonths, tasksForDossier, validateValidityRules, type ValidityRule } from "../../shared/procedureWorkflow";
import { sendClientNotificationEmail } from "../emailService";
import type { getDb } from "../db";
import { loadCandidateProcedures } from "./candidateProcedure";
import { emailAllowed } from "./candidateSecurity";
import { readDraftSetting, writeDraftSetting } from "./documentDrafts";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

export const VALIDITY_RULES_SETTING = "passport_validity_rules";
export const VALIDITY_ALERT_PREFIX = "validity_alert:";

// ── Tâches ──────────────────────────────────────────────────────────────────
export type TaskPlanReport = { dryRun: boolean; casesScanned: number; toCreate: number; created: number };

export async function planProcedureTasks(db: Db, options: { dryRun?: boolean; now?: Date } = {}): Promise<TaskPlanReport> {
  const now = options.now ?? new Date();
  const dryRun = Boolean(options.dryRun);
  const open = await db
    .select({ id: cases.id, country: cases.countryTarget, visaType: cases.visaType, status: cases.currentStatus, assignedAdminId: cases.assignedAdminId, appId: cases.legacyApplicationId, agencyId: cases.legacyAgencyDossierId })
    .from(cases)
    .where(and(isNull(cases.closedAt), isNotNull(cases.candidateId)))
    .limit(800);
  const report: TaskPlanReport = { dryRun, casesScanned: open.length, toCreate: 0, created: 0 };
  if (open.length === 0) return report;

  // L'étape vivante est celle du dossier source (le statut recopié dans « cases » peut être ancien).
  const appIds = open.flatMap((row) => (row.appId ? [row.appId] : []));
  const agencyIds = open.flatMap((row) => (row.agencyId ? [row.agencyId] : []));
  const appStatus = new Map((appIds.length ? await db.select({ id: applications.id, status: applications.dossierStatus }).from(applications).where(inArray(applications.id, appIds)) : []).map((row) => [row.id, row.status] as const));
  const agencyStatus = new Map((agencyIds.length ? await db.select({ id: agencyDossiers.id, status: agencyDossiers.status }).from(agencyDossiers).where(inArray(agencyDossiers.id, agencyIds)) : []).map((row) => [row.id, row.status] as const));

  const existing = await db
    .select({ caseId: caseTasks.caseId, description: caseTasks.description })
    .from(caseTasks)
    .where(and(inArray(caseTasks.caseId, open.map((row) => row.id)), like(caseTasks.description, `${AUTO_TASK_PREFIX}%`)))
    .limit(10000);
  const have = new Set(existing.map((row) => `${row.caseId}|${String(row.description ?? "").split("]")[0]}]`));

  const toInsert: Array<typeof caseTasks.$inferInsert> = [];
  for (const row of open) {
    const status = (row.appId ? appStatus.get(row.appId) : row.agencyId ? agencyStatus.get(row.agencyId) : null) ?? row.status;
    const label = [row.country, row.visaType].filter(Boolean).join(" · ");
    for (const task of tasksForDossier(label, status)) {
      if (have.has(`${row.id}|${task.tag}`)) continue;
      toInsert.push({ caseId: row.id, title: task.title, description: `${task.tag} ${task.description}`, assignedAdminId: row.assignedAdminId ?? null, dueAt: new Date(now.getTime() + task.dueInDays * 86_400_000), taskStatus: "open", createdByAdminId: null });
    }
  }
  report.toCreate = toInsert.length;
  if (dryRun || toInsert.length === 0) return report;
  for (let index = 0; index < toInsert.length; index += 100) await db.insert(caseTasks).values(toInsert.slice(index, index + 100));
  report.created = toInsert.length;
  return report;
}

// ── Validité du passeport ───────────────────────────────────────────────────
export async function readValidityRules(db: Db): Promise<ValidityRule[]> {
  try {
    const raw = await readDraftSetting(db, VALIDITY_RULES_SETTING);
    const parsed = raw ? (JSON.parse(raw) as ValidityRule[]) : [];
    return Array.isArray(parsed) ? parsed.filter((rule) => rule && Number.isInteger(rule.months)) : [];
  } catch {
    return [];
  }
}

export async function saveValidityRules(db: Db, rules: ValidityRule[]): Promise<void> {
  const error = validateValidityRules(rules);
  if (error) throw new Error(error);
  await writeDraftSetting(db, VALIDITY_RULES_SETTING, JSON.stringify(rules.map((rule) => ({ country: rule.country?.trim() || null, kind: rule.kind ?? null, months: rule.months }))));
}

export type ValidityAlert = {
  candidateId: number; fullName: string; email: string; dossierRef: string | null; procedure: string | null;
  status: "expired" | "too_short" | "watch"; daysLeft: number; expiryDate: string; requiredMonths: number; rule: string; mustBeValidUntil: string | null; message: string;
};

const DECIDED = ["approuve", "refuse"] as const;

export async function loadValidityAlerts(db: Db, now: Date = new Date()): Promise<{ alerts: ValidityAlert[]; checked: number }> {
  const active = await db
    .select({ id: candidates.id, fullName: candidates.fullName, email: candidates.email, ref: candidates.activeDossierNumber })
    .from(candidates)
    .where(and(isNull(candidates.deletedAt), isNotNull(candidates.activeDossierNumber), notInArray(candidates.dossierStatus, [...DECIDED])))
    .limit(600);
  if (active.length === 0) return { alerts: [], checked: 0 };
  const ids = active.map((row) => row.id);
  const files = await db
    .select({ candidateId: candidateFiles.candidateId, extractedData: candidateFiles.extractedData })
    .from(candidateFiles)
    .where(and(inArray(candidateFiles.candidateId, ids), eq(candidateFiles.fileType, "passeport"), isNotNull(candidateFiles.extractedData)))
    .orderBy(desc(candidateFiles.uploadedAt))
    .limit(5000);
  const expiryOf = new Map<number, string>();
  for (const file of files) {
    if (expiryOf.has(file.candidateId)) continue;
    const identity = parsePassportIdentity(file.extractedData);
    if (identity?.expiryDate) expiryOf.set(file.candidateId, identity.expiryDate);
  }
  const rules = await readValidityRules(db);
  const procedures = await loadCandidateProcedures(db, active.map((row) => ({ id: row.id, email: row.email })));
  const alerts: ValidityAlert[] = [];
  for (const row of active) {
    const expiry = expiryOf.get(row.id);
    if (!expiry) continue;
    const procedure = procedures.get(row.id);
    const required = requiredPassportMonths({ destination: procedure?.destination, procedureLabel: procedure?.visaType, rules });
    const result = passportExpiryStatus(expiry, now, null, required.months);
    let status: ValidityAlert["status"] | null = result.status === "expired" ? "expired" : result.status === "too_short" ? "too_short" : null;
    // « À surveiller » : valide aujourd'hui, mais la marge au-delà de la durée exigée est inférieure à trois mois.
    if (!status && result.status === "ok" && result.daysLeft !== null && result.daysLeft < required.months * 30 + 90) status = "watch";
    if (!status) continue;
    alerts.push({
      candidateId: row.id, fullName: row.fullName, email: row.email, dossierRef: row.ref ?? null, procedure: procedure?.label ?? null, status,
      daysLeft: result.daysLeft ?? 0, expiryDate: expiry, requiredMonths: required.months, rule: required.source, mustBeValidUntil: result.mustBeValidUntil, message: result.message,
    });
  }
  const rank = { expired: 0, too_short: 1, watch: 2 } as const;
  alerts.sort((a, b) => rank[a.status] - rank[b.status] || a.daysLeft - b.daysLeft);
  return { alerts, checked: expiryOf.size };
}

/** Prévient le client (espace client + e-mail s'il l'accepte), UNE fois par changement d'état : jamais en boucle. */
export async function notifyValidityAlerts(db: Db, now: Date = new Date()): Promise<{ notified: number }> {
  const { alerts } = await loadValidityAlerts(db, now);
  let notified = 0;
  for (const alert of alerts.filter((item) => item.status !== "watch")) {
    const key = `${VALIDITY_ALERT_PREFIX}${alert.candidateId}`;
    const [existing] = await db.select({ id: agencySettings.id, value: agencySettings.settingValue }).from(agencySettings).where(eq(agencySettings.settingKey, key)).limit(1);
    const signature = `${alert.status}:${alert.expiryDate}`;
    if (existing?.value === signature) continue;
    const title = alert.status === "expired" ? "Votre passeport est expiré" : "Votre passeport doit être renouvelé";
    const body = alert.status === "expired"
      ? "Votre passeport est expiré : un nouveau passeport est nécessaire pour poursuivre votre dossier. Contactez votre conseiller pour organiser son renouvellement."
      : `Votre passeport expire le ${alert.expiryDate} : pour votre procédure${alert.procedure ? ` (${alert.procedure})` : ""}, il doit rester valable au moins ${alert.requiredMonths} mois. Pensez à le renouveler et prévenez votre conseiller.`;
    try {
      await db.insert(clientNotifications).values({ candidateId: alert.candidateId, type: "passport_validity", title, body, actionUrl: "/mon-espace" });
      if (await emailAllowed(db, alert.candidateId, now)) await sendClientNotificationEmail({ to: alert.email, fullName: alert.fullName, title, body, actionUrl: "/mon-espace", sourceLabel: "3M TRAVEL AGENCY" }).catch(() => false);
      if (existing) await db.update(agencySettings).set({ settingValue: signature }).where(eq(agencySettings.id, existing.id));
      else await db.insert(agencySettings).values({ settingKey: key, settingValue: signature });
      notified += 1;
    } catch (error) {
      console.warn("[validite-passeport] notification non envoyée", error instanceof Error ? error.message : error);
    }
  }
  return { notified };
}

// ── Passage automatique ─────────────────────────────────────────────────────
let timer: ReturnType<typeof setInterval> | null = null;
const INTERVAL_MS = 60 * 60 * 1000;

/** Tâches par étape et alertes de validité : cinq minutes après le démarrage, puis toutes les heures. Coupure : PROCEDURE_WORKFLOW_AUTO=off. */
export function startProcedureWorkflowAuto(): void {
  if (timer || (process.env.PROCEDURE_WORKFLOW_AUTO || "").toLowerCase() === "off") return;
  const run = async () => {
    try {
      const { getDb } = await import("../db");
      const db = await getDb();
      if (!db) return;
      const tasks = await planProcedureTasks(db);
      const validity = await notifyValidityAlerts(db);
      if (tasks.created > 0 || validity.notified > 0) console.log(`[circuit-procedure] ${tasks.created} tâche(s) créée(s), ${validity.notified} alerte(s) de validité envoyée(s)`);
    } catch (error) {
      console.warn("[circuit-procedure] passage impossible :", error instanceof Error ? error.message : error);
    }
  };
  setTimeout(() => void run(), 300_000).unref?.();
  timer = setInterval(() => void run(), INTERVAL_MS);
  timer.unref?.();
}

export function stopProcedureWorkflowAuto(): void {
  if (timer) clearInterval(timer);
  timer = null;
}
