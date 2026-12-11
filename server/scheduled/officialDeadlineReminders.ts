/**
 * Alertes des délais officiels et des échéances de dossier (circuit de procédure, agency_settings « procedure_circuit:* »).
 * Lancées par la minuterie horaire du circuit (heures de bureau) et par la tâche quotidienne POST /api/scheduled/document-reminders.
 * En aperçu (dryRun) rien n'est envoyé ni enregistré.
 *
 * Candidat, à chaque étape (« date à retenir » selon le type, « date limite proche », « date dépassée »), une seule fois :
 *  - notification dans son espace (toujours, s'il a un compte) ;
 *  - e-mail si le compte est vérifié, non désinscrit des rappels, et que ses préférences l'autorisent ;
 *  - WhatsApp si Twilio est configuré et que le candidat ne l'a pas coupé.
 * Équipe, aux étapes « proche » et « dépassée » : cloche de l'administration + un seul e-mail récapitulatif par passage.
 * Une échéance dépassée depuis plus de 30 jours est seulement marquée (aucun envoi), pour ne jamais relancer de vieux dossiers.
 */
import { and, eq, isNull, like, sql } from "drizzle-orm";
import { adminNotifications, agencyDossiers, agencySettings, applications, candidates, emailDeliveryLogs } from "../../drizzle/schema";
import { clientNotifications } from "../../drizzle/caseTrackingSchema";
import { candidateNotificationPrefs } from "../../drizzle/remoteSupportSchema";
import { COMPANY_PROFILE } from "../../client/src/lib/companyContacts";
import {
  buildOfficialDeadlineEmail, buildOfficialDeadlineWhatsApp, buildTeamDeadlineDigest, officialDeadlineDef, officialDeadlineSentence, officialDeadlineTitle, planOfficialNotice,
  type OfficialDeadlineStage, type TeamDeadlineAlert,
} from "../../shared/officialDeadlines";
import type { CircuitRecord } from "../../shared/procedureCircuit";
import { sendEmail } from "../_core/email";
import type { getDb } from "../db";
import { CIRCUIT_PREFIX, parseCircuitRecord, parseCircuitRef } from "../services/procedureCircuit";
import { reminderOptOutKey, signReminderStopToken } from "../services/documentReminders";
import { emailAllowed } from "../services/candidateSecurity";
import { notifyOfficialDeadlineWhatsApp } from "../services/clientWhatsAppNotify";
import { RECRUITMENT_TEAM_EMAIL } from "../services/recruitmentRelay";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

/** Plafond d'e-mails / WhatsApp candidats par passage ; le reste part au passage suivant (rien n'est marqué). */
export const OFFICIAL_DEADLINE_RUN_CAP = 40;
export const OFFICIAL_DEADLINE_TEAM_EMAIL = RECRUITMENT_TEAM_EMAIL;

export type OfficialDeadlineOutcome = {
  dossier: string; deadlineId: string; kind: string; stage: OfficialDeadlineStage;
  candidateNotified: boolean; emailSent: boolean; whatsappSent: boolean; teamAlerted: boolean; silent: boolean; error?: string;
};
export type OfficialDeadlineRunSummary = { outcomes: OfficialDeadlineOutcome[]; teamEmailSent: boolean; planned: number };

const siteUrl = () => (process.env.SITE_URL || COMPANY_PROFILE.website || "https://www.3mtravelagency.com").replace(/\/+$/, "");

type Owner = { candidateId: number | null; dossierNumber: string; fullName: string };

async function resolveOwner(db: Db, key: string): Promise<Owner | null> {
  const ref = parseCircuitRef(key.replace(":", "_"));
  if (!ref) return null;
  if (ref.source === "online") {
    const [app] = await db.select({ candidateId: applications.candidateId, dossierNumber: applications.dossierNumber, fullName: applications.fullName, email: applications.email, deletedAt: applications.deletedAt }).from(applications).where(eq(applications.id, ref.id)).limit(1);
    if (!app || app.deletedAt) return null;
    let candidateId = app.candidateId ?? null;
    if (!candidateId && app.email) {
      const [account] = await db.select({ id: candidates.id }).from(candidates).where(sql`LOWER(${candidates.email}) = LOWER(${app.email})`).limit(1);
      candidateId = account?.id ?? null;
    }
    return { candidateId, dossierNumber: app.dossierNumber ?? "", fullName: app.fullName ?? "" };
  }
  const [dossier] = await db.select({ email: agencyDossiers.email, fullName: agencyDossiers.fullName }).from(agencyDossiers).where(and(eq(agencyDossiers.id, ref.id), isNull(agencyDossiers.deletedAt))).limit(1);
  if (!dossier) return null;
  let candidateId: number | null = null;
  if (dossier.email) {
    const [account] = await db.select({ id: candidates.id }).from(candidates).where(sql`LOWER(${candidates.email}) = LOWER(${dossier.email})`).limit(1);
    candidateId = account?.id ?? null;
  }
  return { candidateId, dossierNumber: `3M-AGN-${String(ref.id).padStart(4, "0")}`, fullName: dossier.fullName ?? "" };
}

