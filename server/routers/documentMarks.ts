/** Administration : signaler un document « traité » ou « traité et envoyé au candidat ». */
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { DOCUMENT_MARK_KEY, DOCUMENT_MARK_MESSAGE_MAX, DOCUMENT_MARK_STATUSES } from "../../shared/documentMarks";
import { publicProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { recordAdminAudit } from "../services/adminAudit";
import { notifyDocumentReady, readMarksByKeys, resolveMarkedFile, writeMark } from "../services/documentMarks";
import { requireAdminTreatmentSession } from "./adminCandidateManagement";

const session = z.string().max(512).default("");

async function requireDb() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Base de données indisponible." });
  return db;
}

export const documentMarksRouter = router({
  list: publicProcedure.input(z.object({ sessionToken: session, keys: z.array(z.string().max(100)).max(600) })).query(async ({ ctx, input }) => {
    await requireAdminTreatmentSession(ctx.req.headers.cookie, input.sessionToken);
    return readMarksByKeys(await requireDb(), input.keys);
  }),

  set: publicProcedure.input(z.object({
    sessionToken: session, key: z.string().regex(DOCUMENT_MARK_KEY), status: z.enum(DOCUMENT_MARK_STATUSES).nullable(),
    /** Prévenir le candidat ; false quand le document lui a déjà été remis autrement (WhatsApp, en main propre). */
    notify: z.boolean().default(false), message: z.string().trim().max(DOCUMENT_MARK_MESSAGE_MAX).default(""),
  })).mutation(async ({ ctx, input }) => {
    const admin = await requireAdminTreatmentSession(ctx.req.headers.cookie, input.sessionToken);
    const db = await requireDb();
    const file = await resolveMarkedFile(db, input.key);
    if (!file) throw new TRPCError({ code: "NOT_FOUND", message: "Document introuvable : il a peut-être été supprimé." });
    let delivery: Awaited<ReturnType<typeof notifyDocumentReady>> | null = null;
    if (input.status === "sent" && input.notify) {
      delivery = await notifyDocumentReady(db, file, input.message);
      // « Envoyé » n'est jamais affiché si le candidat n'a rien reçu.
      if (!delivery.inSpace && !delivery.emailSent) throw new TRPCError({ code: "BAD_GATEWAY", message: "Le candidat n'a pas pu être prévenu : pas de compte client, et l'e-mail avec le document n'est pas parti." });
    }
    await writeMark(db, file, input.status, admin.email);
    await recordAdminAudit({ adminAccountId: admin.id ?? null, adminEmail: admin.email, action: "document_marked", category: "mutation", resourceType: "document", resourceId: input.key, details: { status: input.status, notified: Boolean(delivery), emailSent: delivery?.emailSent ?? false } } as Parameters<typeof recordAdminAudit>[0]);
    return { status: input.status, delivery };
  }),
});
