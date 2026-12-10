import { eq } from "drizzle-orm";
import { candidates, clientNotifications } from "../../drizzle/schema";
import { sendEmail } from "../_core/email";
import { logger } from "../_core/logger";
import { escapeBrandHtml, renderBrandedEmailHtml } from "../../shared/brandHtml";
import { RECRUITMENT_TEAM_EMAIL } from "./recruitmentRelay";
import type { getDb } from "../db";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;
const SITE = "https://www.3mtravelagency.com";

/** Boîte de l'équipe qui traite les admissions (la même que pour les inscriptions B2B et les mises en relation). */
export const STUDY_TEAM_EMAIL = RECRUITMENT_TEAM_EMAIL;

/**
 * Corridor d'admission : prévient le candidat d'un changement sur sa candidature études, dans « Mes notifications » ET par
 * e-mail. Avant, seule la notification interne existait : un candidat qui ne se connectait pas ignorait qu'une pièce lui
 * était demandée ou qu'une admission était arrivée. Aucun échec (table, envoi) ne bloque l'action de l'équipe.
 */
export async function relayStudyToCandidate(db: Db, input: { candidateId: number; title: string; body: string; reference?: string | null }): Promise<{ stored: boolean; emailed: boolean }> {
  let stored = false;
  let emailed = false;
  try {
    await db.insert(clientNotifications).values({
      candidateId: input.candidateId,
      type: "study_application",
      title: input.title.slice(0, 255),
      body: input.body,
      actionUrl: "/mon-espace",
      isRead: false,
    });
    stored = true;
  } catch (error) {
    logger.error("study_relay.candidate_notification_failed", { candidateId: input.candidateId }, error);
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
          bodyHtml: `<p>Bonjour${firstName ? ` ${escapeBrandHtml(firstName)}` : ""},</p><p>${escapeBrandHtml(input.body)}</p><p>Le détail de chaque candidature et les pièces exigées sont dans votre espace, rubrique « Mes candidatures études ».</p>`,
          cta: { label: "Voir mes candidatures", url: `${SITE}/mon-espace` },
          noteHtml: "La décision d'admission appartient à l'établissement, puis le visa aux autorités : aucune admission ni aucun visa n'est garanti.",
        }),
      });
      emailed = true;
    }
  } catch (error) {
    logger.error("study_relay.candidate_email_failed", { candidateId: input.candidateId }, error);
  }
  return { stored, emailed };
}

/**
 * Prévient l'équipe par e-mail d'une nouvelle demande d'admission (avec ou sans compte). La cloche de l'administration est
 * alimentée par l'appelant ; l'e-mail évite qu'une demande attende que quelqu'un ouvre l'onglet études.
 */
export async function emailStudyTeam(input: { title: string; lines: string[]; reference?: string | null }): Promise<void> {
  try {
    await sendEmail({
      to: STUDY_TEAM_EMAIL,
      subject: `Admission — ${input.title}`.slice(0, 200),
      html: renderBrandedEmailHtml({
        title: input.title,
        reference: input.reference ?? undefined,
        preheader: input.lines.join(" · ").slice(0, 140),
        bodyHtml: `${input.lines.map((line) => `<p>${escapeBrandHtml(line)}</p>`).join("")}<p>À traiter dans l'administration → Écoles, rentrées et candidatures études.</p>`,
      }),
    });
  } catch (error) {
    logger.error("study_relay.team_email_failed", { reference: input.reference }, error);
  }
}
