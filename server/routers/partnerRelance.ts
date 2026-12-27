/** Suivi et relances des partenaires (administration) : qui attend qui, relance en un clic, réponse notée, réglages et journal. */
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import {
  PARTNER_ITEM_LABELS, PARTNER_MESSAGE_MAX, PARTNER_OUTCOMES, PARTNER_OUTCOME_LABELS, PARTNER_RELANCE_MIN_GAP_DAYS, PARTNER_STOP_UNTIL,
  buildPartnerWhatsAppText, daysBetween, isEmail, isPartnerRelanceKind, partnerTeamAlert, planPartnerRelance, sortPartnerItems, type PartnerItem,
} from "../../shared/partnerRelance";
import { containsContactDetails } from "../../shared/messageTemplateScopes";
import { normalizeWhatsAppPhone } from "../../shared/whatsappPhone";
import { publicProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { recordAdminAudit } from "../services/adminAudit";
import { loadPartnerItems, relanceExpiry, relanceUrl, renderPartnerRelance, sendPartnerRelance, traceInPartnerFile } from "../services/partnerFollowUps";
import { insertPartnerLog, listPartnerLog, loadPartnerHistories, readPartnerRelanceSettings, savePartnerRelanceSettings } from "../services/partnerRelanceStore";
import { requireAdminSessionFromCookie } from "./adminAuth";
import { canManageRelances } from "./autoRelance";

async function open(ctx: { req: { headers: { cookie?: string } } }) {
  const admin = await requireAdminSessionFromCookie(ctx.req.headers.cookie);
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Base de données indisponible." });
  return { admin, db };
}
type Db = Awaited<ReturnType<typeof open>>["db"];

/** La ligne est toujours relue en base : un document signé entre-temps n'est plus relancé. */
async function currentItem(db: Db, key: string): Promise<PartnerItem> {
  const item = (await loadPartnerItems(db)).items.find((candidate) => candidate.key === key);
  if (!item) throw new TRPCError({ code: "NOT_FOUND", message: "Ce suivi n'est plus ouvert : le dossier a avancé entre-temps. Actualisez la liste." });
  return item;
}

const itemKey = z.string().regex(/^[a-z]+:(?:[a-z]+-)?\d{1,9}$/);
const relanceInput = z.object({ key: itemKey, language: z.enum(["fr", "en"]), message: z.string().trim().max(PARTNER_MESSAGE_MAX).default("") });

function assertRelanceable(item: PartnerItem, message: string) {
  if (!isPartnerRelanceKind(item.kind)) throw new TRPCError({ code: "BAD_REQUEST", message: "C'est à 3M d'agir sur ce dossier : aucune relance à envoyer." });
  if (!isEmail(item.contactEmail)) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Aucune adresse e-mail valide pour ce partenaire." });
  if (item.kind === "profil" && containsContactDetails(message)) throw new TRPCError({ code: "BAD_REQUEST", message: "Retirez l'adresse e-mail ou le numéro de téléphone : les coordonnées d'un candidat ne sont jamais transmises à un employeur." });
}

export const partnerRelanceRouter = router({
  board: publicProcedure.query(async ({ ctx }) => {
    const { admin, db } = await open(ctx);
    const now = new Date();
    const { items, failedSources } = await loadPartnerItems(db, now);
    const [histories, settings, canManage] = await Promise.all([loadPartnerHistories(db, items), readPartnerRelanceSettings(db), canManageRelances(db, admin)]);
    const rows = items.map((item) => {
      const history = histories.get(item.key)!;
      const plan = planPartnerRelance(item, history, now);
      const phone = normalizeWhatsAppPhone(item.contactPhone);
      return {
        key: item.key, kind: item.kind, label: PARTNER_ITEM_LABELS[item.kind], waitingOn: item.waitingOn, partnerName: item.partnerName, contactName: item.contactName, contactEmail: item.contactEmail, contactPhone: item.contactPhone,
        country: item.country, reference: item.reference, detail: item.detail, since: item.since, daysWaiting: daysBetween(item.since, now), expiresAt: item.expiresAt, expired: Boolean(item.expiresAt && item.expiresAt <= now),
        language: item.language, anchor: item.anchor, sent: history.sent, lastSentAt: history.lastSentAt, lastOutcome: history.lastOutcome, pausedUntil: history.pausedUntil, paused: Boolean(history.pausedUntil && history.pausedUntil > now),
        stopped: history.lastOutcome?.outcome === "stop", alert: partnerTeamAlert(item, history, now), autoBlocked: plan.due === false ? plan.reason : null,
        whatsappHref: phone ? `https://wa.me/${phone.replace(/\D/g, "")}?text=${encodeURIComponent(buildPartnerWhatsAppText(item))}` : null,
      };
    });
    return { rows: sortPartnerItems(rows), settings, canManage, failedSources };
  }),

  journal: publicProcedure.input(z.object({ key: itemKey.optional() })).query(async ({ ctx, input }) => {
    const { db } = await open(ctx);
    return listPartnerLog(db, { itemKey: input.key, limit: input.key ? 100 : 40 });
  }),

  preview: publicProcedure.input(relanceInput).query(async ({ ctx, input }) => {
    const { db } = await open(ctx);
    const item = await currentItem(db, input.key);
    assertRelanceable(item, input.message);
    return { to: item.contactEmail, ...renderPartnerRelance(item, { language: input.language, message: input.message, expiresAt: relanceExpiry(item, "manual", new Date()), url: relanceUrl(item, "apercu") }) };
  }),

  send: publicProcedure.input(relanceInput).mutation(async ({ ctx, input }) => {
    const { admin, db } = await open(ctx);
    const item = await currentItem(db, input.key);
    assertRelanceable(item, input.message);
    const history = (await loadPartnerHistories(db, [item])).get(item.key)!;
    if (history.lastOutcome?.outcome === "stop") throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Ce partenaire a demandé à ne plus être relancé sur ce sujet." });
    if (history.lastSentAt && Date.now() - history.lastSentAt.getTime() < 60 * 60 * 1000) throw new TRPCError({ code: "CONFLICT", message: `Une relance est déjà partie il y a moins d'une heure. Laissez au moins ${PARTNER_RELANCE_MIN_GAP_DAYS} jours au partenaire pour répondre.` });
    const result = await sendPartnerRelance(db, item, { origin: "manual", actor: admin.email, step: history.sent + 1, language: input.language, message: input.message });
    if (!result.sent) throw new TRPCError({ code: "BAD_GATEWAY", message: "L'e-mail n'est pas parti. L'échec est inscrit au journal ; l'ancien lien du partenaire reste valable." });
    await recordAdminAudit({ adminAccountId: admin.id ?? null, adminEmail: admin.email, action: "partner_relance_sent", category: "mutation", resourceType: "partner_followup", resourceId: item.key, details: { step: history.sent + 1 } } as Parameters<typeof recordAdminAudit>[0]);
    return { ok: true as const, to: item.contactEmail };
  }),

  noteOutcome: publicProcedure.input(z.object({ key: itemKey, outcome: z.enum(PARTNER_OUTCOMES), note: z.string().trim().max(400).default(""), pauseDays: z.union([z.literal(0), z.literal(7), z.literal(14), z.literal(30)]) })).mutation(async ({ ctx, input }) => {
    const { admin, db } = await open(ctx);
    const item = await currentItem(db, input.key);
    const pausedUntil = input.outcome === "stop" ? PARTNER_STOP_UNTIL : input.pauseDays ? new Date(Date.now() + input.pauseDays * 24 * 60 * 60 * 1000) : null;
    await insertPartnerLog(db, { item, entry: "reponse", status: "noted", outcome: input.outcome, note: input.note, pausedUntil, actor: admin.email });
    await traceInPartnerFile(db, item, `${PARTNER_OUTCOME_LABELS[input.outcome]}${input.note ? ` : ${input.note}` : "."}`, admin.email, input.outcome === "repondu" || input.outcome === "stop" ? "note" : "call");
    return { ok: true as const };
  }),

  saveSettings: publicProcedure.input(z.object({ enabled: z.boolean(), kinds: z.object({ protocole: z.boolean(), convention: z.boolean(), profil: z.boolean() }) })).mutation(async ({ ctx, input }) => {
    const { admin, db } = await open(ctx);
    if (!(await canManageRelances(db, admin))) throw new TRPCError({ code: "FORBIDDEN", message: "Réglage réservé à la direction." });
    const settings = await savePartnerRelanceSettings(db, input, admin.email);
    await recordAdminAudit({ adminAccountId: admin.id ?? null, adminEmail: admin.email, action: "partner_relance_settings_changed", category: "mutation", resourceType: "agency_setting", resourceId: "partner_relance_settings", details: { settings } } as Parameters<typeof recordAdminAudit>[0]);
    return settings;
  }),
});
