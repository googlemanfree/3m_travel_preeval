/**
 * Évaluations réalisées par l'agence (équivalence du diplôme, évaluation des diplômes WES…) : suivi par dossier, téléversement du résultat
 * et envoi dans l'espace du candidat. État dans agency_settings « agency_deliverables:<online|agency>:<id> » (sans migration) ; le fichier remis
 * rejoint les documents du candidat (candidate_files) et reste téléchargeable depuis son espace.
 */
import { TRPCError } from "@trpc/server";
import { and, desc, eq, inArray, isNull, like, notInArray } from "drizzle-orm";
import { adminAuditLogs, agencyDossiers, agencySettings, applications, candidateFiles, candidates } from "../../drizzle/schema";
import { caseTasks, cases, clientNotifications } from "../../drizzle/caseTrackingSchema";
import {
  EMPTY_DELIVERABLES, agencyEvaluationsFor, buildDeliverableViews, pendingRequiredEvaluations, type DeliverableRecord, type DeliverablesState,
} from "../../shared/agencyEvaluations";
import { firstName } from "../../shared/remoteSupport";
import { toE164WhatsApp } from "../../shared/whatsappPhone";
import { sendClientNotificationEmail } from "../emailService";
import type { getDb } from "../db";
import { storagePut } from "../storage";
import { isWhatsAppConfigured, sendWhatsAppMessage } from "../whatsappService";
import { readDraftSetting, writeDraftSetting } from "./documentDrafts";
import { loadCircuitContext, type CircuitRef } from "./procedureCircuit";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;
const MAX_BYTES = 10 * 1024 * 1024;
const MIME_TYPES = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp"]);

export const deliverablesKey = (ref: CircuitRef) => `agency_deliverables:${ref.source}:${ref.id}`;

export async function readDeliverables(db: Db, ref: CircuitRef): Promise<DeliverablesState> {
  const raw = await readDraftSetting(db, deliverablesKey(ref));
  if (!raw) return { ...EMPTY_DELIVERABLES, items: {} };
  try {
    const value = JSON.parse(raw) as Partial<DeliverablesState>;
    return { items: value.items ?? {} };
  } catch {
    return { items: {} };
  }
}
const writeDeliverables = (db: Db, ref: CircuitRef, state: DeliverablesState) => writeDraftSetting(db, deliverablesKey(ref), JSON.stringify(state));

async function audit(db: Db, admin: { id: number; email: string }, action: string, ref: CircuitRef, details: string) {
  await db.insert(adminAuditLogs).values({ adminAccountId: admin.id, adminEmail: admin.email, action, category: "case_management", resourceType: `${ref.source}_dossier`, resourceId: String(ref.id), outcome: "success", details: details.slice(0, 1500) }).catch(() => undefined);
}

export async function loadDeliverableState(db: Db, ref: CircuitRef) {
  const context = await loadCircuitContext(db, ref);
  const defs = agencyEvaluationsFor(context.destination, context.visaType);
  const state = await readDeliverables(db, ref);
  const items = buildDeliverableViews(defs, state);
  return {
    procedureLabel: context.procedureLabel, fullName: context.fullName, candidateId: context.candidateId, hasClientAccount: Boolean(context.candidateId),
    items, pendingRequired: pendingRequiredEvaluations(defs, state).map((def) => def.label),
  };
}

function requireDef(destination: string | null, visaType: string | null, key: string) {
  const def = agencyEvaluationsFor(destination, visaType).find((item) => item.key === key);
  if (!def) throw new TRPCError({ code: "BAD_REQUEST", message: "Cette évaluation ne s'applique pas à la procédure de ce dossier." });
  return def;
}

