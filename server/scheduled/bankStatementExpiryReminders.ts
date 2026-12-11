/**
 * Alertes « relevé bancaire bientôt expiré / expiré » (date saisie par l'équipe à la validation de la pièce).
 * Lancées par la même tâche quotidienne que les relances de documents et les rappels passeport
 * (POST /api/scheduled/document-reminders) ; en aperçu (dryRun) rien n'est envoyé ni enregistré.
 *
 * Candidat : notification dans son espace + e-mail (compte vérifié, non supprimé, préférences et désinscription des rappels
 * respectées) + WhatsApp si Twilio est configuré et que le candidat ne l'a pas coupé. Une fois par étape et par pièce.
 * Équipe : cloche de l'administration + un seul e-mail récapitulatif par passage à l'adresse de l'équipe.
 */
import { and, eq, isNull } from "drizzle-orm";
import { adminNotifications, candidates, emailDeliveryLogs } from "../../drizzle/schema";
import { clientNotifications } from "../../drizzle/caseTrackingSchema";
import { candidateNotificationPrefs } from "../../drizzle/remoteSupportSchema";
import { COMPANY_PROFILE } from "../../client/src/lib/companyContacts";
import { BANK_STATEMENT_SOON_DAYS, bankStatementSentence, buildBankStatementEmail, buildTeamBankDigest, planBankNotice, type TeamBankAlert } from "../../shared/bankStatementValidity";
import { sendEmail } from "../_core/email";
import type { getDb } from "../db";
import { loadBankValidityDue, markBankNotice } from "../services/bankStatementValidityStore";
import { reminderOptOutKey, signReminderStopToken } from "../services/documentReminders";
import { emailAllowed } from "../services/candidateSecurity";
import { notifyBankStatementWhatsApp } from "../services/clientWhatsAppNotify";
import { RECRUITMENT_TEAM_EMAIL } from "../services/recruitmentRelay";
import { agencySettings } from "../../drizzle/schema";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

/** Plafond de rappels candidats par passage : jamais une rafale si beaucoup de dates tombent le même jour. */
export const BANK_STATEMENT_DAILY_CAP = 40;
export const BANK_TEAM_EMAIL = RECRUITMENT_TEAM_EMAIL;

export type BankStatementOutcome = { rowId: number; stage: "soon" | "expired"; candidateNotified: boolean; emailSent: boolean; whatsappSent: boolean; teamAlerted: boolean; error?: string };
export type BankStatementRunSummary = { outcomes: BankStatementOutcome[]; teamEmailSent: boolean; planned: number };

const siteUrl = () => (process.env.SITE_URL || COMPANY_PROFILE.website || "https://www.3mtravelagency.com").replace(/\/+$/, "");
const isoDay = (date: Date) => date.toISOString().slice(0, 10);