export async function runOfficialDeadlineReminders(db: Db, options: { now?: Date; dryRun?: boolean } = {}): Promise<OfficialDeadlineRunSummary> {
  const now = options.now ?? new Date();
  const settings = await db.select({ id: agencySettings.id, key: agencySettings.settingKey, value: agencySettings.settingValue }).from(agencySettings).where(like(agencySettings.settingKey, `${CIRCUIT_PREFIX}%`)).limit(5000);
  const outcomes: OfficialDeadlineOutcome[] = [];
  const teamAlerts: TeamDeadlineAlert[] = [];
  let sends = 0;

  for (const row of settings) {
    const record = parseCircuitRecord(row.value);
    const plans = record.deadlines.map((deadline) => ({
      deadline,
      candidate: planOfficialNotice({ dueOn: deadline.dueOn, doneAt: deadline.doneAt, kind: deadline.kind, lastStage: deadline.noticeStage, legacyNotifiedAt: deadline.notifiedAt }, now, "candidate"),
      team: planOfficialNotice({ dueOn: deadline.dueOn, doneAt: deadline.doneAt, kind: deadline.kind, lastStage: deadline.teamNoticeStage, legacyNotifiedAt: deadline.notifiedAt }, now, "team"),
    })).filter((plan) => plan.candidate.due || plan.team.due);
    if (plans.length === 0) continue;
    const key = String(row.key).slice(CIRCUIT_PREFIX.length);
    const owner = await resolveOwner(db, key);
    if (!owner) continue;

    const updates = new Map<string, Partial<CircuitRecord["deadlines"][number]>>();
    let person: { id: number; email: string; fullName: string; phone: string | null; emailVerified: boolean } | null | undefined;

    for (const plan of plans) {
      const { deadline } = plan;
      const stage = (plan.candidate.stage ?? plan.team.stage)!;
      const outcome: OfficialDeadlineOutcome = { dossier: key, deadlineId: deadline.id, kind: officialDeadlineDef(deadline.kind).kind, stage, candidateNotified: false, emailSent: false, whatsappSent: false, teamAlerted: false, silent: plan.candidate.silent || plan.team.silent };
      const teamAlert: TeamDeadlineAlert = { candidateName: owner.fullName || "Candidat", dossierNumber: owner.dossierNumber, kind: deadline.kind, label: deadline.label, dueOn: deadline.dueOn, stage };
      if (options.dryRun) {
        outcome.candidateNotified = plan.candidate.due && !plan.candidate.silent && Boolean(owner.candidateId);
        outcome.teamAlerted = plan.team.due && !plan.team.silent;
        if (outcome.teamAlerted) teamAlerts.push(teamAlert);
        outcomes.push(outcome);
        continue;
      }
      try {
        const update: Partial<CircuitRecord["deadlines"][number]> = {};
        if (plan.candidate.due) {
          if (plan.candidate.silent || !owner.candidateId) {
            update.noticeStage = plan.candidate.stage;
          } else if (sends < OFFICIAL_DEADLINE_RUN_CAP) {
            if (person === undefined) {
              const [found] = await db.select({ id: candidates.id, email: candidates.email, fullName: candidates.fullName, phone: candidates.phone, emailVerified: candidates.emailVerified })
                .from(candidates).where(and(eq(candidates.id, owner.candidateId), isNull(candidates.deletedAt))).limit(1);
              person = found ? { ...found, emailVerified: Boolean(found.emailVerified) } : null;
            }
            const candidateStage = plan.candidate.stage!;
            const message = { stage: candidateStage, kind: deadline.kind, label: deadline.label, dueOn: deadline.dueOn, daysLeft: plan.candidate.daysLeft, dossierNumber: owner.dossierNumber };
            if (person) {
              sends += 1;
              await db.insert(clientNotifications).values({ candidateId: person.id, type: "dossier_deadline", title: officialDeadlineTitle(candidateStage, deadline.kind), body: officialDeadlineSentence(message), actionUrl: "/mon-espace", isRead: false });
              const email = person.email?.trim().toLowerCase() ?? "";
              const [optOut] = email ? await db.select({ id: agencySettings.id }).from(agencySettings).where(eq(agencySettings.settingKey, reminderOptOutKey(email))).limit(1) : [];
              if (email && person.emailVerified && !optOut && (await emailAllowed(db, person.id, now))) {
                const mail = buildOfficialDeadlineEmail({
                  fullName: person.fullName, ...message, siteUrl: siteUrl(),
                  whatsappNumber: COMPANY_PROFILE.offices.cameroon.whatsappNumber, whatsappDisplay: COMPANY_PROFILE.offices.cameroon.whatsappDisplay,
                  stopUrl: `${siteUrl()}/api/reminders/stop?e=${encodeURIComponent(email)}&t=${signReminderStopToken(email, process.env.JWT_SECRET || "")}`,
                });
                await sendEmail({ to: person.email, subject: mail.subject, html: mail.html });
                await db.insert(emailDeliveryLogs).values({ recipientEmail: email, subject: mail.subject.slice(0, 255), status: "sent" });
                outcome.emailSent = true;
              }
              if (!optOut) {
                try {
                  const [prefs] = await db.select({ optIn: candidateNotificationPrefs.whatsappOptIn }).from(candidateNotificationPrefs).where(eq(candidateNotificationPrefs.candidateId, person.id)).limit(1);
                  if (prefs?.optIn !== 0) outcome.whatsappSent = (await notifyOfficialDeadlineWhatsApp({ phone: person.phone, message: buildOfficialDeadlineWhatsApp({ candidateName: person.fullName, ...message, clientSpaceUrl: `${siteUrl()}/mon-espace` }) })).sent;
                } catch (waError) {
                  console.warn("[OfficialDeadlines] WhatsApp skip", { dossier: key, waError });
                }
              }
              outcome.candidateNotified = true;
            }
            update.noticeStage = candidateStage;
          }
        }
        if (plan.team.due) {
          if (!plan.team.silent) {
            const def = officialDeadlineDef(deadline.kind);
            await db.insert(adminNotifications).values({
              type: "new_document",
              title: stage === "overdue" ? `Délai dépassé : ${def.kind === "other" ? "échéance" : def.label}` : `Délai proche : ${def.kind === "other" ? "échéance" : def.label}`,
              message: `${owner.fullName || "Candidat"}${owner.dossierNumber ? ` (${owner.dossierNumber})` : ""} — ${deadline.label} : ${stage === "overdue" ? "dépassée depuis le" : "date limite le"} ${deadline.dueOn}.`.slice(0, 1000),
              relatedId: `deadline:${key}:${deadline.id}`.slice(0, 100), targetAdminType: null, isRead: false,
            });
            teamAlerts.push(teamAlert);
            outcome.teamAlerted = true;
          }
          update.teamNoticeStage = plan.team.stage;
        }
        if (Object.keys(update).length > 0) updates.set(deadline.id, update);
      } catch (error) {
        console.error("[OfficialDeadlines] deadline failed", { dossier: key, deadlineId: deadline.id, error });
        outcome.error = "échec";
      }
      outcomes.push(outcome);
    }

    if (!options.dryRun && updates.size > 0) {
      // Relecture juste avant l'écriture : une modification faite entre-temps par l'équipe n'est jamais écrasée.
      const [fresh] = await db.select({ value: agencySettings.settingValue }).from(agencySettings).where(eq(agencySettings.id, row.id)).limit(1);
      const current = parseCircuitRecord(fresh?.value ?? row.value);
      const next: CircuitRecord = { ...current, deadlines: current.deadlines.map((deadline) => (updates.has(deadline.id) ? { ...deadline, ...updates.get(deadline.id) } : deadline)) };
      await db.update(agencySettings).set({ settingValue: JSON.stringify(next) }).where(eq(agencySettings.id, row.id));
    }
  }

  let teamEmailSent = false;
  if (!options.dryRun && teamAlerts.length > 0) {
    try {
      const digest = buildTeamDeadlineDigest(teamAlerts, `${siteUrl()}/admin`);
      await sendEmail({ to: OFFICIAL_DEADLINE_TEAM_EMAIL, subject: digest.subject, html: digest.html, brand: false });
      teamEmailSent = true;
    } catch (error) {
      console.warn("[OfficialDeadlines] team digest failed", error instanceof Error ? error.message : error);
    }
  }
  return { outcomes, teamEmailSent, planned: options.dryRun ? outcomes.length : 0 };
}
