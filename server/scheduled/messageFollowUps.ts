/**
 * Messagerie clients, deux filets de sécurité lancés par la tâche quotidienne des relances :
 *  - le client n'a pas ouvert le message de son conseiller après 2 jours : un seul rappel (e-mail / WhatsApp), si le type « message »
 *    est activé dans les relances automatiques ; mêmes préférences, heures de silence et plafond hebdomadaire que les autres relances ;
 *  - l'équipe n'a pas répondu au client après 2 jours : une alerte interne (cloche), une seule par attente.
 */
import { and, desc, eq, gte, inArray, isNull, like } from "drizzle-orm";
import { adminNotifications, candidateMessages, candidates } from "../../drizzle/schema";
import { buildUnreadMessageWhatsApp, decideRelanceChannels, isUnreadReminderDue, UNREAD_MESSAGE_MAX_AGE_DAYS } from "../../shared/autoRelance";
import { escapeBrandHtml, renderBrandedEmailHtml } from "../../shared/brandHtml";
import { accountReference } from "../../shared/caseReference";
import { isClosingMessage } from "../../shared/clientMessenger";
import { isJunkMessage } from "../../shared/messageQuality";
import { toE164WhatsApp } from "../../shared/whatsappPhone";
import { sendEmail } from "../_core/email";
import type { getDb } from "../db";
import { notifyAdmins } from "../routers/adminNotifications";
import { countRelancesLast7Days, logRelance, readRelancePrefs, readRelanceSettings, relanceEventsSince } from "../services/autoRelanceStore";
import { siteBaseUrl } from "../services/candidateMessageAttachment";
import { loadHiddenMessageIds } from "../services/hiddenMessages";
import { unansweredSinceByCandidate } from "../services/workboardClientSignals";
import { isWhatsAppConfigured, sendWhatsAppMessage } from "../whatsappService";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;
const DAY_MS = 24 * 60 * 60 * 1000;
export const UNREAD_REMINDER_DAILY_CAP = 40;
export const UNANSWERED_AFTER_DAYS = 2;
export const UNANSWERED_WINDOW_DAYS = 14;
export const UNANSWERED_DAILY_CAP = 15;
export const UNANSWERED_TITLE = "Message client sans réponse";

export async function runUnreadMessageReminders(db: Db, options: { now?: Date; dryRun?: boolean } = {}): Promise<{ planned: number; sent: number; failed: number }> {
  const now = options.now ?? new Date();
  const summary = { planned: 0, sent: 0, failed: 0 };
  const settings = await readRelanceSettings(db);
  if (!settings.enabled || !settings.kinds.message) return summary;
  const unread = await db.select({ id: candidateMessages.id, candidateId: candidateMessages.candidateId, content: candidateMessages.content, attachmentUrl: candidateMessages.attachmentUrl, createdAt: candidateMessages.createdAt })
    .from(candidateMessages).where(and(eq(candidateMessages.senderRole, "advisor"), eq(candidateMessages.isRead, false), gte(candidateMessages.createdAt, new Date(now.getTime() - UNREAD_MESSAGE_MAX_AGE_DAYS * DAY_MS)))).orderBy(desc(candidateMessages.id)).limit(5000);
  const byCandidate = new Map<number, typeof unread>();
  for (const message of unread) byCandidate.set(message.candidateId, [...(byCandidate.get(message.candidateId) ?? []), message]);
  const due = Array.from(byCandidate).filter(([, messages]) => isUnreadReminderDue(messages[0].createdAt, now));
  if (!due.length) return summary;
  const accounts = await db.select().from(candidates).where(and(inArray(candidates.id, due.map(([id]) => id)), isNull(candidates.deletedAt), eq(candidates.emailVerified, true)));
  const whatsappConfigured = isWhatsAppConfigured();
  const url = `${siteBaseUrl()}/mon-espace?section=messages`;

  for (const candidate of accounts) {
    if (summary.planned >= UNREAD_REMINDER_DAILY_CAP) break;
    try {
      // Mêmes messages que ceux que le client voit : jamais de rappel pour un message masqué ou de test.
      const hidden = await loadHiddenMessageIds(db, candidate.id);
      const messages = (byCandidate.get(candidate.id) ?? []).filter((message) => !hidden.has(message.id) && (Boolean(message.attachmentUrl) || !isJunkMessage(message.content)));
      if (!messages.length || !isUnreadReminderDue(messages[0].createdAt, now)) continue;
      const email = candidate.email.trim().toLowerCase();
      if ((await relanceEventsSince(db, email, "message", messages[0].createdAt)).count > 0) continue;
      const channels = decideRelanceChannels({ settings, kind: "message", prefs: await readRelancePrefs(db, candidate.id), sentLast7Days: await countRelancesLast7Days(db, email, now), phoneValid: Boolean(toE164WhatsApp(candidate.phone)), whatsappConfigured, now });
      const base = { email, candidateId: candidate.id, kind: "message" as const, eventRef: `message:${messages[0].id}` };
      const detail = `${messages.length} message(s) du conseiller non lu(s)`;
      if (!channels.any) {
        if (!options.dryRun && !channels.email.send) await logRelance(db, { ...base, channel: "email", status: "skipped", reason: channels.email.reason, detail });
        continue;
      }
      summary.planned += 1;
      if (options.dryRun) continue;
      let sent = false;
      if (channels.email.send) {
        const count = messages.length;
        const title = count > 1 ? `${count} messages de votre conseiller vous attendent` : "Un message de votre conseiller vous attend";
        try {
          await sendEmail({
            to: candidate.email, subject: title,
            html: renderBrandedEmailHtml({ title, bodyHtml: `<p>Bonjour ${escapeBrandHtml(candidate.fullName.trim().split(/\s+/)[0] ?? "")},</p><p>Votre conseiller vous a écrit dans votre espace client et n'a pas encore eu votre retour. Ouvrez la messagerie pour lire son message et lui répondre : votre dossier peut avancer plus vite.</p>`, cta: { label: "Lire et répondre", url }, noteHtml: "Un seul rappel est envoyé pour un même message. Vous pouvez couper les e-mails non indispensables depuis les préférences de votre espace." }),
          });
          sent = true;
          await logRelance(db, { ...base, channel: "email", status: "sent", detail });
        } catch (error) {
          await logRelance(db, { ...base, channel: "email", status: "failed", detail: error instanceof Error ? error.message : "échec d'envoi" });
        }
      }
      if (channels.whatsapp.send) {
        const result = await sendWhatsAppMessage(toE164WhatsApp(candidate.phone) as string, buildUnreadMessageWhatsApp({ fullName: candidate.fullName, count: messages.length, url })).catch((error: unknown) => ({ success: false, error: error instanceof Error ? error.message : "échec d'envoi" }));
        sent = sent || result.success;
        await logRelance(db, { ...base, channel: "whatsapp", status: result.success ? "sent" : "failed", detail: result.success ? detail : result.error ?? "échec d'envoi" });
      }
      if (sent) summary.sent += 1;
      else summary.failed += 1;
    } catch (error) {
      summary.failed += 1;
      console.error("[MessageFollowUps] candidate failed", { candidateId: candidate.id, error });
    }
  }
  return summary;
}

