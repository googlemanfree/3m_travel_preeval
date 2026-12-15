import { COMPANY_PROFILE } from "../../client/src/lib/companyContacts";
import { z } from "zod";
import { randomBytes } from "node:crypto";
import { publicProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { contactMessages } from "../../drizzle/schema";
import { eq, and } from "drizzle-orm";
import { sendEmail } from "../_core/email";
import { requireValidAdminSession } from "./adminAuth";
import { EVALUATION_SUBMISSION_LIMITS, createSubmissionGuard } from "../_core/publicRateLimit";

/** Le formulaire de contact alimente aussi les demandes CNI & passeport, devis de vol, etc. : même garde que les évaluations. */
export const contactSubmissionGuard = createSubmissionGuard(EVALUATION_SUBMISSION_LIMITS);

function esc(v: string): string { return v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }

const sendContactEmailInput = z.object({
  name: z.string().min(2, "Le nom est requis").max(200).trim(),
  email: z.string().email("Email invalide").max(320).trim(),
  phone: z.string().max(30).optional(),
  subject: z.string().min(3, "Le sujet est requis").max(300).trim(),
  message: z.string().min(10, "Le message doit contenir au moins 10 caractères").max(5000),
  /** Piège à robots : champ caché que seuls les programmes automatiques remplissent. Un visiteur ne le voit pas. */
  website: z.string().max(500).optional(),
});

/** Réponse renvoyée aux robots : identique à un succès, pour ne leur laisser aucun signal. */
export const CONTACT_SUCCESS_MESSAGE = "Votre demande a ete envoyee avec succes. Notre objectif est de vous repondre sous 24 heures ouvrees.";

const sendMessageInput = z.object({
  visitorName: z.string().min(2, "Le nom est requis").max(200).trim(),
  visitorEmail: z.string().email("Email invalide").max(320).trim(),
  visitorPhone: z.string().max(30).optional(),
  sessionId: z.string().min(1, "Session ID requis").max(128),
  content: z.string().min(1, "Le message ne peut pas être vide").max(5000),
  subject: z.string().max(300).optional(),
});

const getMessagesInput = z.object({
  sessionId: z.string().min(1, "Session ID requis"),
});

export const contactRouter = router({
  /**
   * Envoyer un message de chat depuis la page Contact
   */
  sendMessage: publicProcedure
    .input(sendMessageInput)
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) {
        throw new Error("Base de données non disponible");
      }

      try {
        // Insérer le message du visiteur
        await db.insert(contactMessages).values({
          visitorName: input.visitorName,
          visitorEmail: input.visitorEmail,
          visitorPhone: input.visitorPhone,
          sessionId: input.sessionId,
          senderRole: "visitor",
          content: input.content,
          subject: input.subject,
          status: "active",
        });

        return {
          success: true,
          message: "Message envoyé avec succès",
        };
      } catch (error) {
        console.error("[Contact] Send message error:", error);
        throw new Error("Erreur lors de l'envoi du message");
      }
    }),

  /**
   * Récupérer les messages d'une session de chat
   */
  getMessages: publicProcedure
    .input(getMessagesInput)
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) {
        throw new Error("Base de données non disponible");
      }

      try {
        const messages = await db
          .select()
          .from(contactMessages)
          .where(eq(contactMessages.sessionId, input.sessionId))
          .orderBy(contactMessages.createdAt)
          .limit(200);

        return messages;
      } catch (error) {
        console.error("[Contact] Get messages error:", error);
        throw new Error("Erreur lors de la récupération des messages");
      }
    }),

  /**
   * Clôturer une session de chat
   */
  closeSession: publicProcedure
    .input(z.object({ sessionId: z.string().max(128) }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) {
        throw new Error("Base de données non disponible");
      }

      try {
        await db
          .update(contactMessages)
          .set({ status: "closed" })
          .where(eq(contactMessages.sessionId, input.sessionId));

        return { success: true, message: "Session fermée" };
      } catch (error) {
        console.error("[Contact] Close session error:", error);
        throw new Error("Erreur lors de la fermeture de la session");
      }
    }),

  sendContactEmail: publicProcedure
    .input(sendContactEmailInput)
    .mutation(async ({ input, ctx }) => {
      // Champ piège rempli : c'est un robot. Rien n'est enregistré ni envoyé, et le robot reçoit la réponse d'un succès.
      if (input.website?.trim()) return { success: true, message: CONTACT_SUCCESS_MESSAGE };
      contactSubmissionGuard.assertAllowed(ctx?.req, input.email);
      const db = await getDb();

      // Enregistrer le message en base pour garder une trace consultable
      // (avant l'envoi d'email, pour ne jamais perdre la demande même si
      // l'envoi d'email échoue ensuite).
      if (db) {
        try {
          await db.insert(contactMessages).values({
            visitorName: input.name,
            visitorEmail: input.email,
            visitorPhone: input.phone,
            sessionId: `contact-form-${Date.now()}-${randomBytes(3).toString("hex")}`,
            senderRole: "visitor",
            content: input.message,
            subject: input.subject,
            status: "active",
          });
        } catch (error) {
          console.error("[Contact] Failed to store contact message:", error);
          // Non bloquant : on continue quand même à essayer d'envoyer l'email.
        }
      }

      try {
        await sendEmail({
          to: "hello@3mtravelagency.com",
          subject: `[Contact] ${input.subject}`,
          html: `<h2>Nouvelle demande de contact</h2><p><strong>Nom:</strong> ${esc(input.name)}</p><p><strong>Email:</strong> ${esc(input.email)}</p>${input.phone ? `<p><strong>Telephone:</strong> ${esc(input.phone)}</p>` : ""}<p><strong>Sujet:</strong> ${esc(input.subject)}</p><hr /><p><strong>Message:</strong></p><p>${esc(input.message).replace(/\n/g, "<br />")}</p>`,
          replyTo: input.email,
        });

        await sendEmail({
          to: input.email,
          subject: "Confirmation de votre demande - 3M TRAVEL AGENCY",
          html: `<h2>Merci pour votre demande</h2><p>Bonjour ${esc(input.name)},</p><p>Nous avons bien recu votre demande. Notre equipe vous repondra sous 24 heures ouvrees (jours ouvres a Yaounde : ${esc(COMPANY_PROFILE.responseSla.workingDaysLabel)}, hors jours feries).</p><p>Cordialement,<br />L'equipe 3M TRAVEL AGENCY</p>`,
        });

        return { success: true, message: CONTACT_SUCCESS_MESSAGE };
      } catch (error) {
        console.error("[Contact] Send email error:", error);
        throw new Error("Erreur lors de l'envoi de votre demande. Veuillez reessayer.");
      }
    }),

  /**
   * Lister les messages reçus via le formulaire de contact (réservé aux admins).
   */
  listContactMessages: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1).max(512) }))
    .query(async ({ input }) => {
      await requireValidAdminSession(input.sessionToken);

      const db = await getDb();
      if (!db) throw new Error("Base de données non disponible");

      const messages = await db
        .select()
        .from(contactMessages)
        .orderBy(contactMessages.createdAt)
        .limit(1000);

      return messages;
    }),
});
