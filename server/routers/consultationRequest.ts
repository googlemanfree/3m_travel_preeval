/**
 * Routeur tRPC — Demandes de consultation avec CV
 *
 * Flux : candidat soumet (infos + CV déjà uploadé) → analyse IA automatique
 * en arrière-plan → un admin relit/valide (et peut ajuster le texte) →
 * envoi de l'email final au candidat → visible dans son espace.
 * Le rapport IA n'est JAMAIS envoyé directement sans validation humaine.
 */

import { z } from "zod";
import { publicProcedure, router } from "../_core/trpc";
import { TRPCError } from "@trpc/server";
import { getDb } from "../db";
import { consultationRequests } from "../../drizzle/schema";
import { eq, desc, count } from "drizzle-orm";
import { sendEmail } from "../_core/email";
import { logger } from "../_core/logger";
import { extractTextFromPDF, generateAIEvaluationReport } from "../aiEvaluationService";
import { requireValidAdminSession } from "./adminAuth";
import { storageKeyFromStoredUrl } from "../../shared/storedFileUrl";
import { storageGetSignedUrl } from "../storage";
import { candidateProcedure } from "./candidate";

function esc(v: string): string { return v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }

export const consultationRequestRouter = router({
  /** Créneaux de rendez-vous libres (liste vide si la prise de rendez-vous n'est pas activée). Public, lecture seule. */
  slots: publicProcedure.query(async () => {
    const db = await getDb();
    if (!db) return { enabled: false, slotMinutes: 30, utcOffsetMinutes: 60, slots: [] as Array<{ startsAt: string; date: string; time: string }> };
    const { listAvailableSlots } = await import("../services/consultationSlots");
    const { config, slots } = await listAvailableSlots(db);
    return { enabled: config.enabled, slotMinutes: config.slotMinutes, utcOffsetMinutes: config.utcOffsetMinutes, slots };
  }),

  /** Configuration des créneaux (administrateur). */
  getSlotsConfig: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1).max(512) }))
    .query(async ({ input }) => {
      await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Base de données indisponible." });
      const { readSlotsConfig } = await import("../services/consultationSlots");
      return readSlotsConfig(db);
    }),

  /** Rendez-vous des prochaines 72 heures, avec le numéro pour un rappel WhatsApp. Administrateur. */
  upcomingAppointments: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1).max(512) }))
    .query(async ({ input }) => {
      await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Base de données indisponible." });
      const { listUpcomingAppointments } = await import("../services/consultationSlots");
      return { items: await listUpcomingAppointments(db) };
    }),

  /** Un agent a envoyé le rappel WhatsApp : on garde la trace. */
  markWhatsappReminded: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1).max(512), requestId: z.number().int().positive() }))
    .mutation(async ({ input }) => {
      await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Base de données indisponible." });
      const { markWhatsappReminder } = await import("../services/consultationSlots");
      return { success: await markWhatsappReminder(db, input.requestId) };
    }),

  saveSlotsConfig: publicProcedure
    .input(z.object({
      sessionToken: z.string().min(1).max(512),
      enabled: z.boolean(),
      utcOffsetMinutes: z.number().int(),
      slotMinutes: z.number().int(),
      horizonDays: z.number().int(),
      maxPerSlot: z.number().int(),
      minNoticeHours: z.number().int(),
      weekly: z.record(z.string(), z.array(z.string().max(5)).max(24)),
    }))
    .mutation(async ({ input }) => {
      await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Base de données indisponible." });
      const { sessionToken: _token, ...config } = input;
      const { validateSlotsConfig } = await import("../../shared/consultationSlots");
      const problem = validateSlotsConfig(config);
      if (problem) throw new TRPCError({ code: "BAD_REQUEST", message: problem });
      const { saveSlotsConfig } = await import("../services/consultationSlots");
      return saveSlotsConfig(db, config);
    }),

  /**
   * Soumission du formulaire (le CV est déjà uploadé côté client via
   * /api/candidate/upload-public, on ne reçoit ici que son URL).
   */
  submit: publicProcedure
    .input(z.object({
      fullName: z.string().min(3).max(200).trim(),
      email: z.string().email().max(320).trim(),
      phone: z.string().max(30).optional(),
      targetCountry: z.string().max(100).optional(),
      message: z.string().max(2000).optional(),
      // Le formulaire envoie l'adresse renvoyée par /api/candidate/upload-public, soit « /manus-storage/<clé> » (relative au site) : l'ancien
      // contrôle `.url()` refusait toute demande avec CV. Seuls les fichiers de notre propre stockage sont acceptés (jamais une adresse libre).
      cvFileUrl: z.string().max(1000).refine((value) => storageKeyFromStoredUrl(value) !== null, "Fichier de CV invalide : renvoyez-le depuis le formulaire.").optional(),
      cvFileName: z.string().max(255).optional(),
      /** Accord DISTINCT (décoché par défaut) pour que le CV soit lu par l'outil d'analyse IA ; sans lui, seul un conseiller lit le CV. */
      cvAnalysisConsent: z.boolean().default(false),
      /** Créneau de rendez-vous choisi (parmi ceux proposés par `slots`) ; absent : le conseiller rappelle sous 24-48 h. */
      slotStartsAt: z.string().datetime().optional(),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });

      // Créneau choisi : il doit figurer parmi les créneaux réellement libres (jamais un créneau inventé par le navigateur).
      let slotInfo: { startsAt: string; label: string; durationMinutes: number; utcOffsetMinutes: number; maxPerSlot: number } | null = null;
      if (input.slotStartsAt) {
        const { listAvailableSlots } = await import("../services/consultationSlots");
        const { formatSlotLabel, isOfferedSlot } = await import("../../shared/consultationSlots");
        const { config, slots } = await listAvailableSlots(db);
        if (!isOfferedSlot(slots, input.slotStartsAt)) throw new TRPCError({ code: "CONFLICT", message: "Ce créneau n'est plus disponible : choisissez-en un autre." });
        const startsAt = new Date(input.slotStartsAt).toISOString();
        slotInfo = { startsAt, label: formatSlotLabel(startsAt, config.utcOffsetMinutes), durationMinutes: config.slotMinutes, utcOffsetMinutes: config.utcOffsetMinutes, maxPerSlot: config.maxPerSlot };
      }

      const inserted = await db.insert(consultationRequests).values({
        fullName: input.fullName,
        email: input.email,
        phone: input.phone,
        targetCountry: input.targetCountry,
        message: [input.message, slotInfo ? `[Rendez-vous réservé : ${slotInfo.label}, heure du Cameroun]` : null].filter(Boolean).join("\n") || undefined,
        cvFileUrl: input.cvFileUrl,
        cvFileName: input.cvFileName,
        status: input.cvFileUrl && input.cvAnalysisConsent ? "pending_ai" : "pending_review",
      }).$returningId();

      const requestId = inserted[0]?.id;

      // Réservation atomique du créneau (la base refuse le même emplacement deux fois) ; si un autre visiteur vient de le prendre, la demande est annulée.
      if (slotInfo && requestId) {
        const { claimSlot } = await import("../services/consultationSlots");
        const place = await claimSlot(db, slotInfo.startsAt, slotInfo.maxPerSlot, requestId);
        if (place === null) {
          await db.delete(consultationRequests).where(eq(consultationRequests.id, requestId));
          throw new TRPCError({ code: "CONFLICT", message: "Ce créneau vient d'être pris par quelqu'un d'autre : choisissez-en un autre." });
        }
      }

      // Notifier l'équipe qu'une nouvelle demande est arrivée
      try {
        await sendEmail({
          to: "hello@3mtravelagency.com",
          subject: `📋 Nouvelle demande de consultation — ${input.fullName}${slotInfo ? ` — RDV ${slotInfo.label}` : ""}`,
          html: `<p><strong>${esc(input.fullName)}</strong> (${esc(input.email)}, ${esc(input.phone || "N/A")}) — Destination : ${esc(input.targetCountry || "non précisée")}.</p>${slotInfo ? `<p><strong>Rendez-vous réservé : ${esc(slotInfo.label)}</strong> (heure du Cameroun).</p>` : ""}
                 <p>${input.cvFileUrl ? (input.cvAnalysisConsent ? "CV joint — analyse du dossier en cours, à valider dans le tableau de bord admin." : "CV joint — à lire par un conseiller (le visiteur n'a pas autorisé l'analyse automatique).") : "Pas de CV joint — à examiner manuellement."}</p>`,
        });
      } catch (err) {
        logger.error("consultation_request.team_notification_failed", { requestId }, err);
      }

      let emailSent = false;
      try {
        await sendEmail({
          to: input.email,
          subject: slotInfo ? "Votre rendez-vous de consultation — 3M TRAVEL AGENCY" : "Confirmation de votre demande — 3M TRAVEL AGENCY",
          ...(slotInfo && requestId ? { attachments: [{ filename: "rendez-vous-3m-travel-agency.ics", content: (await import("../services/consultationSlots")).consultationIcs({ requestId, startsAt: slotInfo.startsAt, durationMinutes: slotInfo.durationMinutes, fullName: input.fullName, utcOffsetMinutes: slotInfo.utcOffsetMinutes }), contentType: "text/calendar; charset=utf-8" }] } : {}),
          html: `<p>Bonjour <strong>${esc(input.fullName)}</strong>,</p>${slotInfo ? `<p>Votre rendez-vous est réservé : <strong>${esc(slotInfo.label)}</strong> (heure du Cameroun, ${slotInfo.durationMinutes} minutes). Un conseiller vous contactera à ce moment. Le fichier joint l’ajoute à votre agenda, et nous vous enverrons un rappel la veille.</p>` : ""}<p>Nous avons bien reçu votre demande de consultation${input.targetCountry ? ` pour ${esc(input.targetCountry)}` : ""}.</p><p>Notre équipe va l’examiner et vous recontactera à l’adresse <strong>${esc(input.email)}</strong>. Vous pouvez conserver cet e-mail comme confirmation de réception.</p><p>Cordialement,<br>L’équipe 3M TRAVEL AGENCY</p>`,
        });
        emailSent = true;
      } catch (err) {
        logger.error("consultation_request.candidate_confirmation_failed", { requestId }, err);
      }

      // Analyse automatique par IA en arrière-plan, si un CV a été fourni
      // Analyse IA du CV seulement avec l'accord explicite du visiteur (jamais déduit de l'envoi du CV).
      if (requestId && input.cvFileUrl && input.cvAnalysisConsent) {
        (async () => {
          try {
            // Lien signé direct vers NOTRE stockage (clé validée par le schéma) : aucune adresse fournie par le visiteur n'est téléchargée.
            const signedUrl = await storageGetSignedUrl(storageKeyFromStoredUrl(input.cvFileUrl!)!);
            const pdfResponse = await fetch(signedUrl);
            if (!pdfResponse.ok) throw new Error(`CV illisible (${pdfResponse.status})`);
            const pdfBuffer = Buffer.from(await pdfResponse.arrayBuffer());
            const cvText = await extractTextFromPDF(pdfBuffer);
            const openaiKey = process.env.OPENAI_API_KEY;
            const report = await generateAIEvaluationReport(
              cvText,
              input.fullName,
              input.targetCountry || "non précisée",
              openaiKey
            );
            await db.update(consultationRequests)
              .set({ aiReportContent: report, aiProcessedAt: new Date(), status: "pending_review" })
              .where(eq(consultationRequests.id, requestId));
            logger.info("consultation_request.ai_analysis.completed", { requestId });
          } catch (err) {
            logger.error("consultation_request.ai_analysis.failed", { requestId }, err);
            try {
              await db.update(consultationRequests)
                .set({ aiProcessingError: err instanceof Error ? err.message : String(err), status: "pending_review" })
                .where(eq(consultationRequests.id, requestId));
            } catch {}
          }
        })();
      }

      return { success: true, requestId, emailSent };
    }),

  /**
   * Historique du candidat connecté (pour "Mon Espace") — ne montre que les
   * demandes déjà validées et envoyées par un admin, jamais le rapport IA
   * brut non relu.
   */
  getMyConsultations: candidateProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
    const rows = await db.select().from(consultationRequests)
      .where(eq(consultationRequests.email, ctx.candidate.email))
      .orderBy(desc(consultationRequests.createdAt))
      .limit(50);

    // On ne renvoie le contenu du rapport que pour les demandes déjà validées et envoyées.
    return rows.map((r) => ({
      id: r.id,
      targetCountry: r.targetCountry,
      status: r.status,
      createdAt: r.createdAt,
      sentToClientAt: r.sentToClientAt,
      finalReportContent: r.status === "validated_sent" ? r.finalReportContent : null,
    }));
  }),

  /**
   * Liste des demandes pour le tableau de bord admin (avec filtre par statut).
   */
  listForAdmin: publicProcedure
    .input(z.object({
      sessionToken: z.string().min(1).max(512),
      status: z.enum(["pending_ai", "pending_review", "validated_sent", "rejected"]).optional(),
      limit: z.number().min(1).max(100).default(50),
      offset: z.number().min(0).default(0),
    }))
    .query(async ({ input }) => {
      await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

      const where = input.status ? eq(consultationRequests.status, input.status) : undefined;

      const [{ total }] = await db
        .select({ total: count() })
        .from(consultationRequests)
        .where(where);

      const page = await db
        .select()
        .from(consultationRequests)
        .where(where)
        .orderBy(desc(consultationRequests.createdAt))
        .limit(input.limit)
        .offset(input.offset);

      return { items: page, total };
    }),

  /**
   * Un admin valide (avec un texte final, potentiellement ajusté par rapport
   * au rapport IA brut) et l'email part immédiatement au candidat.
   */
  validateAndSend: publicProcedure
    .input(z.object({
      sessionToken: z.string().min(1).max(512),
      requestId: z.number().int().positive(),
      finalReportContent: z.string().min(10).max(50000),
      adminNotes: z.string().max(2000).optional(),
    }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

      const rows = await db.select().from(consultationRequests).where(eq(consultationRequests.id, input.requestId)).limit(1);
      if (!rows.length) throw new TRPCError({ code: "NOT_FOUND", message: "Demande introuvable." });
      const request = rows[0];

      const emailHtml = `<div style="font-family: Arial, sans-serif; max-width: 640px; margin: 0 auto; color:#0a2540;">
        <div style="background: linear-gradient(135deg, #1e3a8a, #2563eb); padding: 24px; border-radius: 10px 10px 0 0; text-align:center;">
          <h1 style="color:#fff;margin:0;font-size:22px;">📋 Votre consultation ${esc(request.targetCountry || "")}</h1>
          <p style="color:#dbeafe;margin:6px 0 0;">3M Group SARL</p>
        </div>
        <div style="padding:24px;border:1px solid #eee;border-top:none;">
          <p>Bonjour ${esc(request.fullName)},</p>
          <p>Voici le retour de notre équipe suite à votre demande de consultation :</p>
          <div style="background:#f4f6f8;border-left:4px solid #2563eb;padding:16px;border-radius:6px;white-space:pre-line;">${esc(input.finalReportContent).replace(/\n/g, "<br>")}</div>
          <p style="text-align:center;margin:28px 0;">
            <a href="https://wa.me/237698104832?text=${encodeURIComponent(`Bonjour, je viens de recevoir mon retour de consultation pour ${request.targetCountry || ""} et je souhaite en discuter.`)}"
               style="background:#28a745;color:#fff;padding:12px 24px;border-radius:6px;text-decoration:none;font-weight:bold;">
              💬 Discuter sur WhatsApp
            </a>
          </p>
          <hr style="border:none;border-top:1px solid #eee;margin:24px 0;"/>
          <p style="font-size:12px;color:#666;text-align:center;">3M Group SARL — +237 698 104 832 | hello@3mtravelagency.com</p>
        </div>
      </div>`;

      try {
        await sendEmail({ to: request.email, subject: `📋 Votre consultation ${request.targetCountry || ""} — 3M TRAVEL AGENCY`, html: emailHtml });
      } catch (err) {
        logger.error("consultation_request.send_to_client_failed", { requestId: input.requestId }, err);
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Échec de l'envoi de l'email au candidat." });
      }

      await db.update(consultationRequests).set({
        finalReportContent: input.finalReportContent,
        adminNotes: input.adminNotes,
        status: "validated_sent",
        validatedByAdminEmail: admin.email,
        validatedAt: new Date(),
        sentToClientAt: new Date(),
      }).where(eq(consultationRequests.id, input.requestId));

      logger.info("consultation_request.validated_and_sent", { requestId: input.requestId, adminEmail: admin.email });

      return { success: true };
    }),

  /** Rejeter une demande (pas d'envoi au candidat). */
  reject: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1).max(512), requestId: z.number().int().positive(), adminNotes: z.string().optional() }))
    .mutation(async ({ input }) => {
      await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      await db.update(consultationRequests).set({ status: "rejected", adminNotes: input.adminNotes }).where(eq(consultationRequests.id, input.requestId));
      return { success: true };
    }),
});
