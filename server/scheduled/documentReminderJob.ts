/**
 * Relances automatiques des pièces manquantes.
 * Endpoint : POST /api/scheduled/document-reminders (secret de tâche planifiée requis), corps facultatif {"dryRun": true}
 * pour n'envoyer aucun e-mail et obtenir seulement la liste de ce qui serait envoyé.
 * Cron conseillé : une fois par jour, en fin de matinée (heure du Cameroun) — 0 0 10 * * *
 * Désinscription : GET /api/reminders/stop?e=<e-mail>&t=<jeton signé>
 */
import type { Request, Response } from "express";
import { and, desc, eq, inArray, isNull, like } from "drizzle-orm";
import { agencyDossierDocuments, agencyDossiers, agencySettings, applications, candidateFiles, candidates, clientDocuments, emailDeliveryLogs, evaluations } from "../../drizzle/schema";
import { COMPANY_PROFILE } from "../../client/src/lib/companyContacts";
import { summarizeChecklist, type ChecklistDocument } from "../../client/src/lib/documentChecklist";
import { programContextFromDetails } from "../services/evaluationProgramContext";
import { sendEmail } from "../_core/email";
import { getDb } from "../db";
import { runFlightFollowUps, type FlightFollowUpOutcome } from "./flightFollowUps";
import { runFlightPriceAlerts, type AlertRunSummary } from "./flightPriceAlerts";
import { runReviewInviteEmails, type ReviewInviteOutcome } from "./reviewInviteEmails";
import { runPassportRenewalReminders, type PassportRenewalOutcome } from "./passportRenewalReminders";
import { runBankStatementExpiryReminders, type BankStatementRunSummary } from "./bankStatementExpiryReminders";
import { runOfficialDeadlineReminders, type OfficialDeadlineRunSummary } from "./officialDeadlineReminders";
import { runWeeklyReport } from "../services/weeklyReport";
import { runBalanceDueReminders, type BalanceReminderOutcome } from "./balanceDueReminders";
import { runPartnerReminders, type PartnerReminderSummary } from "./partnerReminders";
import { runUnansweredClientAlerts, runUnreadMessageReminders } from "./messageFollowUps";
import { fetchCheapestForAlert } from "../routers/flights";
import { REMINDER_SUBJECT_PREFIX, buildDocumentReminderEmail, planReminder, reminderOptOutKey, signReminderStopToken, verifyReminderStopToken } from "../services/documentReminders";
import { notifyDocumentReminderWhatsApp } from "../services/clientWhatsAppNotify";
import { countRelancesLast7Days, logRelance, readRelancePrefs, readRelanceSettings, relanceEventsSince } from "../services/autoRelanceStore";
import { decideRelanceChannels } from "../../shared/autoRelance";
import { toE164WhatsApp } from "../../shared/whatsappPhone";
import { isWhatsAppConfigured } from "../whatsappService";
import { agencyEmailMatches } from "../services/agencyDossierEmail";
import { evaluationEmailMatches } from "../services/evaluationEmail";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

export type ReminderOutcome = { email: string; stage: number; missing: number; replace: number; sent: boolean; whatsappSent?: boolean; error?: string };

const secret = () => process.env.JWT_SECRET || "";
const siteUrl = () => (process.env.SITE_URL || COMPANY_PROFILE.website || "https://www.3mtravelagency.com").replace(/\/+$/, "");

const latest = (...dates: Array<Date | null | undefined>): Date => dates.filter((date): date is Date => date instanceof Date).reduce((a, b) => (a > b ? a : b), new Date(0));