export async function runBankStatementExpiryReminders(db: Db, options: { now?: Date; dryRun?: boolean } = {}): Promise<BankStatementRunSummary> {
  const now = options.now ?? new Date();
  const horizon = new Date(now.getTime() + BANK_STATEMENT_SOON_DAYS * 24 * 60 * 60 * 1000);
  const rows = await loadBankValidityDue(db, isoDay(horizon));
  const outcomes: BankStatementOutcome[] = [];
  const teamAlerts: Array<TeamBankAlert & { rowId: number }> = [];
  let candidateSends = 0;

  for (const row of rows) {
    const candidatePlan = planBankNotice({ validUntil: row.validUntil, lastStage: row.candidateNoticeStage }, now);
    const teamPlan = planBankNotice({ validUntil: row.validUntil, lastStage: row.teamNoticeStage }, now);
    if (!candidatePlan.due && !teamPlan.due) continue;
    const stage = (candidatePlan.stage ?? teamPlan.stage)!;
    const outcome: BankStatementOutcome = { rowId: row.id, stage, candidateNotified: false, emailSent: false, whatsappSent: false, teamAlerted: false };
    if (teamPlan.due) teamAlerts.push({ rowId: row.id, candidateName: row.candidateName || "Candidat", caseNumber: row.caseNumber, label: row.documentLabel, validUntil: row.validUntil, stage });
    if (options.dryRun) {
      outcome.candidateNotified = candidatePlan.due && Boolean(row.candidateId);
      outcome.teamAlerted = teamPlan.due;
      outcomes.push(outcome);
      continue;
    }
    try {
      if (candidatePlan.due && row.candidateId && candidateSends < BANK_STATEMENT_DAILY_CAP) {
        const [person] = await db.select({ id: candidates.id, email: candidates.email, fullName: candidates.fullName, phone: candidates.phone, emailVerified: candidates.emailVerified })
          .from(candidates).where(and(eq(candidates.id, row.candidateId), isNull(candidates.deletedAt))).limit(1);
        if (person) {
          candidateSends += 1;
          // Espace candidat : toujours (c'est son dossier), même sans e-mail.
          await db.insert(clientNotifications).values({ candidateId: person.id, caseId: row.caseId, type: "bank_statement_validity", title: stage === "expired" ? "Relevé bancaire à remplacer" : "Relevé bancaire bientôt à renouveler", body: bankStatementSentence(stage, row.validUntil, row.documentLabel), actionUrl: "/mon-espace?section=documents", isRead: false });
          const email = person.email?.trim().toLowerCase() ?? "";
          const [optOut] = email ? await db.select({ id: agencySettings.id }).from(agencySettings).where(eq(agencySettings.settingKey, reminderOptOutKey(email))).limit(1) : [];
          if (email && person.emailVerified && !optOut && (await emailAllowed(db, person.id, now))) {
            const message = buildBankStatementEmail({
              fullName: person.fullName, stage, validUntil: row.validUntil, label: row.documentLabel, siteUrl: siteUrl(),
              whatsappNumber: COMPANY_PROFILE.offices.cameroon.whatsappNumber, whatsappDisplay: COMPANY_PROFILE.offices.cameroon.whatsappDisplay,
              stopUrl: `${siteUrl()}/api/reminders/stop?e=${encodeURIComponent(email)}&t=${signReminderStopToken(email, process.env.JWT_SECRET || "")}`,
            });
            await sendEmail({ to: person.email, subject: message.subject, html: message.html });
            await db.insert(emailDeliveryLogs).values({ recipientEmail: email, subject: message.subject.slice(0, 255), status: "sent" });
            outcome.emailSent = true;
          }
          if (!optOut) {
            try {
              const [prefs] = await db.select({ optIn: candidateNotificationPrefs.whatsappOptIn }).from(candidateNotificationPrefs).where(eq(candidateNotificationPrefs.candidateId, person.id)).limit(1);
              if (prefs?.optIn !== 0) outcome.whatsappSent = (await notifyBankStatementWhatsApp({ phone: person.phone, candidateName: person.fullName, stage, validUntil: row.validUntil, label: row.documentLabel })).sent;
            } catch (waError) {
              console.warn("[BankStatementValidity] WhatsApp skip", { rowId: row.id, waError });
            }
          }
          outcome.candidateNotified = true;
        }
        await markBankNotice(db, row.id, "candidate", stage, now);
      } else if (candidatePlan.due && !row.candidateId) {
        // Dossier sans compte : rien à envoyer au candidat, l'étape est notée pour ne pas réessayer chaque jour.
        await markBankNotice(db, row.id, "candidate", stage, now);
      }
      if (teamPlan.due) {
        await db.insert(adminNotifications).values({ type: "new_document", title: stage === "expired" ? "Relevé bancaire expiré" : "Relevé bancaire bientôt expiré", message: `${row.candidateName || "Candidat"}${row.caseNumber ? ` (${row.caseNumber})` : ""} — ${row.documentLabel} : ${stage === "expired" ? "expiré le" : "expire le"} ${row.validUntil}.`.slice(0, 1000), relatedId: `bank_validity:${row.id}`.slice(0, 100), targetAdminType: null, isRead: false });
        await markBankNotice(db, row.id, "team", stage, now);
        outcome.teamAlerted = true;
      }
    } catch (error) {
      console.error("[BankStatementValidity] row failed", { rowId: row.id, error });
      outcome.error = "échec";
    }
    outcomes.push(outcome);
  }

  let teamEmailSent = false;
  const alerted = options.dryRun ? teamAlerts : teamAlerts.filter((alert) => outcomes.some((outcome) => outcome.rowId === alert.rowId && outcome.teamAlerted));
  if (!options.dryRun && alerted.length > 0) {
    try {
      const digest = buildTeamBankDigest(alerted, `${siteUrl()}/admin`);
      await sendEmail({ to: BANK_TEAM_EMAIL, subject: digest.subject, html: digest.html, brand: false });
      teamEmailSent = true;
    } catch (error) {
      console.warn("[BankStatementValidity] team digest failed", error instanceof Error ? error.message : error);
    }
  }
  return { outcomes, teamEmailSent, planned: options.dryRun ? outcomes.length : 0 };
}
