/**
 * Réponse de l'équipe à un client : elle arrive dans son espace (messagerie + cloche) ET par e-mail, avec le texte complet.
 * L'espace d'abord : si l'e-mail échoue, le message n'est pas perdu et l'équipe en est avertie.
 */
import { eq } from "drizzle-orm";
import { candidateMessages, candidates, clientNotifications } from "../../drizzle/schema";
import { escapeBrandHtml, renderBrandedEmailHtml } from "../../shared/brandHtml";
import { sendEmail } from "../_core/email";
import { logger } from "../_core/logger";
import type { getDb } from "../db";
import { attachmentEmailHtml, attachmentNotification, loadAttachmentForEmail, siteBaseUrl } from "./candidateMessageAttachment";
import { inheritDossierForAdvisorReply } from "./candidateMessageDossiers";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

export type AdvisorReplyInput = { candidateId: number; content: string; attachment?: { url: string; name: string; mimeType?: string | null; sizeBytes?: number | null } | null };

const insertedId = (result: unknown): number => Number((result as Array<{ insertId?: number }>)?.[0]?.insertId || 0);

export function buildAdvisorReplyEmail(input: { fullName: string; content: string; attachmentHtml?: string }): { subject: string; html: string } {
  const paragraphs = input.content.trim().split(/\n{2,}/).map((block) => `<p>${escapeBrandHtml(block).replace(/\n/g, "<br>")}</p>`).join("");
  const firstName = input.fullName.trim().split(/\s+/)[0] ?? "";
  return {
    subject: "Votre conseiller 3M TRAVEL AGENCY vous a répondu",
    html: renderBrandedEmailHtml({
      title: "Réponse de votre conseiller",
      preheader: input.content.replace(/\s+/g, " ").trim().slice(0, 140),
      bodyHtml: `<p>Bonjour${firstName ? ` ${escapeBrandHtml(firstName)}` : ""},</p>${paragraphs}${input.attachmentHtml ?? ""}`,
      cta: { label: "Répondre dans mon espace", url: `${siteBaseUrl()}/mon-espace?section=messages` },
      noteHtml: "Ce message est aussi dans la messagerie de votre espace client, avec tout l'historique de vos échanges.",
    }),
  };
}

export async function sendAdvisorReply(db: Db, input: AdvisorReplyInput): Promise<{ messageId: number; emailSent: boolean } | null> {
  const [candidate] = await db.select({ email: candidates.email, fullName: candidates.fullName, deletedAt: candidates.deletedAt }).from(candidates).where(eq(candidates.id, input.candidateId)).limit(1);
  if (!candidate || candidate.deletedAt) return null;
  const content = input.content.trim() || "Pièce jointe envoyée.";
  const attachment = input.attachment ?? null;
  const notice = attachment ? attachmentNotification(attachment.name, content) : { type: "admin_message", title: "Nouveau message de 3M TRAVEL AGENCY", body: content, actionUrl: "/mon-espace?section=messages" };
  const notificationId = insertedId(await db.insert(clientNotifications).values({ candidateId: input.candidateId, ...notice, isRead: false }));
  const messageId = insertedId(await db.insert(candidateMessages).values({
    candidateId: input.candidateId, notificationId: notificationId || null, senderRole: "advisor", content,
    attachmentUrl: attachment?.url ?? null, attachmentName: attachment?.name ?? null, attachmentMimeType: attachment?.mimeType ?? null, attachmentSizeBytes: attachment?.sizeBytes ?? null, isRead: false,
  }));
  await inheritDossierForAdvisorReply(db, { candidateId: input.candidateId, messageId });

  let emailSent = false;
  try {
    const file = await loadAttachmentForEmail(attachment?.url, attachment?.name, attachment?.mimeType);
    const mail = buildAdvisorReplyEmail({ fullName: candidate.fullName, content, attachmentHtml: attachmentEmailHtml(attachment?.url, attachment?.name) });
    await sendEmail({ to: candidate.email, ...mail, ...(file ? { attachments: [file] } : {}) });
    emailSent = true;
  } catch (error) {
    logger.error("advisor_reply.email_failed", { candidateId: input.candidateId, messageId }, error);
  }
  if (emailSent && notificationId) await db.update(clientNotifications).set({ emailSentAt: new Date() }).where(eq(clientNotifications.id, notificationId));
  return { messageId, emailSent };
}
