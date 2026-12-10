/**
 * Rappels automatiques « passeport à renouveler » envoyés au candidat (e-mail, et WhatsApp si Twilio est configuré).
 * Lancés par la même tâche quotidienne que les relances de documents (POST /api/scheduled/document-reminders) ;
 * en aperçu (dryRun) rien n'est envoyé ni enregistré.
 * Cibles : la même liste que la file d'alertes de l'équipe (loadPassportAlerts : dernier passeport déposé de chaque
 * candidat, date d'expiration saisie par un agent, expiré ou validité trop courte). Compte vérifié et non supprimé
 * seulement ; la désinscription des rappels documents s'applique aussi ici.
 */
import { and, eq, inArray, isNull } from "drizzle-orm";
import { agencySettings, candidates, emailDeliveryLogs } from "../../drizzle/schema";
import { COMPANY_PROFILE } from "../../client/src/lib/companyContacts";
import { buildPassportRenewalEmail, parseRenewalNoticeState, passportRenewalNoticeKey, planPassportRenewalReminder } from "../../shared/passportRenewalReminder";
import { sendEmail } from "../_core/email";
import type { getDb } from "../db";
import { reminderOptOutKey, signReminderStopToken } from "../services/documentReminders";
import { loadPassportAlerts } from "../services/passportAlerts";
import { notifyPassportRenewalWhatsApp } from "../services/clientWhatsAppNotify";
import { emailAllowed } from "../services/candidateSecurity";
import { candidateNotificationPrefs } from "../../drizzle/remoteSupportSchema";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

/** Plafond par passage : jamais une rafale si beaucoup de dates sont saisies d'un coup. */
export const PASSPORT_RENEWAL_DAILY_CAP = 40;

export type PassportRenewalOutcome = { candidateId: number; status: "expired" | "too_short"; stage: number; sent: boolean; whatsappSent: boolean; error?: string };

const siteUrl = () => (process.env.SITE_URL || COMPANY_PROFILE.website || "https://www.3mtravelagency.com").replace(/\/+$/, "");

export async function runPassportRenewalReminders(db: Db, options: { now?: Date; dryRun?: boolean } = {}): Promise<PassportRenewalOutcome[]> {
  const now = options.now ?? new Date();
  const alerts = await loadPassportAlerts(db, now);
  if (alerts.length === 0) return [];
  const people = await db
    .select({ id: candidates.id, email: candidates.email, fullName: candidates.fullName, phone: candidates.phone, emailVerified: candidates.emailVerified })
    .from(candidates)
    .where(and(inArray(candidates.id, alerts.map((alert) => alert.candidateId)), isNull(candidates.deletedAt)));
  const byId = new Map(people.map((person) => [person.id, person]));
  const outcomes: PassportRenewalOutcome[] = [];

  for (const alert of alerts) {
    if (outcomes.filter((outcome) => outcome.sent || options.dryRun).length >= PASSPORT_RENEWAL_DAILY_CAP) break;
    const person = byId.get(alert.candidateId);
    if (!person?.emailVerified || !person.email) continue;
    const email = person.email.trim().toLowerCase();
    try {
      const key = passportRenewalNoticeKey(alert.fileId, alert.status);
      const [stateRow] = await db.select({ id: agencySettings.id, value: agencySettings.settingValue }).from(agencySettings).where(eq(agencySettings.settingKey, key)).limit(1);
      const [optOut] = await db.select({ id: agencySettings.id }).from(agencySettings).where(eq(agencySettings.settingKey, reminderOptOutKey(email))).limit(1);
      const state = parseRenewalNoticeState(stateRow?.value);
      const decision = planPassportRenewalReminder({ status: alert.status, state, optedOut: Boolean(optOut) }, now);
      if (!decision.due) continue;
      // Préférences du candidat : e-mails coupés ou heures calmes → rien aujourd'hui (nouvel essai au prochain passage).
      if (!(await emailAllowed(db, alert.candidateId, now))) continue;
      if (options.dryRun) {
        outcomes.push({ candidateId: alert.candidateId, status: alert.status, stage: decision.stage, sent: false, whatsappSent: false });
        continue;
      }
      const message = buildPassportRenewalEmail({
        fullName: person.fullName,
        status: alert.status,
        expiryDate: alert.expiryDate,
        stage: decision.stage,
        siteUrl: siteUrl(),
        whatsappNumber: COMPANY_PROFILE.offices.cameroon.whatsappNumber,
        whatsappDisplay: COMPANY_PROFILE.offices.cameroon.whatsappDisplay,
        stopUrl: `${siteUrl()}/api/reminders/stop?e=${encodeURIComponent(email)}&t=${signReminderStopToken(email, process.env.JWT_SECRET || "")}`,
      });
      await sendEmail({ to: person.email, subject: message.subject, html: message.html });
      await db.insert(emailDeliveryLogs).values({ recipientEmail: email, subject: message.subject.slice(0, 255), status: "sent" });
      const nextState = JSON.stringify({ count: decision.stage, lastAt: now.toISOString() });
      if (stateRow) await db.update(agencySettings).set({ settingValue: nextState, updatedAt: now }).where(eq(agencySettings.id, stateRow.id));
      else await db.insert(agencySettings).values({ settingKey: key, settingValue: nextState });
      let whatsappSent = false;
      try {
        const [prefs] = await db.select({ optIn: candidateNotificationPrefs.whatsappOptIn }).from(candidateNotificationPrefs).where(eq(candidateNotificationPrefs.candidateId, alert.candidateId)).limit(1);
        if (prefs?.optIn !== 0) whatsappSent = (await notifyPassportRenewalWhatsApp({ phone: person.phone, candidateName: person.fullName, status: alert.status, expiryDate: alert.expiryDate })).sent;
      } catch (waError) {
        console.warn("[PassportRenewal] WhatsApp skip", { candidateId: alert.candidateId, waError });
      }
      outcomes.push({ candidateId: alert.candidateId, status: alert.status, stage: decision.stage, sent: true, whatsappSent });
    } catch (error) {
      console.error("[PassportRenewal] candidate failed", { candidateId: alert.candidateId, error });
      outcomes.push({ candidateId: alert.candidateId, status: alert.status, stage: 0, sent: false, whatsappSent: false, error: "échec" });
    }
  }
  return outcomes;
}