export async function setDeliverableStatus(db: Db, ref: CircuitRef, key: string, action: "start" | "reset" | "not_applicable", admin: { id: number; email: string }, options: { reason?: string | null } = {}) {
  const context = await loadCircuitContext(db, ref);
  const def = requireDef(context.destination, context.visaType, key);
  const state = await readDeliverables(db, ref);
  const current = state.items[key] ?? { status: "pending" as const };
  if (current.status === "delivered") throw new TRPCError({ code: "BAD_REQUEST", message: "Cette évaluation a déjà été remise : elle ne peut plus changer de statut." });
  const now = new Date().toISOString();
  let next: DeliverableRecord;
  if (action === "start") next = { ...current, status: "in_progress", startedAt: current.startedAt ?? now, startedBy: current.startedBy ?? admin.email, naReason: null };
  else if (action === "reset") next = { status: "pending" };
  else {
    const reason = (options.reason ?? "").trim();
    if (reason.length < 10) throw new TRPCError({ code: "BAD_REQUEST", message: "Indiquez pourquoi cette évaluation ne s'applique pas (10 caractères minimum)." });
    next = { status: "not_applicable", naReason: reason.slice(0, 300) };
  }
  await writeDeliverables(db, ref, { items: { ...state.items, [key]: next } });
  await audit(db, admin, `deliverable_${action}`, ref, `${def.label}${next.naReason ? ` · ${next.naReason}` : ""}`);
  return loadDeliverableState(db, ref);
}

export type DeliverInput = { fileName: string; mimeType: string; dataUrl: string; reference?: string | null; note?: string | null };

