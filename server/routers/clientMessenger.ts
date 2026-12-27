/**
 * Messagerie clients de l'administration : toutes les conversations au même endroit, par compte client (avec ou sans dossier).
 * Les messages du client passent « lus » quand l'équipe ouvre la conversation ; les nôtres ne le sont que lorsque le client les ouvre.
 */
import { TRPCError } from "@trpc/server";
import { and, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { candidateMessages, candidates, clientNotifications } from "../../drizzle/schema";
import { MESSENGER_ALERT_WINDOW_DAYS, MESSENGER_FILTERS, MESSENGER_REPLY_MAX, isClosingMessage, messageExcerpt } from "../../shared/clientMessenger";
import { accountReference } from "../../shared/caseReference";
import { JUNK_MESSAGE_ERROR, isJunkMessage } from "../../shared/messageQuality";
import { storedUploadUrlSchema } from "../../shared/storedFileUrl";
import { publicProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { sendAdvisorReply } from "../services/advisorReply";
import { resolveAccountDossierRefs } from "../services/adminNotificationLinks";
import { loadCandidateMessageDossiers } from "../services/candidateMessageDossiers";
import { loadHiddenMessageIds } from "../services/hiddenMessages";
import { rowsOf } from "../services/partnerConventionStore";
import { recordAdminAudit } from "../services/adminAudit";
import { requireAdminSessionFromCookie } from "./adminAuth";

async function open(ctx: { req: { headers: { cookie?: string } } }) {
  const admin = await requireAdminSessionFromCookie(ctx.req.headers.cookie);
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Base de données indisponible." });
  return { admin, db };
}

const alertSince = () => new Date(Date.now() - MESSENGER_ALERT_WINDOW_DAYS * 24 * 60 * 60 * 1000);
const accountInput = z.object({ accountId: z.number().int().positive() });

export const clientMessengerRouter = router({
  /** Pastille et étiquettes flottantes : conversations avec des messages non lus, la plus récente d'abord. */
  flags: publicProcedure.query(async ({ ctx }) => {
    const { db } = await open(ctx);
    const rows = rowsOf(await db.execute(sql`SELECT ${candidateMessages.candidateId} AS accountId, COUNT(*) AS unread, MAX(${candidateMessages.id}) AS lastId
      FROM ${candidateMessages} INNER JOIN ${candidates} ON ${candidates.id} = ${candidateMessages.candidateId}
      WHERE ${candidateMessages.senderRole} = 'candidate' AND ${candidateMessages.isRead} = 0 AND ${candidateMessages.createdAt} >= ${alertSince()} AND ${candidates.deletedAt} IS NULL
      GROUP BY ${candidateMessages.candidateId} ORDER BY lastId DESC`));
    const top = rows.slice(0, 5);
    const details = top.length ? await db.select({ id: candidateMessages.id, content: candidateMessages.content, attachmentName: candidateMessages.attachmentName, createdAt: candidateMessages.createdAt, fullName: candidates.fullName })
      .from(candidateMessages).innerJoin(candidates, eq(candidates.id, candidateMessages.candidateId)).where(inArray(candidateMessages.id, top.map((row) => Number(row.lastId)))) : [];
    return {
      conversations: rows.length,
      messages: rows.reduce((total, row) => total + Number(row.unread), 0),
      flags: top.flatMap((row) => {
        const last = details.find((detail) => detail.id === Number(row.lastId));
        return last ? [{ accountId: Number(row.accountId), messageId: last.id, unread: Number(row.unread), fullName: last.fullName, excerpt: messageExcerpt(last.content, last.attachmentName), at: last.createdAt }] : [];
      }),
    };
  }),

  conversations: publicProcedure.input(z.object({ filter: z.enum(MESSENGER_FILTERS).default("all"), search: z.string().trim().max(120).default("") })).query(async ({ ctx, input }) => {
    const { db } = await open(ctx);
    const like = `%${input.search.toLowerCase().replace(/[\\%_]/g, (character) => `\\${character}`)}%`;
    const match = input.search ? sql`AND (LOWER(${candidates.fullName}) LIKE ${like} OR LOWER(${candidates.email}) LIKE ${like})` : sql``;
    const having = input.filter === "unread" ? sql`HAVING unread > 0` : input.filter === "waiting" ? sql`HAVING lastClientId > COALESCE(lastAdvisorId, 0)` : sql``;
    const rows = rowsOf(await db.execute(sql`SELECT ${candidateMessages.candidateId} AS accountId, MAX(${candidateMessages.id}) AS lastId,
        SUM(CASE WHEN ${candidateMessages.senderRole} = 'candidate' AND ${candidateMessages.isRead} = 0 AND ${candidateMessages.createdAt} >= ${alertSince()} THEN 1 ELSE 0 END) AS unread,
        MAX(CASE WHEN ${candidateMessages.senderRole} = 'candidate' THEN ${candidateMessages.id} END) AS lastClientId,
        MAX(CASE WHEN ${candidateMessages.senderRole} = 'advisor' THEN ${candidateMessages.id} END) AS lastAdvisorId
      FROM ${candidateMessages} INNER JOIN ${candidates} ON ${candidates.id} = ${candidateMessages.candidateId}
      WHERE ${candidates.deletedAt} IS NULL ${match}
      GROUP BY ${candidateMessages.candidateId} ${having} ORDER BY lastId DESC LIMIT 200`));
    if (!rows.length) return [];
    const last = await db.select({ id: candidateMessages.id, senderRole: candidateMessages.senderRole, content: candidateMessages.content, attachmentName: candidateMessages.attachmentName, isRead: candidateMessages.isRead, createdAt: candidateMessages.createdAt, fullName: candidates.fullName, email: candidates.email })
      .from(candidateMessages).innerJoin(candidates, eq(candidates.id, candidateMessages.candidateId)).where(inArray(candidateMessages.id, rows.map((row) => Number(row.lastId))));
    return rows.flatMap((row) => {
      const message = last.find((item) => item.id === Number(row.lastId));
      if (!message) return [];
      const waiting = message.senderRole === "candidate" && !isClosingMessage(message.content);
      if (input.filter === "waiting" && !waiting) return [];
      return [{ accountId: Number(row.accountId), fullName: message.fullName, email: message.email, unread: Number(row.unread), waiting, lastFromAdvisor: message.senderRole === "advisor", lastRead: message.isRead, excerpt: messageExcerpt(message.content, message.attachmentName), at: message.createdAt }];
    });
  }),

  thread: publicProcedure.input(accountInput).query(async ({ ctx, input }) => {
    const { db } = await open(ctx);
    const [candidate] = await db.select({ id: candidates.id, fullName: candidates.fullName, email: candidates.email, phone: candidates.phone }).from(candidates).where(eq(candidates.id, input.accountId)).limit(1);
    if (!candidate) throw new TRPCError({ code: "NOT_FOUND", message: "Compte client introuvable." });
    const [newest, tags, hidden, refs] = await Promise.all([
      db.select({ id: candidateMessages.id, senderRole: candidateMessages.senderRole, content: candidateMessages.content, attachmentUrl: candidateMessages.attachmentUrl, attachmentName: candidateMessages.attachmentName, isRead: candidateMessages.isRead, createdAt: candidateMessages.createdAt, emailSentAt: clientNotifications.emailSentAt })
        .from(candidateMessages).leftJoin(clientNotifications, eq(clientNotifications.id, candidateMessages.notificationId)).where(eq(candidateMessages.candidateId, candidate.id)).orderBy(sql`${candidateMessages.id} DESC`).limit(300),
      loadCandidateMessageDossiers(db, candidate.id),
      loadHiddenMessageIds(db, candidate.id),
      resolveAccountDossierRefs(db, [candidate.id]),
    ]);
    return {
      account: { ...candidate, reference: accountReference(candidate.id), dossierRef: refs.get(candidate.id) ?? `account_${candidate.id}` },
      messages: newest.reverse().map((message) => ({ ...message, dossierRef: tags.get(message.id) ?? null, hiddenFromCandidate: hidden.has(message.id) })),
    };
  }),

  /** `upToId` : dernier message réellement affiché ; un message arrivé entre-temps reste non lu. */
  markRead: publicProcedure.input(accountInput.extend({ upToId: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
    const { db } = await open(ctx);
    await db.update(candidateMessages).set({ isRead: true }).where(and(eq(candidateMessages.candidateId, input.accountId), eq(candidateMessages.senderRole, "candidate"), eq(candidateMessages.isRead, false), sql`${candidateMessages.id} <= ${input.upToId}`));
    return { ok: true as const };
  }),

  reply: publicProcedure.input(accountInput.extend({
    content: z.string().trim().max(MESSENGER_REPLY_MAX),
    attachment: z.object({ url: storedUploadUrlSchema, name: z.string().trim().min(1).max(255), mimeType: z.string().max(100).nullish(), sizeBytes: z.number().int().min(0).nullish() }).nullish(),
  })).mutation(async ({ ctx, input }) => {
    const { db, admin } = await open(ctx);
    if (!input.content && !input.attachment) throw new TRPCError({ code: "BAD_REQUEST", message: "Écrivez un message ou joignez un document." });
    if (input.content && isJunkMessage(input.content)) throw new TRPCError({ code: "BAD_REQUEST", message: JUNK_MESSAGE_ERROR });
    const result = await sendAdvisorReply(db, { candidateId: input.accountId, content: input.content, attachment: input.attachment });
    if (!result) throw new TRPCError({ code: "NOT_FOUND", message: "Compte client introuvable ou supprimé." });
    // Le contenu n'est jamais recopié dans le journal d'audit.
    await recordAdminAudit({ adminAccountId: admin.id ?? null, adminEmail: admin.email, action: "client_message_replied", category: "mutation", resourceType: "candidate_message", resourceId: String(result.messageId), details: { candidateId: input.accountId, emailSent: result.emailSent, attachment: Boolean(input.attachment) } } as Parameters<typeof recordAdminAudit>[0]);
    return result;
  }),
});
