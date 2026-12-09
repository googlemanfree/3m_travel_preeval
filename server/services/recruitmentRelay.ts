import { eq } from "drizzle-orm";
import { adminNotifications, candidates, clientNotifications } from "../../drizzle/schema";
import { sendEmail } from "../_core/email";
import { logger } from "../_core/logger";
import { escapeBrandHtml, renderBrandedEmailHtml } from "../../shared/brandHtml";
import type { getDb } from "../db";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

/** Boîte de l'équipe qui reçoit les nouvelles inscriptions B2B : elle reçoit aussi les signaux de mise en relation. */
export const RECRUITMENT_TEAM_EMAIL = "hello@3mtravelagency.com";
const SITE = "https://www.3mtravelagency.com";

/**
 * Relais vers l'administration : la cloche de l'administration (admin_notifications) et un e-mail à l'équipe.
 * Avant, les signaux des employeurs (besoin, demande d'entretien, décision) n'allaient que dans la boîte
 * « Suivi des besoins » : personne n'était prévenu tant qu'il n'ouvrait pas cet écran.
 * Jamais de nom de candidat ni de coordonnée : seulement le fait, l'organisation et une référence.
 * Un échec (table, envoi) ne bloque jamais l'action de l'employeur.
 */
export async function relayToAdmin(db: Db, input: { title: string; message: string; relatedId?: string | null; email?: boolean }): Promise<void> {
  try {
    await db.insert(adminNotifications).values({
      type: "new_contact_message",
      title: input.title.slice(0, 255),
      message: input.message.slice(0, 1000),
      relatedId: input.relatedId?.slice(0, 100) ?? null,
      targetAdminType: "accompagnement",
    });
  } catch (error) {
    logger.error("recruitment_relay.admin_bell_failed", { relatedId: input.relatedId }, error);
  }
  if (input.email === false) return;
  try {
    await sendEmail({
      to: RECRUITMENT_TEAM_EMAIL,
      subject: `Mise en relation — ${input.title}`.slice(0, 200),
      html: renderBrandedEmailHtml({
        title: input.title,
        reference: input.relatedId ?? undefined,
        preheader: input.message.slice(0, 140),
        bodyHtml: `<p>${escapeBrandHtml(input.message)}</p><p>À traiter dans l’administration → Suivi des besoins et entretiens.</p>`,
      }),
    });
  } catch (error) {
    logger.error("recruitment_relay.admin_email_failed", { relatedId: input.relatedId }, error);
  }
}

/**
 * Relais vers le candidat : la même notification que « Mon dossier traité » (client_notifications, visible dans
 * « Mes notifications ») et un e-mail. Avant, ces messages n'apparaissaient que dans la carte « Opportunités » :
 * un candidat qui ne s'y rendait pas ne savait pas qu'un employeur voulait le rencontrer.
 */
export async function relayToCandidate(db: Db, input: { candidateId: number; type: string; title: string; body: string; reference?: string | null }): Promise<boolean> {
  let stored = false;
  try {
    await db.insert(clientNotifications).values({
      candidateId: input.candidateId,
      type: input.type.slice(0, 80),
      title: input.title.slice(0, 255),
      body: input.body,
      actionUrl: "/mon-espace",
      isRead: false,
    });
    stored = true;
  } catch (error) {
    logger.error("recruitment_relay.candidate_notification_failed", { candidateId: input.candidateId }, error);
  }
  try {
    const candidate = (await db.select({ email: candidates.email, fullName: candidates.fullName }).from(candidates).where(eq(candidates.id, input.candidateId)).limit(1))[0];
    if (candidate?.email) {
      const firstName = (candidate.fullName || "").trim().split(/\s+/)[0] || "";
      await sendEmail({
        to: candidate.email,
        subject: `3M TRAVEL AGENCY — ${input.title}`.slice(0, 200),
        html: renderBrandedEmailHtml({
          title: input.title,
          reference: input.reference ?? undefined,
          preheader: input.body.slice(0, 140),
          bodyHtml: `<p>Bonjour${firstName ? ` ${escapeBrandHtml(firstName)}` : ""},</p><p>${escapeBrandHtml(input.body)}</p><p>Vos coordonnées ne sont pas communiquées au recruteur : toute réponse passe par 3M.</p>`,
          cta: { label: "Répondre dans mon espace", url: `${SITE}/mon-espace` },
          noteHtml: "Cette démarche ne vaut pas promesse d'embauche : la décision appartient au recruteur.",
        }),
      });
    }
  } catch (error) {
    logger.error("recruitment_relay.candidate_email_failed", { candidateId: input.candidateId }, error);
  }
  return stored;
}
