/**
 * Relance automatique du protocole non signé (espace client + e-mail + WhatsApp), sur le modèle de la relance des bilans.
 * Compteur par dossier (agency_settings « protocol_reminder:<source>:<id> ») partagé avec la relance manuelle : 48 h minimum entre deux.
 * Coupure : PROTOCOL_RELANCE_AUTO=off, ou le réglage « protocol_auto_relance » = off.
 */

import { and, eq, inArray, isNull, like } from "drizzle-orm";
import { agencyDossiers, agencySettings, applications, paymentAuditLogs } from "../../drizzle/schema";
import { clientNotifications } from "../../drizzle/caseTrackingSchema";
import { isWithinSendWindow } from "../../shared/bilanRelanceAuto";
import { agencyDossierReference } from "../../shared/caseReference";
import { buildProtocolRelanceMessage, planProtocolRelance, type ProtocolReminderState } from "../../shared/protocolRelance";
import { firstName } from "../../shared/remoteSupport";
import { toE164WhatsApp } from "../../shared/whatsappPhone";
import { sendClientNotificationEmail } from "../emailService";
import type { getDb } from "../db";
import { isWhatsAppConfigured, sendWhatsAppMessage } from "../whatsappService";
import { loadAgencyAgreementSignaturesByIds, loadAgencyProtocolSignedDocIds } from "./agencyAgreementSignature";
import { emailAllowed } from "./candidateSecurity";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

export const PROTOCOL_REMINDER_PREFIX = "protocol_reminder:";
export const PROTOCOL_AUTO_SETTING = "protocol_auto_relance";
export const PROTOCOL_RELANCE_ACTOR = "system:protocol-relance";
export const PROTOCOL_RELANCE_BATCH = 25;

const siteUrl = () => (process.env.SITE_URL || process.env.VITE_SITE_URL || "https://www.3mtravelagency.com").replace(/\/+$/, "");

const parse = <T,>(value: string | null | undefined): T | undefined => {
  try {
    return value ? (JSON.parse(value) as T) : undefined;
  } catch {
    return undefined;
  }
};

export async function isProtocolRelanceEnabled(db: Db): Promise<boolean> {
  if ((process.env.PROTOCOL_RELANCE_AUTO || "").toLowerCase() === "off") return false;
  const [row] = await db.select({ value: agencySettings.settingValue }).from(agencySettings).where(eq(agencySettings.settingKey, PROTOCOL_AUTO_SETTING)).limit(1);
  return (row?.value ?? "on").toLowerCase() !== "off";
}

async function writeSetting(db: Db, key: string, value: string): Promise<void> {
  const [existing] = await db.select({ id: agencySettings.id }).from(agencySettings).where(eq(agencySettings.settingKey, key)).limit(1);
  if (existing) await db.update(agencySettings).set({ settingValue: value }).where(eq(agencySettings.id, existing.id));
  else await db.insert(agencySettings).values({ settingKey: key, settingValue: value });
}

export type ProtocolRelanceReport = {
  enabled: boolean;
  dryRun: boolean;
  due: number;
  deferred: number;
  sent: number;
  outcomes: Array<{ key: string; dossierNumber: string; step: number; emailSent: boolean; whatsappSent: boolean; notified: boolean }>;
};

type Candidate = {
  key: string;
  source: "online" | "agency";
  id: number;
  dossierNumber: string;
  fullName: string;
  email: string;
  whatsapp: string | null;
  candidateId: number | null;
  signed: boolean;
};