/** Téléverse le résultat, le range dans les documents du candidat, marque l'évaluation « remise » et prévient le candidat (espace, e-mail, WhatsApp). */
export async function deliverEvaluation(db: Db, ref: CircuitRef, key: string, input: DeliverInput, admin: { id: number; email: string }) {
  const context = await loadCircuitContext(db, ref);
  const def = requireDef(context.destination, context.visaType, key);
  if (!context.candidateId) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Ce candidat n'a pas encore de compte client : créez-lui un accès, sinon il ne verra pas l'évaluation." });
  if (!MIME_TYPES.has(input.mimeType)) throw new TRPCError({ code: "BAD_REQUEST", message: "Format accepté : PDF, JPG, PNG ou WebP." });
  const match = input.dataUrl.match(/^data:([^;,]+);base64,(.+)$/);
  if (!match || match[1] !== input.mimeType) throw new TRPCError({ code: "BAD_REQUEST", message: "Fichier invalide." });
  const buffer = Buffer.from(match[2], "base64");
  if (!buffer.length || buffer.length > MAX_BYTES) throw new TRPCError({ code: "BAD_REQUEST", message: "Le fichier doit peser au maximum 10 Mo." });
  if (input.mimeType === "application/pdf" && !buffer.subarray(0, 4).equals(Buffer.from("%PDF"))) throw new TRPCError({ code: "BAD_REQUEST", message: "Le PDF est invalide." });

  const state = await readDeliverables(db, ref);
  if (state.items[key]?.status === "delivered") throw new TRPCError({ code: "BAD_REQUEST", message: "Cette évaluation a déjà été remise. Pour la remplacer, demandez à la direction de la rouvrir." });
  const extension = input.mimeType === "application/pdf" ? "pdf" : input.mimeType.split("/")[1];
  const displayName = `${def.resultLabel} - ${context.fullName}.${extension}`.replace(/[\\/:*?"<>|]/g, "_").slice(0, 200);
  const stored = await storagePut(`agency-deliverables/${context.candidateId}/${key}/${Date.now()}-${displayName.replace(/[^a-zA-Z0-9._-]/g, "_")}`, buffer, input.mimeType);
  const [inserted] = await db.insert(candidateFiles).values({
    candidateId: context.candidateId, fileType: "autre", fileName: displayName, fileUrl: stored.url, fileKey: stored.key, fileSizeBytes: buffer.length, mimeType: input.mimeType, status: "verified",
    correctionComment: `Document remis par l’agence : ${def.label}.`,
    extractedData: JSON.stringify({ source: "agency_deliverable", deliverable: key, label: def.label, reference: input.reference?.trim() || null }),
  }).$returningId();
  const now = new Date().toISOString();
  const record: DeliverableRecord = { ...(state.items[key] ?? { status: "pending" }), status: "delivered", startedAt: state.items[key]?.startedAt ?? now, deliveredAt: now, deliveredBy: admin.email, reference: input.reference?.trim() || null, note: input.note?.trim() || null, fileId: inserted?.id ?? null, fileName: displayName, naReason: null };
  await writeDeliverables(db, ref, { items: { ...state.items, [key]: record } });

  // Prévenir le candidat : espace client d'abord, puis e-mail et WhatsApp au mieux (un envoi qui échoue ne défait jamais la remise).
  const title = "Votre évaluation est disponible";
  const body = `${def.label} : l’agence a réalisé cette évaluation pour votre dossier ${context.dossierNumber}. Vous la trouvez dans votre espace, rubrique Documents.${record.note ? `\n\nNote de votre conseiller : ${record.note}` : ""}`;
  await db.insert(clientNotifications).values({ candidateId: context.candidateId, type: "agency_deliverable", title, body, actionUrl: "/mon-espace?section=documents" }).catch(() => undefined);
  const emailSent = context.email ? await sendClientNotificationEmail({ to: context.email, fullName: context.fullName, title, body, actionUrl: "/mon-espace?section=documents", sourceLabel: "3M TRAVEL AGENCY" }).catch(() => false) : false;
  let whatsappSent = false;
  const [account] = await db.select({ phone: candidates.phone }).from(candidates).where(eq(candidates.id, context.candidateId)).limit(1);
  const phone = account?.phone ?? null;
  if (isWhatsAppConfigured() && toE164WhatsApp(phone)) {
    const result = await sendWhatsAppMessage(phone as string, `Bonjour ${firstName(context.fullName) || ""}, votre évaluation « ${def.label} » est disponible dans votre espace 3M TRAVEL AGENCY (Documents) : https://www.3mtravelagency.com/mon-espace?section=documents`.replace("Bonjour ,", "Bonjour,")).catch(() => ({ success: false }));
    whatsappSent = Boolean(result.success);
  }
  await audit(db, admin, "deliverable_delivered", ref, `${def.label} · ${displayName}${record.reference ? ` · réf. ${record.reference}` : ""} · espace oui, e-mail ${emailSent ? "oui" : "non"}, WhatsApp ${whatsappSent ? "oui" : "non"}`);
  return { ...(await loadDeliverableState(db, ref)), notified: { emailSent, whatsappSent } };
}

// ── Vue candidat ────────────────────────────────────────────────────────────────────────────────────────────────────────────────
export async function loadCandidateDeliverables(db: Db, ref: CircuitRef) {
  const state = await loadDeliverableState(db, ref);
  const { resolveClientDocumentUrl } = await import("./resolveClientDocumentUrl");
  const visible = state.items.filter((item) => item.visibleToCandidate);
  const files = visible.some((item) => item.record.fileId) && state.candidateId ? await db.select({ id: candidateFiles.id, fileUrl: candidateFiles.fileUrl }).from(candidateFiles).where(eq(candidateFiles.candidateId, state.candidateId)).limit(200) : [];
  return Promise.all(visible.map(async (item) => {
    const file = files.find((candidateFile) => candidateFile.id === item.record.fileId);
    return {
      key: item.key, label: item.label, body: item.body, status: item.status, deliveredAt: item.record.deliveredAt ?? null, reference: item.record.reference ?? null,
      fileName: item.record.fileName ?? null, fileUrl: file ? await resolveClientDocumentUrl(file.fileUrl) : null,
      inputs: item.inputs, waitingFor: item.status === "delivered" ? null : item.inputs,
    };
  }));
}

// ── Suivi : tableau des évaluations en cours, seuil de rappel, rappels internes et au candidat ───────────────────────────────────
export const REMINDER_DAYS_SETTING = "deliverable_reminder_days";
export const DELIVERABLE_REMINDER_PREFIX = "agency_deliverable_reminder:";
const MAX_CANDIDATE_REMINDERS = 3;

/** Seuil (en jours) au-delà duquel une évaluation « traîne » ; absent = aucun rappel automatique (aucune durée n'est supposée). */
export async function readReminderDays(db: Db): Promise<number | null> {
  const raw = await readDraftSetting(db, REMINDER_DAYS_SETTING);
  const value = Number(raw);
  return raw && Number.isFinite(value) && value >= 1 && value <= 365 ? Math.round(value) : null;
}
export async function saveReminderDays(db: Db, days: number | null, admin: { id: number; email: string }) {
  await writeDraftSetting(db, REMINDER_DAYS_SETTING, days === null ? "" : String(days));
  await db.insert(adminAuditLogs).values({ adminAccountId: admin.id, adminEmail: admin.email, action: "deliverable_reminder_days_set", category: "settings", resourceType: "agency_settings", resourceId: REMINDER_DAYS_SETTING, outcome: "success", details: days === null ? "Rappels automatiques désactivés" : `Seuil : ${days} jour(s)` }).catch(() => undefined);
}

export type EvaluationBoardRow = {
  key: string; ref: CircuitRef; fullName: string; dossierNumber: string; country: string | null; procedure: string;
  evaluationKey: string; evaluation: string; level: "required" | "conditional" | "optional";
  status: "pending" | "in_progress"; since: string | null; days: number; late: boolean;
  /** Pièces du candidat encore absentes (diplômes, relevés…) : null quand elles ne peuvent pas être vérifiées (pas de compte client). */
  missingInputs: string[] | null; candidateId: number | null; caseId: number | null;
};

const FILE_TYPE_FOR_INPUT: Record<string, string[]> = { "Diplômes": ["diplome"], "Relevés de notes": ["releve_notes"] };

/** Toutes les évaluations de l'agence encore à remettre (obligatoires non remises, ou en cours), avec ancienneté et pièces manquantes. */
export async function loadEvaluationsBoard(db: Db, now: Date = new Date()) {
  const thresholdDays = await readReminderDays(db);
  const apps = await db.select({ id: applications.id, fullName: applications.fullName, dossierNumber: applications.dossierNumber, destination: applications.destination, visaType: applications.visaType, candidateId: applications.candidateId, createdAt: applications.createdAt })
    .from(applications).where(and(isNull(applications.deletedAt), notInArray(applications.dossierStatus, ["refuse"]))).orderBy(desc(applications.id)).limit(800);
  const agencyRows = await db.select({ id: agencyDossiers.id, fullName: agencyDossiers.fullName, email: agencyDossiers.email, destination: agencyDossiers.destination, visaType: agencyDossiers.visaType, createdAt: agencyDossiers.createdAt })
    .from(agencyDossiers).where(and(isNull(agencyDossiers.deletedAt), notInArray(agencyDossiers.status, ["refuse"]))).orderBy(desc(agencyDossiers.id)).limit(500);
  const onlineEmails = new Set((await db.select({ email: applications.email }).from(applications).where(isNull(applications.deletedAt)).limit(2000)).map((row) => row.email.trim().toLowerCase()));
  const agencyOnly = agencyRows.filter((row) => !onlineEmails.has(row.email.trim().toLowerCase()));

  const settingRows = await db.select({ key: agencySettings.settingKey, value: agencySettings.settingValue }).from(agencySettings).where(like(agencySettings.settingKey, "agency_deliverables:%")).limit(5000);
  const states = new Map(settingRows.map((row) => {
    let items: DeliverablesState["items"] = {};
    try { items = (JSON.parse(String(row.value)) as Partial<DeliverablesState>).items ?? {}; } catch { /* état illisible */ }
    return [String(row.key).slice("agency_deliverables:".length), items] as const;
  }));
  const candidateIds = Array.from(new Set(apps.map((row) => row.candidateId).filter((id): id is number => Boolean(id))));
  const fileRows = candidateIds.length ? await db.select({ candidateId: candidateFiles.candidateId, fileType: candidateFiles.fileType }).from(candidateFiles).where(and(inArray(candidateFiles.candidateId, candidateIds), inArray(candidateFiles.fileType, ["diplome", "releve_notes"]))).limit(10000) : [];
  const filesByCandidate = new Map<number, Set<string>>();
  for (const row of fileRows) filesByCandidate.set(row.candidateId, (filesByCandidate.get(row.candidateId) ?? new Set()).add(row.fileType));
  const caseRows = await db.select({ id: cases.id, appId: cases.legacyApplicationId, agencyId: cases.legacyAgencyDossierId }).from(cases).limit(5000);
  const caseByApp = new Map(caseRows.filter((row) => row.appId).map((row) => [row.appId as number, row.id] as const));
  const caseByAgency = new Map(caseRows.filter((row) => row.agencyId).map((row) => [row.agencyId as number, row.id] as const));

  const rows: EvaluationBoardRow[] = [];
  const push = (source: "online" | "agency", id: number, info: { fullName: string; dossierNumber: string; destination: string | null; visaType: string | null; candidateId: number | null; createdAt: Date | null }) => {
    const key = `${source}:${id}`;
    const items = states.get(key) ?? {};
    for (const def of agencyEvaluationsFor(info.destination, info.visaType)) {
      const record = items[def.key] ?? { status: "pending" as const };
      if (record.status === "delivered" || record.status === "not_applicable") continue;
      if (def.level !== "required" && record.status !== "in_progress") continue;
      const since = record.startedAt ?? (info.createdAt ? new Date(info.createdAt).toISOString() : null);
      const days = since ? Math.max(0, Math.floor((now.getTime() - new Date(since).getTime()) / 86_400_000)) : 0;
      const have = info.candidateId ? filesByCandidate.get(info.candidateId) ?? new Set<string>() : null;
      const missingInputs = have ? def.inputs.filter((input) => (FILE_TYPE_FOR_INPUT[input] ?? []).length > 0 && !(FILE_TYPE_FOR_INPUT[input] ?? []).some((type) => have.has(type))) : null;
      rows.push({
        key: `${key}:${def.key}`, ref: { source, id }, fullName: info.fullName, dossierNumber: info.dossierNumber, country: info.destination, procedure: [info.destination, info.visaType].filter(Boolean).join(" · "),
        evaluationKey: def.key, evaluation: def.label, level: def.level, status: record.status as "pending" | "in_progress", since, days,
        late: thresholdDays !== null && days >= thresholdDays, missingInputs, candidateId: info.candidateId,
        caseId: (source === "online" ? caseByApp.get(id) : caseByAgency.get(id)) ?? null,
      });
    }
  };
  for (const app of apps) push("online", app.id, { fullName: app.fullName, dossierNumber: app.dossierNumber, destination: app.destination, visaType: app.visaType, candidateId: app.candidateId ?? null, createdAt: app.createdAt as Date | null });
  for (const row of agencyOnly) push("agency", row.id, { fullName: row.fullName, dossierNumber: `3M-AGN-${String(row.id).padStart(4, "0")}`, destination: row.destination, visaType: row.visaType, candidateId: null, createdAt: row.createdAt as Date | null });
  rows.sort((a, b) => b.days - a.days);
  return { rows, thresholdDays, counts: { total: rows.length, inProgress: rows.filter((row) => row.status === "in_progress").length, late: rows.filter((row) => row.late).length, missingInputs: rows.filter((row) => (row.missingInputs?.length ?? 0) > 0).length } };
}

/** Rappels : tâche interne quand une évaluation traîne, message au candidat (3 au plus) quand il manque encore ses diplômes ou relevés. Inactif tant qu'aucun seuil n'est réglé. */
export async function runDeliverableFollowUp(db: Db, options: { now?: Date; dryRun?: boolean } = {}) {
  const now = options.now ?? new Date();
  const board = await loadEvaluationsBoard(db, now);
  const report = { enabled: board.thresholdDays !== null, tasks: 0, candidateReminders: 0 };
  if (board.thresholdDays === null) return report;
  const days = board.thresholdDays;
  for (const row of board.rows.filter((item) => item.late)) {
    // Tâche interne (une seule par dossier et évaluation).
    if (row.caseId) {
      const tag = `[auto:eval-late:${row.evaluationKey}]`;
      const existing = await db.select({ id: caseTasks.id }).from(caseTasks).where(and(eq(caseTasks.caseId, row.caseId), like(caseTasks.description, `${tag}%`))).limit(1);
      if (existing.length === 0 && !options.dryRun) {
        await db.insert(caseTasks).values({ caseId: row.caseId, title: `Évaluation en retard : ${row.evaluation}`, description: `${tag} L'évaluation « ${row.evaluation} » est en attente depuis ${row.days} jour(s) (seuil réglé : ${days} j). Relancer l'organisme ou le candidat.`, dueAt: new Date(now.getTime() + 2 * 86_400_000) });
        report.tasks += 1;
      }
    }
    // Message au candidat : seulement s'il lui manque des pièces, 3 fois au plus, au rythme du seuil.
    if (row.candidateId && (row.missingInputs?.length ?? 0) > 0) {
      const stateKey = `${DELIVERABLE_REMINDER_PREFIX}${row.ref.source}:${row.ref.id}:${row.evaluationKey}`;
      let previous: { count: number; at: string } = { count: 0, at: "" };
      try { previous = JSON.parse((await readDraftSetting(db, stateKey)) || "{}") as typeof previous; } catch { /* aucun rappel encore */ }
      const due = (previous.count ?? 0) < MAX_CANDIDATE_REMINDERS && (!previous.at || (now.getTime() - new Date(previous.at).getTime()) / 86_400_000 >= days);
      if (due && !options.dryRun) {
        await db.insert(clientNotifications).values({ candidateId: row.candidateId, type: "agency_deliverable_missing", title: "Il nous manque des pièces pour votre évaluation", body: `Pour réaliser « ${row.evaluation} », l'agence a besoin de : ${row.missingInputs!.join(", ")}. Déposez-les dans votre espace, rubrique Documents.`, actionUrl: "/mon-espace?section=documents" }).catch(() => undefined);
        await writeDraftSetting(db, stateKey, JSON.stringify({ count: (previous.count ?? 0) + 1, at: now.toISOString() }));
        report.candidateReminders += 1;
      }
    }
  }
  return report;
}

let followUpTimer: ReturnType<typeof setInterval> | null = null;
/** Suivi automatique des évaluations (toutes les heures, heures de bureau). Coupure : DELIVERABLES_FOLLOWUP_AUTO=off ; inactif tant que le seuil n'est pas réglé. */
export function startDeliverablesFollowUpAuto(): void {
  if (followUpTimer || (process.env.DELIVERABLES_FOLLOWUP_AUTO || "").toLowerCase() === "off") return;
  const run = async () => {
    try {
      const { isWithinSendWindow } = await import("../../shared/bilanRelanceAuto");
      if (!isWithinSendWindow(new Date())) return;
      const { getDb } = await import("../db");
      const db = await getDb();
      if (!db) return;
      const report = await runDeliverableFollowUp(db);
      if (report.tasks + report.candidateReminders > 0) console.log(`[evaluations-suivi-auto] ${report.tasks} tâche(s), ${report.candidateReminders} rappel(s) candidat`);
    } catch (error) {
      console.warn("[evaluations-suivi-auto] passage impossible :", error instanceof Error ? error.message : error);
    }
  };
  setTimeout(() => void run(), 360_000).unref?.();
  followUpTimer = setInterval(() => void run(), 60 * 60 * 1000);
  followUpTimer.unref?.();
}