export async function runUnansweredClientAlerts(db: Db, options: { now?: Date; dryRun?: boolean } = {}): Promise<number> {
  const now = options.now ?? new Date();
  const rows = await db.select({ candidateId: candidateMessages.candidateId, senderRole: candidateMessages.senderRole, content: candidateMessages.content, createdAt: candidateMessages.createdAt })
    .from(candidateMessages).where(gte(candidateMessages.createdAt, new Date(now.getTime() - UNANSWERED_WINDOW_DAYS * DAY_MS))).orderBy(desc(candidateMessages.createdAt), desc(candidateMessages.id)).limit(10_000);
  // « Merci », « bien reçu » : le client n'attend rien.
  const waiting = Array.from(unansweredSinceByCandidate(rows.filter((row) => row.senderRole === "advisor" || !isClosingMessage(row.content)))).filter(([, since]) => now.getTime() - since.getTime() >= UNANSWERED_AFTER_DAYS * DAY_MS);
  if (!waiting.length) return 0;
  const accounts = await db.select({ id: candidates.id, fullName: candidates.fullName }).from(candidates).where(and(inArray(candidates.id, waiting.map(([id]) => id)), isNull(candidates.deletedAt)));
  let alerts = 0;
  for (const [candidateId, since] of waiting.sort((a, b) => a[1].getTime() - b[1].getTime())) {
    if (alerts >= UNANSWERED_DAILY_CAP) break;
    const account = accounts.find((item) => item.id === candidateId);
    if (!account) continue;
    const [already] = await db.select({ id: adminNotifications.id }).from(adminNotifications).where(and(eq(adminNotifications.relatedId, `msg-${candidateId}`), like(adminNotifications.title, `${UNANSWERED_TITLE}%`), gte(adminNotifications.createdAt, since))).limit(1);
    if (already) continue;
    alerts += 1;
    if (options.dryRun) continue;
    const days = Math.floor((now.getTime() - since.getTime()) / DAY_MS);
    await notifyAdmins({ type: "new_contact_message", title: `${UNANSWERED_TITLE} depuis ${days} jours`, message: `${account.fullName} (${accountReference(candidateId)}) attend une réponse dans la messagerie.`, relatedId: `msg-${candidateId}`, targetAdminType: "accompagnement" });
  }
  return alerts;
}