export async function runProtocolRelances(db: Db, options: { dryRun?: boolean; now?: Date; ignoreWindow?: boolean } = {}): Promise<ProtocolRelanceReport> {
  const now = options.now ?? new Date();
  const dryRun = Boolean(options.dryRun);
  const enabled = await isProtocolRelanceEnabled(db);
  const report: ProtocolRelanceReport = { enabled, dryRun, due: 0, deferred: 0, sent: 0, outcomes: [] };
  if (!enabled) return report;
  if (!dryRun && !options.ignoreWindow && !isWithinSendWindow(now)) return report;

  const online = await db
    .select({ id: applications.id, dossierNumber: applications.dossierNumber, fullName: applications.fullName, email: applications.email, whatsapp: applications.whatsappNumber, candidateId: applications.candidateId, signed: applications.agreementSigned })
    .from(applications)
    .where(and(eq(applications.paymentStatus, "SUCCESS"), eq(applications.agreementSigned, false), isNull(applications.deletedAt)))
    .limit(300);
  const agency = await db
    .select({ id: agencyDossiers.id, fullName: agencyDossiers.fullName, email: agencyDossiers.email, phone: agencyDossiers.phone })
    .from(agencyDossiers)
    .where(and(eq(agencyDossiers.initialPaymentStatus, "paid"), isNull(agencyDossiers.deletedAt)))
    .limit(300);
  const agencyIds = agency.map((row) => row.id);
  const [signatures, signedDocs] = await Promise.all([loadAgencyAgreementSignaturesByIds(db, agencyIds), loadAgencyProtocolSignedDocIds(db, agencyIds)]);
  const onlineEmails = new Set(online.map((row) => row.email.trim().toLowerCase()));

  const candidates: Candidate[] = [
    ...online.map((row): Candidate => ({ key: `online:${row.id}`, source: "online", id: row.id, dossierNumber: row.dossierNumber, fullName: row.fullName, email: row.email, whatsapp: row.whatsapp ?? null, candidateId: row.candidateId ?? null, signed: Boolean(row.signed) })),
    ...agency
      .filter((row) => !onlineEmails.has(row.email.trim().toLowerCase()))
      .map((row): Candidate => ({ key: `agency:${row.id}`, source: "agency", id: row.id, dossierNumber: agencyDossierReference(row.id), fullName: row.fullName, email: row.email, whatsapp: row.phone ?? null, candidateId: null, signed: signatures.has(row.id) || signedDocs.has(row.id) })),
  ];
  if (candidates.length === 0) return report;

  // Date d'envoi du lot (journal des paiements, par e-mail) et compteurs de relance.
  const emails = Array.from(new Set(candidates.map((row) => row.email.trim().toLowerCase())));
  const sentRows = await db
    .select({ email: paymentAuditLogs.candidateEmail, createdAt: paymentAuditLogs.createdAt })
    .from(paymentAuditLogs)
    .where(and(inArray(paymentAuditLogs.action, ["receipt_protocol_sent", "receipt_protocol_resent"]), inArray(paymentAuditLogs.candidateEmail, emails)))
    .limit(5000);
  const sentAt = new Map<string, Date>();
  for (const row of sentRows) {
    const key = String(row.email).trim().toLowerCase();
    const date = new Date(row.createdAt as unknown as string);
    if (!sentAt.has(key) || date > (sentAt.get(key) as Date)) sentAt.set(key, date);
  }
  // Relance manuelle de l'administrateur : elle compte pour le délai minimal entre deux relances (jamais deux messages le même jour).
  const manualRows = await db
    .select({ email: paymentAuditLogs.candidateEmail, createdAt: paymentAuditLogs.createdAt })
    .from(paymentAuditLogs)
    .where(and(eq(paymentAuditLogs.action, "agreement_signature_reminder_sent"), inArray(paymentAuditLogs.candidateEmail, emails)))
    .limit(5000);
  const lastManual = new Map<string, Date>();
  for (const row of manualRows) {
    const key = String(row.email).trim().toLowerCase();
    const date = new Date(row.createdAt as unknown as string);
    if (!lastManual.has(key) || date > (lastManual.get(key) as Date)) lastManual.set(key, date);
  }
  const reminderRows = await db.select({ key: agencySettings.settingKey, value: agencySettings.settingValue }).from(agencySettings).where(like(agencySettings.settingKey, `${PROTOCOL_REMINDER_PREFIX}%`)).limit(5000);
  const reminders = new Map(reminderRows.map((row) => [String(row.key).slice(PROTOCOL_REMINDER_PREFIX.length), parse<ProtocolReminderState>(row.value)] as const));

  const planned = candidates.flatMap((row) => {
    const sent = sentAt.get(row.email.trim().toLowerCase());
    const auto = reminders.get(row.key);
    const manual = lastManual.get(row.email.trim().toLowerCase());
    const lastAt = [auto?.at ? new Date(auto.at) : null, manual ?? null].filter((date): date is Date => Boolean(date)).sort((a, b) => b.getTime() - a.getTime())[0];
    const plan = planProtocolRelance(
      { packageSentAt: sent ? sent.toISOString() : null, signed: row.signed, paymentConfirmed: true, reachable: Boolean(row.email) },
      { count: auto?.count ?? 0, at: lastAt ? lastAt.toISOString() : undefined },
      now,
    );
    return plan.due ? [{ row, plan, sent: sent as Date }] : [];
  });
  planned.sort((a, b) => a.sent.getTime() - b.sent.getTime());
  const batch = planned.slice(0, PROTOCOL_RELANCE_BATCH);
  report.due = batch.length;
  report.deferred = Math.max(0, planned.length - batch.length);
  if (dryRun) return report;

  for (const { row, plan } of batch) {
    if (!plan.due) continue;
    const signUrl = `${siteUrl()}/mon-espace?section=signatures`;
    const message = buildProtocolRelanceMessage({ step: plan.step, firstName: firstName(row.fullName), dossierNumber: row.dossierNumber, signUrl });
    let notified = false;
    if (row.candidateId) {
      try {
        await db.insert(clientNotifications).values({ candidateId: row.candidateId, type: "protocol_reminder", title: message.title, body: message.body, actionUrl: "/mon-espace?section=signatures" });
        notified = true;
      } catch { /* l'e-mail reste tenté */ }
    }
    let emailSent = false;
    if (row.email && (!row.candidateId || (await emailAllowed(db, row.candidateId, now)))) {
      emailSent = await sendClientNotificationEmail({ to: row.email, fullName: row.fullName, title: message.title, body: message.body, actionUrl: "/mon-espace?section=signatures", sourceLabel: "3M TRAVEL AGENCY" }).catch(() => false);
    }
    let whatsappSent = false;
    if (isWhatsAppConfigured() && toE164WhatsApp(row.whatsapp)) {
      const result = await sendWhatsAppMessage(row.whatsapp as string, message.whatsapp).catch(() => ({ success: false }));
      whatsappSent = Boolean(result.success);
    }
    // Le compteur avance dès qu'un canal a été tenté : un message qui échoue n'est pas renvoyé en boucle.
    const previous = reminders.get(row.key);
    await writeSetting(db, `${PROTOCOL_REMINDER_PREFIX}${row.key}`, JSON.stringify({ at: now.toISOString(), count: (previous?.count ?? 0) + 1, by: PROTOCOL_RELANCE_ACTOR, step: plan.step }));
    await db.insert(paymentAuditLogs).values({ adminName: PROTOCOL_RELANCE_ACTOR, adminEmail: PROTOCOL_RELANCE_ACTOR, action: "protocol_reminder_auto", paymentId: row.id, candidateEmail: row.email, amount: "0", details: `Dossier ${row.dossierNumber} : relance automatique ${plan.step}/3 du protocole non signé (e-mail ${emailSent ? "oui" : "non"}, WhatsApp ${whatsappSent ? "oui" : "non"}).` }).catch(() => undefined);
    report.outcomes.push({ key: row.key, dossierNumber: row.dossierNumber, step: plan.step, emailSent, whatsappSent, notified });
    if (notified || emailSent || whatsappSent) report.sent += 1;
  }
  return report;
}

let timer: ReturnType<typeof setInterval> | null = null;
const INTERVAL_MS = 3 * 60 * 60 * 1000;

/** Démarre la relance automatique du protocole (trois minutes après le démarrage, puis toutes les 3 heures, aux heures de bureau). */
export function startProtocolRelanceAuto(): void {
  if (timer || (process.env.PROTOCOL_RELANCE_AUTO || "").toLowerCase() === "off") return;
  const run = async () => {
    try {
      const { getDb } = await import("../db");
      const db = await getDb();
      if (!db) return;
      const report = await runProtocolRelances(db);
      if (report.sent > 0) console.log(`[protocole-relance-auto] ${report.sent} relance(s) envoyée(s), ${report.deferred} en attente du prochain passage`);
    } catch (error) {
      console.warn("[protocole-relance-auto] passage impossible :", error instanceof Error ? error.message : error);
    }
  };
  setTimeout(() => void run(), 180_000).unref?.();
  timer = setInterval(() => void run(), INTERVAL_MS);
  timer.unref?.();
}

export function stopProtocolRelanceAuto(): void {
  if (timer) clearInterval(timer);
  timer = null;
}