const parseDestinations = (value: string | null | undefined): string[] => {
  try {
    const parsed = JSON.parse(value ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string" && item.trim().length > 0) : [];
  } catch {
    return [];
  }
};

export type CandidateAssessment = {
  candidate: typeof candidates.$inferSelect;
  email: string;
  summary: ReturnType<typeof summarizeChecklist>;
  lastActivityAt: Date;
  remindersSinceActivity: number;
  lastReminderAt: Date | null;
  optedOut: boolean;
};

/** Candidats à suivre : compte vérifié et non supprimé, à l'étape « documents » ou avec un dossier payé qui attend ses pièces. */
export async function loadCandidatesAwaitingDocuments(db: Db, limit = 500) {
  const waiting = await db.select({ email: applications.email }).from(applications).where(and(inArray(applications.dossierStatus, ["paye", "en_attente_documents"]), isNull(applications.deletedAt))).limit(2000);
  const waitingEmails = Array.from(new Set(waiting.map((row) => row.email.trim().toLowerCase())));
  const rows = await db.select().from(candidates).where(and(isNull(candidates.deletedAt), eq(candidates.emailVerified, true))).limit(5000);
  return rows.filter((candidate) => candidate.emailVerified && !candidate.deletedAt && (candidate.dossierStatus === "documents" || waitingEmails.includes(candidate.email.trim().toLowerCase()))).slice(0, limit);
}

/** Où en est ce candidat : pièces manquantes de sa checklist (pays x visa), dernière activité, relances déjà reçues. */
export async function assessCandidate(db: Db, candidate: typeof candidates.$inferSelect): Promise<CandidateAssessment> {
  const email = candidate.email.trim().toLowerCase();
  const [optOut] = await db.select({ id: agencySettings.id }).from(agencySettings).where(eq(agencySettings.settingKey, reminderOptOutKey(email))).limit(1);
  const files = await db.select({ fileType: candidateFiles.fileType, fileName: candidateFiles.fileName, status: candidateFiles.status, uploadedAt: candidateFiles.uploadedAt }).from(candidateFiles).where(eq(candidateFiles.candidateId, candidate.id));
  const agencyRows = await db.select({ id: agencyDossiers.id }).from(agencyDossiers).where(agencyEmailMatches(candidate.email)).limit(5);
  const agencyDocs = agencyRows.length ? await db.select({ documentType: agencyDossierDocuments.documentType, documentName: agencyDossierDocuments.documentName, verificationStatus: agencyDossierDocuments.verificationStatus, createdAt: agencyDossierDocuments.createdAt }).from(agencyDossierDocuments).where(inArray(agencyDossierDocuments.dossierId, agencyRows.map((row) => row.id))) : [];
  const clientDocs = await db.select({ documentType: clientDocuments.documentType, documentName: clientDocuments.documentName, verificationStatus: clientDocuments.verificationStatus, uploadedAt: clientDocuments.uploadedAt }).from(clientDocuments).where(eq(clientDocuments.candidateEmail, candidate.email));
  const [evaluation] = await db.select({ projectType: evaluations.projectType, projectDetailsJson: evaluations.projectDetailsJson }).from(evaluations).where(evaluationEmailMatches(candidate.email)).orderBy(desc(evaluations.createdAt)).limit(1);

  const documents: ChecklistDocument[] = [
    ...files.map((file) => ({ documentType: file.fileType, documentName: file.fileName, status: file.status })),
    ...agencyDocs.map((doc) => ({ documentType: doc.documentType, documentName: doc.documentName, verificationStatus: doc.verificationStatus })),
    ...clientDocs.map((doc) => ({ documentType: doc.documentType, documentName: doc.documentName, verificationStatus: doc.verificationStatus === "approved" ? "verified" : doc.verificationStatus })),
  ];
  const destination = parseDestinations(candidate.preferredDestinations)[0] || candidate.destination;
  // Même liste que dans l'espace client : pays × visa × programme × domaine déclarés dans l'évaluation.
  const summary = summarizeChecklist(destination, evaluation?.projectType, documents, [], programContextFromDetails(evaluation?.projectDetailsJson));
  const lastActivityAt = latest(candidate.lastLoginAt, candidate.createdAt, ...files.map((file) => file.uploadedAt), ...agencyDocs.map((doc) => doc.createdAt), ...clientDocs.map((doc) => doc.uploadedAt));
  const sentLogs = await db.select({ createdAt: emailDeliveryLogs.createdAt }).from(emailDeliveryLogs).where(and(eq(emailDeliveryLogs.recipientEmail, email), like(emailDeliveryLogs.subject, `${REMINDER_SUBJECT_PREFIX}%`), eq(emailDeliveryLogs.status, "sent"))).orderBy(desc(emailDeliveryLogs.createdAt)).limit(10);
  return { candidate, email, summary, lastActivityAt, remindersSinceActivity: sentLogs.filter((log) => log.createdAt > lastActivityAt).length, lastReminderAt: sentLogs[0]?.createdAt ?? null, optedOut: Boolean(optOut) };
}

export async function runDocumentReminders(db: Db, options: { now?: Date; dryRun?: boolean; limit?: number } = {}): Promise<ReminderOutcome[]> {
  const now = options.now ?? new Date();
  const outcomes: ReminderOutcome[] = [];
  // Réglages communs des relances automatiques (interrupteurs, calendrier, plafond hebdomadaire) : coupé = rien ne part.
  const settings = await readRelanceSettings(db);
  if (!settings.enabled || !settings.kinds.documents) return outcomes;
  const targets = await loadCandidatesAwaitingDocuments(db, options.limit ?? 500);
  const whatsappConfigured = isWhatsAppConfigured();

  for (const candidate of targets) {
    const email = candidate.email.trim().toLowerCase();
    try {
      const assessment = await assessCandidate(db, candidate);
      const { summary } = assessment;
      // Une relance partie seulement par WhatsApp (e-mails coupés) compte aussi : sinon elle repartirait chaque jour.
      const journal = await relanceEventsSince(db, email, "documents", assessment.lastActivityAt).catch(() => ({ count: 0, lastAt: null }));
      const remindersSinceActivity = Math.max(assessment.remindersSinceActivity, journal.count);
      const lastReminderAt = [assessment.lastReminderAt, journal.lastAt].filter((date): date is Date => date instanceof Date).sort((a, b) => b.getTime() - a.getTime())[0] ?? null;
      const decision = planReminder({ email, fullName: candidate.fullName, lastActivityAt: assessment.lastActivityAt, remindersSinceActivity, lastReminderAt, missing: summary.missing, replace: summary.replace, total: summary.total, optedOut: assessment.optedOut }, now, settings.documentScheduleDays, settings.minDaysBetween);
      if (!decision.due) continue;

      const prefs = await readRelancePrefs(db, candidate.id);
      const sentLast7Days = await countRelancesLast7Days(db, email, now).catch(() => 0);
      const channels = decideRelanceChannels({ settings, kind: "documents", prefs, sentLast7Days, phoneValid: Boolean(toE164WhatsApp(candidate.phone)), whatsappConfigured, now });
      const eventRef = `documents:${candidate.id}:${decision.stage}:${now.toISOString().slice(0, 10)}`;
      const detail = `Relance ${decision.stage} : ${summary.missing} pièce(s) manquante(s), ${summary.replace} à remplacer`;
      if (options.dryRun) {
        if (channels.any) outcomes.push({ email, stage: decision.stage, missing: summary.missing, replace: summary.replace, sent: false, whatsappSent: false });
        continue;
      }
      if (!channels.any) {
        // Relance due mais bloquée (plafond, heures de silence, refus…) : tracée une fois pour que l'équipe sache pourquoi.
        if (!channels.email.send) await logRelance(db, { email, candidateId: candidate.id, kind: "documents", channel: "email", status: "skipped", reason: channels.email.reason, eventRef, detail });
        continue;
      }

      let emailSent = false;
      if (channels.email.send) {
        const message = buildDocumentReminderEmail({
          fullName: candidate.fullName,
          stage: decision.stage,
          finalStage: settings.documentScheduleDays.length,
          missing: summary.missing,
          replace: summary.replace,
          total: summary.total,
          firstLabel: summary.firstReplaceLabel ?? summary.firstMissingLabel,
          siteUrl: siteUrl(),
          whatsappNumber: COMPANY_PROFILE.offices.cameroon.whatsappNumber,
          whatsappDisplay: COMPANY_PROFILE.offices.cameroon.whatsappDisplay,
          stopUrl: `${siteUrl()}/api/reminders/stop?e=${encodeURIComponent(email)}&t=${signReminderStopToken(email, secret())}`,
        });
        try {
          await sendEmail({ to: candidate.email, subject: message.subject, html: message.html });
          await db.insert(emailDeliveryLogs).values({ recipientEmail: email, subject: message.subject.slice(0, 255), status: "sent" });
          emailSent = true;
          await logRelance(db, { email, candidateId: candidate.id, kind: "documents", channel: "email", status: "sent", eventRef, detail });
        } catch (mailError) {
          await logRelance(db, { email, candidateId: candidate.id, kind: "documents", channel: "email", status: "failed", eventRef, detail: mailError instanceof Error ? mailError.message : "échec d'envoi" });
        }
      } else {
        await logRelance(db, { email, candidateId: candidate.id, kind: "documents", channel: "email", status: "skipped", reason: channels.email.reason, eventRef, detail });
      }

      let whatsappSent = false;
      if (channels.whatsapp.send) {
        try {
          const wa = await notifyDocumentReminderWhatsApp({
            phone: candidate.phone,
            candidateName: candidate.fullName,
            stage: decision.stage,
            missing: summary.missing,
            replace: summary.replace,
            firstLabel: summary.firstReplaceLabel ?? summary.firstMissingLabel,
          });
          whatsappSent = wa.sent;
          await logRelance(db, { email, candidateId: candidate.id, kind: "documents", channel: "whatsapp", status: wa.sent ? "sent" : "failed", eventRef, detail: wa.sent ? detail : wa.error ?? "échec d'envoi" });
        } catch (waError) {
          console.warn("[DocumentReminders] WhatsApp skip", { candidateId: candidate.id, waError });
          await logRelance(db, { email, candidateId: candidate.id, kind: "documents", channel: "whatsapp", status: "failed", eventRef, detail: "échec d'envoi" });
        }
      } else {
        await logRelance(db, { email, candidateId: candidate.id, kind: "documents", channel: "whatsapp", status: "skipped", reason: channels.whatsapp.reason, eventRef });
      }
      outcomes.push({ email, stage: decision.stage, missing: summary.missing, replace: summary.replace, sent: emailSent, whatsappSent, ...(emailSent || whatsappSent ? {} : { error: "échec" }) });
    } catch (error) {
      console.error("[DocumentReminders] candidate failed", { candidateId: candidate.id, error });
      outcomes.push({ email, stage: 0, missing: 0, replace: 0, sent: false, whatsappSent: false, error: "échec" });
    }
  }
  return outcomes;
}

export async function handleDocumentReminderJob(req: Request, res: Response): Promise<void> {
  try {
    const db = await getDb();
    if (!db) {
      res.status(500).json({ error: "Database unavailable" });
      return;
    }
    const dryRun = Boolean((req.body as { dryRun?: unknown } | undefined)?.dryRun);
    const outcomes = await runDocumentReminders(db, { dryRun });
    // Relances des réservations de vol (devis non payés, rappel avant départ) : même tâche quotidienne, un échec ici ne masque jamais les documents.
    let flights: FlightFollowUpOutcome[] = [];
    try {
      flights = await runFlightFollowUps(db, { dryRun });
    } catch (error) {
      console.error("[FlightFollowUps] job failed", error);
    }
    // Alertes de baisse de tarif : au plus 8 relevés payants par passage ; en aperçu, aucun relevé ni e-mail. Un échec ne masque rien d'autre.
    let alerts: (AlertRunSummary & { disabled?: boolean }) | null = null;
    try {
      alerts = await runFlightPriceAlerts(db, { dryRun, fetchCheapest: fetchCheapestForAlert });
    } catch (error) {
      console.error("[FlightPriceAlerts] job failed", error);
    }
    // Invitations à donner un avis (visa accordé, jamais invité) : même tâche quotidienne, 15 e-mails au plus par passage.
    let reviewInvites: ReviewInviteOutcome[] = [];
    try {
      reviewInvites = await runReviewInviteEmails(db, { dryRun });
    } catch (error) {
      console.error("[ReviewInviteEmails] job failed", error);
    }
    // Passeports expirés ou trop courts (date saisie par un agent) : rappel au candidat, 2 au plus par passeport. Un échec ne masque rien d'autre.
    let passportRenewals: PassportRenewalOutcome[] = [];
    try {
      passportRenewals = await runPassportRenewalReminders(db, { dryRun });
    } catch (error) {
      console.error("[PassportRenewal] job failed", error);
    }
    // Relevés bancaires dont la date de validité (saisie à la validation) approche ou est passée : candidat + équipe, une fois par étape.
    let bankStatements: BankStatementRunSummary = { outcomes: [], teamEmailSent: false, planned: 0 };
    try {
      bankStatements = await runBankStatementExpiryReminders(db, { dryRun });
    } catch (error) {
      console.error("[BankStatementValidity] job failed", error);
    }
    // Délais officiels (invitation, visite médicale, biométrie, test de langue) et échéances de dossier : une alerte par étape. Un échec ne masque rien d'autre.
    let officialDeadlines: OfficialDeadlineRunSummary = { outcomes: [], teamEmailSent: false, planned: 0 };
    try {
      officialDeadlines = await runOfficialDeadlineReminders(db, { dryRun });
    } catch (error) {
      console.error("[OfficialDeadlines] job failed", error);
    }
    // Solde des frais d'ouverture : relances J-3, J, J+7, J+14 après l'échéance fixée par un agent. Un échec ne masque rien d'autre.
    let balanceReminders: BalanceReminderOutcome[] = [];
    try {
      balanceReminders = await runBalanceDueReminders(db, { dryRun });
    } catch (error) {
      console.error("[BalanceDueReminders] job failed", error);
    }
    // Messagerie : rappel au client d'un message non lu, alerte à l'équipe d'un message client sans réponse. Un échec ne masque rien d'autre.
    let messages = { planned: 0, sent: 0, failed: 0 };
    let unansweredAlerts = 0;
    try {
      messages = await runUnreadMessageReminders(db, { dryRun });
      unansweredAlerts = await runUnansweredClientAlerts(db, { dryRun });
    } catch (error) {
      console.error("[MessageFollowUps] job failed", error);
    }
    // Partenaires : signature ou retour attendu (si la direction l'a activé), dossiers à reprendre par l'équipe. Un échec ne masque rien d'autre.
    let partners: PartnerReminderSummary = { planned: 0, sent: 0, failed: 0, teamAlerts: 0 };
    try {
      partners = await runPartnerReminders(db, { dryRun });
    } catch (error) {
      console.error("[PartnerReminders] job failed", error);
    }
    // Rapport hebdomadaire de l'équipe (dossiers, relances, blocages) : le lundi, une seule fois par semaine. Un échec ne masque rien d'autre.
    let weeklyReport: { sent: number; skipped: string | null } = { sent: 0, skipped: null };
    try {
      weeklyReport = await runWeeklyReport(db, new Date(), { wholeMonday: true, dryRun });
    } catch (error) {
      console.error("[rapport-hebdo] job failed", error);
    }
    res.json({ messages: { ...messages, unansweredAlerts }, partners, officialDeadlines: { candidatesNotified: officialDeadlines.outcomes.filter((outcome) => outcome.candidateNotified).length, emailsSent: officialDeadlines.outcomes.filter((outcome) => outcome.emailSent).length, teamAlerted: officialDeadlines.outcomes.filter((outcome) => outcome.teamAlerted).length, teamEmailSent: officialDeadlines.teamEmailSent, planned: dryRun ? officialDeadlines.planned : undefined, failed: officialDeadlines.outcomes.filter((outcome) => outcome.error).length, outcomes: officialDeadlines.outcomes.map((outcome) => ({ kind: outcome.kind, stage: outcome.stage, candidateNotified: outcome.candidateNotified, teamAlerted: outcome.teamAlerted })) }, balanceReminders: { sent: balanceReminders.filter((outcome) => outcome.sent).length, planned: dryRun ? balanceReminders.length : undefined, teamAlerted: balanceReminders.filter((outcome) => outcome.teamAlerted).length, failed: balanceReminders.filter((outcome) => outcome.error).length, outcomes: balanceReminders.map((outcome) => ({ step: outcome.step, sent: outcome.sent })) }, weeklyReport, bankStatements: { candidatesNotified: bankStatements.outcomes.filter((outcome) => outcome.candidateNotified).length, emailsSent: bankStatements.outcomes.filter((outcome) => outcome.emailSent).length, teamAlerted: bankStatements.outcomes.filter((outcome) => outcome.teamAlerted).length, teamEmailSent: bankStatements.teamEmailSent, planned: dryRun ? bankStatements.planned : undefined, failed: bankStatements.outcomes.filter((outcome) => outcome.error).length, outcomes: bankStatements.outcomes.map((outcome) => ({ stage: outcome.stage, candidateNotified: outcome.candidateNotified, teamAlerted: outcome.teamAlerted })) }, passportRenewals: { sent: passportRenewals.filter((outcome) => outcome.sent).length, planned: dryRun ? passportRenewals.length : undefined, whatsappSent: passportRenewals.filter((outcome) => outcome.whatsappSent).length, failed: passportRenewals.filter((outcome) => outcome.error).length, outcomes: passportRenewals.map((outcome) => ({ status: outcome.status, stage: outcome.stage, sent: outcome.sent })) }, alerts, reviewInvites: { sent: reviewInvites.filter((outcome) => outcome.sent).length, planned: dryRun ? reviewInvites.length : undefined, outcomes: reviewInvites.map((outcome) => ({ reason: outcome.reason, sent: outcome.sent })) }, flights: { sent: flights.filter((outcome) => outcome.sent).length, planned: dryRun ? flights.length : undefined, failed: flights.filter((outcome) => outcome.error).length, outcomes: flights.map((outcome) => ({ kind: outcome.kind, stage: outcome.stage, sent: outcome.sent })) }, dryRun, sent: outcomes.filter((outcome) => outcome.sent).length, whatsappSent: outcomes.filter((outcome) => outcome.whatsappSent).length, planned: dryRun ? outcomes.length : undefined, failed: outcomes.filter((outcome) => outcome.error).length, outcomes: outcomes.map((outcome) => ({ stage: outcome.stage, missing: outcome.missing, replace: outcome.replace, sent: outcome.sent, whatsappSent: Boolean(outcome.whatsappSent) })) });
  } catch (error) {
    console.error("[DocumentReminders] job failed", error);
    res.status(500).json({ error: "Reminder job failed" });
  }
}

/** Page de désinscription : jeton signé requis ; enregistre l'adresse dans les réglages, sans compte ni mot de passe. */
export async function handleReminderStop(req: Request, res: Response): Promise<void> {
  const email = typeof req.query.e === "string" ? req.query.e.trim().toLowerCase() : "";
  const token = typeof req.query.t === "string" ? req.query.t : "";
  const page = (title: string, body: string) => `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title}</title></head><body style="font-family:Arial,sans-serif;max-width:520px;margin:64px auto;padding:0 20px;color:#172554"><h1 style="font-size:22px">${title}</h1><p>${body}</p><p><a href="${siteUrl()}/mon-espace" style="color:#1d4ed8">Ouvrir mon espace client</a></p></body></html>`;
  if (!email || !verifyReminderStopToken(email, token, secret())) {
    res.status(400).type("html").send(page("Lien invalide", "Ce lien de désinscription n’est pas valide ou a été modifié."));
    return;
  }
  try {
    const db = await getDb();
    if (!db) throw new Error("db unavailable");
    const key = reminderOptOutKey(email);
    const [existing] = await db.select({ id: agencySettings.id }).from(agencySettings).where(eq(agencySettings.settingKey, key)).limit(1);
    if (!existing) await db.insert(agencySettings).values({ settingKey: key, settingValue: new Date().toISOString() });
    res.type("html").send(page("Rappels arrêtés", "Vous ne recevrez plus de rappels automatiques pour vos documents. Votre dossier reste suivi normalement, et vous pouvez envoyer vos pièces à tout moment depuis votre espace client."));
  } catch (error) {
    console.error("[DocumentReminders] stop failed", error);
    res.status(500).type("html").send(page("Une erreur est survenue", "Votre demande n’a pas pu être enregistrée. Écrivez-nous et nous arrêterons les rappels manuellement."));
  }
}
