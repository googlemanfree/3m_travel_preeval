/**
 * Relance automatique des inscrits non activés (e-mail avec un nouveau lien + WhatsApp sans lien), sur le modèle de la relance du protocole.
 * Compteur par compte (agency_settings « activation_reminder:<candidateId> »). Coupure : ACTIVATION_RELANCE_AUTO=off ou le réglage
 * « activation_auto_relance » = off. Envois aux heures de bureau seulement.
 */

import { and, eq, gt, isNull, like, lt } from "drizzle-orm";
import { agencySettings, candidates } from "../../drizzle/schema";
import { ACTIVATION_RELANCE_MAX_AGE_HOURS, ACTIVATION_RELANCE_STEPS, buildActivationRelanceMessage, planActivationRelance, type ActivationReminderState } from "../../shared/activationRelance";
import { isWithinSendWindow } from "../../shared/bilanRelanceAuto";
import { firstName } from "../../shared/remoteSupport";
import { toE164WhatsApp } from "../../shared/whatsappPhone";
import { sendActivationReminderEmail } from "../emailService";
import type { getDb } from "../db";
import { isWhatsAppConfigured, sendWhatsAppMessage } from "../whatsappService";
import { readDraftSetting, writeDraftSetting } from "./documentDrafts";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

export const ACTIVATION_REMINDER_PREFIX = "activation_reminder:";
export const ACTIVATION_AUTO_SETTING = "activation_auto_relance";
export const ACTIVATION_RELANCE_BATCH = 25;

const siteUrl = () => (process.env.SITE_URL || process.env.VITE_SITE_URL || "https://www.3mtravelagency.com").replace(/\/+$/, "");

export async function isActivationRelanceEnabled(db: Db): Promise<boolean> {
  if ((process.env.ACTIVATION_RELANCE_AUTO || "").toLowerCase() === "off") return false;
  return ((await readDraftSetting(db, ACTIVATION_AUTO_SETTING)) ?? "on").toLowerCase() !== "off";
}

export type ActivationRelanceReport = {
  enabled: boolean;
  dryRun: boolean;
  due: number;
  deferred: number;
  sent: number;
  outcomes: Array<{ candidateId: number; step: number; emailSent: boolean; whatsappSent: boolean }>;
};

const parseState = (raw: string | null | undefined): ActivationReminderState => {
  try {
    const value = raw ? (JSON.parse(raw) as Partial<ActivationReminderState>) : {};
    return { count: Number(value.count) || 0, at: value.at };
  } catch {
    return { count: 0 };
  }
};

export async function runActivationRelances(db: Db, options: { dryRun?: boolean; now?: Date; ignoreWindow?: boolean } = {}): Promise<ActivationRelanceReport> {
  const now = options.now ?? new Date();
  const dryRun = Boolean(options.dryRun);
  const enabled = await isActivationRelanceEnabled(db);
  const report: ActivationRelanceReport = { enabled, dryRun, due: 0, deferred: 0, sent: 0, outcomes: [] };
  if (!enabled) return report;
  if (!dryRun && !options.ignoreWindow && !isWithinSendWindow(now)) return report;

  const earliestAge = ACTIVATION_RELANCE_STEPS[0].afterHours;
  const accounts = await db
    .select({
      id: candidates.id, fullName: candidates.fullName, email: candidates.email, phone: candidates.phone, createdAt: candidates.createdAt,
      evaluationDeclarationStatus: candidates.evaluationDeclarationStatus,
    })
    .from(candidates)
    .where(and(
      eq(candidates.emailVerified, false),
      isNull(candidates.deletedAt),
      gt(candidates.createdAt, new Date(now.getTime() - ACTIVATION_RELANCE_MAX_AGE_HOURS * 3_600_000)),
      lt(candidates.createdAt, new Date(now.getTime() - earliestAge * 3_600_000)),
    ))
    .limit(500);
  if (accounts.length === 0) return report;

  const reminderRows = await db.select({ key: agencySettings.settingKey, value: agencySettings.settingValue }).from(agencySettings).where(like(agencySettings.settingKey, `${ACTIVATION_REMINDER_PREFIX}%`)).limit(5000);
  const states = new Map(reminderRows.map((row) => [Number(String(row.key).slice(ACTIVATION_REMINDER_PREFIX.length)), parseState(row.value)] as const));

  const planned = accounts.flatMap((account) => {
    const state = states.get(account.id) ?? { count: 0 };
    const plan = planActivationRelance({ createdAt: account.createdAt as Date, verified: false, reachable: Boolean(account.email) }, state, now);
    return plan.due ? [{ account, state, step: plan.step }] : [];
  });
  planned.sort((a, b) => new Date(a.account.createdAt as Date).getTime() - new Date(b.account.createdAt as Date).getTime());
  const batch = planned.slice(0, ACTIVATION_RELANCE_BATCH);
  report.due = batch.length;
  report.deferred = Math.max(0, planned.length - batch.length);
  if (dryRun) return report;

  const { issueVerificationToken } = await import("../routers/candidate");
  for (const { account, state, step } of batch) {
    const message = buildActivationRelanceMessage({ step, firstName: firstName(account.fullName), helpUrl: `${siteUrl()}/verify-email-sent?email=${encodeURIComponent(account.email)}` });
    // Nouveau lien (le précédent est remplacé), valable 24 h, avec la même destination que celui de l'inscription.
    const { rawToken, tokenHash } = issueVerificationToken();
    await db.update(candidates).set({ verificationToken: tokenHash, verificationExpiresAt: new Date(now.getTime() + 24 * 3_600_000) }).where(eq(candidates.id, account.id));
    let emailSent = false;
    try {
      await sendActivationReminderEmail({
        to: account.email, fullName: account.fullName, title: message.title, body: message.body, verificationToken: rawToken,
        redirect: account.evaluationDeclarationStatus === "not_declared" ? "/evaluation?onboarding=registration" : "/mon-espace",
      });
      emailSent = true;
    } catch (error) {
      console.warn("[activation-relance] e-mail non envoyé", error instanceof Error ? error.message : error);
    }
    let whatsappSent = false;
    if (isWhatsAppConfigured() && toE164WhatsApp(account.phone)) {
      const result = await sendWhatsAppMessage(account.phone as string, message.whatsapp).catch(() => ({ success: false }));
      whatsappSent = Boolean(result.success);
    }
    // Le compteur avance dès qu'un canal a été tenté : un message qui échoue n'est pas renvoyé en boucle.
    await writeDraftSetting(db, `${ACTIVATION_REMINDER_PREFIX}${account.id}`, JSON.stringify({ at: now.toISOString(), count: state.count + 1 }));
    report.outcomes.push({ candidateId: account.id, step, emailSent, whatsappSent });
    if (emailSent || whatsappSent) report.sent += 1;
  }
  return report;
}

let timer: ReturnType<typeof setInterval> | null = null;
const INTERVAL_MS = 60 * 60 * 1000;

/** Démarre la relance des inscrits non activés (quatre minutes après le démarrage, puis toutes les heures, aux heures de bureau). */
export function startActivationRelanceAuto(): void {
  if (timer || (process.env.ACTIVATION_RELANCE_AUTO || "").toLowerCase() === "off") return;
  const run = async () => {
    try {
      const { getDb } = await import("../db");
      const db = await getDb();
      if (!db) return;
      const report = await runActivationRelances(db);
      if (report.sent > 0) console.log(`[activation-relance-auto] ${report.sent} rappel(s) envoyé(s), ${report.deferred} en attente du prochain passage`);
    } catch (error) {
      console.warn("[activation-relance-auto] passage impossible :", error instanceof Error ? error.message : error);
    }
  };
  setTimeout(() => void run(), 240_000).unref?.();
  timer = setInterval(() => void run(), INTERVAL_MS);
  timer.unref?.();
}

export function stopActivationRelanceAuto(): void {
  if (timer) clearInterval(timer);
  timer = null;
}
