import { TRPCError } from "@trpc/server";
import { and, asc, desc, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { trustProofItems, type TrustProofItemRow } from "../../drizzle/trustProofsSchema";
import {
  CONSENT_CHANNELS,
  TRUST_NAME_DISPLAYS,
  TRUST_PARTNER_TYPES,
  TRUST_PROOF_KINDS,
  TRUST_PROOF_STATUSES,
  TRUST_RESULT_TYPES,
  TRUST_TEXT_LIMITS as L,
  formatTrustDisplayName,
  isSafeLogoUrl,
  trustMonthError,
  type PublicTrustProof,
  type TrustNameDisplay,
} from "../../shared/trustProofs";
import { logger } from "../_core/logger";
import { publicProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { consentDateError } from "../services/adminTestimonials";
import { ensureTrustProofItemsTable } from "../services/trustProofsStore";
import { requireValidAdminSession } from "./adminAuth";

// Administration : toujours publicProcedure + sessionToken + requireValidAdminSession (session admin réelle, voir customerReview.ts).

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

async function requireDb(): Promise<Db> {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
  await ensureTrustProofItemsTable(db);
  return db;
}

async function guarded<T>(label: string, work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof TRPCError) throw error;
    logger.error(`trust_proofs.${label}`, {}, error);
    throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Opération impossible pour le moment. Réessayez dans quelques instants." });
  }
}

const optionalText = (max: number) => z.string().trim().max(max).optional().transform((value) => (value ? value : null));

const itemInput = z.object({
  kind: z.enum(TRUST_PROOF_KINDS),
  category: z.string().trim().min(1).max(32),
  subjectName: z.string().trim().min(2).max(L.name),
  nameDisplay: z.enum(TRUST_NAME_DISPLAYS).default("first_name_initial"),
  destination: optionalText(L.destination),
  detailFr: optionalText(L.detail),
  detailEn: optionalText(L.detail),
  quoteFr: optionalText(L.quote),
  quoteEn: optionalText(L.quote),
  resultMonth: optionalText(7),
  logoUrl: optionalText(500),
  website: optionalText(L.website),
  logoConsent: z.boolean().default(false),
  consentChannel: z.enum(CONSENT_CHANNELS),
  consentDate: z.string().trim(),
  consentProof: z.string().trim().min(10).max(L.proof),
  dossierReference: optionalText(60),
  /** L'administrateur atteste que l'accord écrit existe et qu'il est conservé. */
  attestation: z.literal(true),
  sortOrder: z.number().int().min(0).max(999).default(0),
});
type ItemInput = z.infer<typeof itemInput>;

/** Contrôles métier communs à la création et à la modification. Renvoie un message en français, ou null. */
export function trustItemProblem(input: ItemInput, now: Date = new Date()): string | null {
  if (input.kind === "result") {
    if (!(TRUST_RESULT_TYPES as readonly string[]).includes(input.category)) return "Type de résultat inconnu.";
    if (!input.resultMonth) return "Indiquez le mois du résultat (AAAA-MM).";
    const monthError = trustMonthError(input.resultMonth, now);
    if (monthError) return monthError;
    if (input.logoUrl) return "Un résultat de candidat ne porte pas de logo.";
  } else {
    if (!(TRUST_PARTNER_TYPES as readonly string[]).includes(input.category)) return "Type de partenaire inconnu.";
    if (input.logoUrl && !input.logoConsent) return "Le logo ne peut être publié que si l'accord écrit l'autorise expressément.";
    if (input.logoUrl && !isSafeLogoUrl(input.logoUrl)) return "L'adresse du logo doit commencer par https://.";
    if (input.website && !isSafeLogoUrl(input.website)) return "L'adresse du site doit commencer par https://.";
    if (input.resultMonth) {
      const monthError = trustMonthError(input.resultMonth, now);
      if (monthError) return monthError.replace("Un résultat", "Un partenariat").replace("du résultat", "du partenariat");
    }
  }
  const dateError = consentDateError(input.consentDate, now);
  if (dateError) return dateError;
  if (input.detailEn && !input.detailFr) return "Renseignez d'abord le détail en français.";
  return null;
}

const historyLine = (action: string, admin: string, now: Date = new Date()) => `${now.toISOString().slice(0, 16).replace("T", " ")} · ${action} · ${admin}`;
const appendHistory = (existing: string | null | undefined, line: string) => (existing ? `${existing}\n${line}` : line);

/** Seule forme exposée au public : jamais le nom complet d'un candidat, jamais la preuve de l'accord, jamais l'historique. */
export function toPublicTrustProof(row: TrustProofItemRow, lang: "fr" | "en" = "fr"): PublicTrustProof {
  const isResult = row.kind === "result";
  return {
    id: Number(row.id),
    kind: isResult ? "result" : "partner",
    category: row.category,
    displayName: isResult
      ? formatTrustDisplayName(row.subjectName, (TRUST_NAME_DISPLAYS as readonly string[]).includes(row.nameDisplay) ? (row.nameDisplay as TrustNameDisplay) : "anonymous", lang)
      : row.subjectName,
    destination: row.destination ?? null,
    detail: { fr: row.detailFr ?? null, en: row.detailEn ?? null },
    quote: { fr: row.quoteFr ?? null, en: row.quoteEn ?? null },
    month: row.resultMonth ?? null,
    logoUrl: !isResult && Number(row.logoConsent) === 1 && isSafeLogoUrl(row.logoUrl) ? row.logoUrl : null,
    website: !isResult && isSafeLogoUrl(row.website) ? row.website : null,
    publishedAt: row.publishedAt instanceof Date ? row.publishedAt.toISOString() : row.publishedAt ? String(row.publishedAt) : null,
  };
}

function valuesFrom(input: ItemInput) {
  return {
    kind: input.kind,
    category: input.category,
    subjectName: input.subjectName,
    nameDisplay: input.kind === "result" ? input.nameDisplay : "first_name_initial",
    destination: input.destination,
    detailFr: input.detailFr,
    detailEn: input.detailEn,
    quoteFr: input.quoteFr,
    quoteEn: input.quoteEn,
    resultMonth: input.resultMonth,
    logoUrl: input.kind === "partner" ? input.logoUrl : null,
    website: input.kind === "partner" ? input.website : null,
    logoConsent: input.kind === "partner" && input.logoConsent ? 1 : 0,
    consentChannel: input.consentChannel,
    consentDate: input.consentDate,
    consentProof: input.consentProof,
    dossierReference: input.dossierReference,
    sortOrder: input.sortOrder,
  };
}

const session = z.string().min(20).max(512);

export const trustProofsRouter = router({
  /** Page publique : éléments publiés uniquement. Une base indisponible donne des emplacements vides, jamais une erreur. */
  listPublished: publicProcedure.input(z.object({ lang: z.enum(["fr", "en"]).default("fr") }).optional()).query(async ({ input }) => {
    try {
      const db = await requireDb();
      const rows = await db.select().from(trustProofItems)
        .where(eq(trustProofItems.status, "published"))
        .orderBy(asc(trustProofItems.sortOrder), desc(trustProofItems.publishedAt))
        .limit(60);
      const lang = input?.lang ?? "fr";
      return rows.map((row) => toPublicTrustProof(row, lang));
    } catch (error) {
      logger.warn("trust_proofs.list_published_failed", { error: error instanceof Error ? error.message : String(error) });
      return [] as PublicTrustProof[];
    }
  }),

  adminList: publicProcedure.input(z.object({ sessionToken: session })).query(({ input }) => guarded("admin_list", async () => {
    await requireValidAdminSession(input.sessionToken);
    const db = await requireDb();
    const rows = await db.select().from(trustProofItems).orderBy(asc(trustProofItems.status), asc(trustProofItems.sortOrder), desc(trustProofItems.createdAt)).limit(300);
    return rows.map((row) => ({
      ...row,
      id: Number(row.id),
      logoConsent: Number(row.logoConsent) === 1,
      publicPreview: toPublicTrustProof(row, "fr").displayName,
      createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt),
      updatedAt: row.updatedAt instanceof Date ? row.updatedAt.toISOString() : String(row.updatedAt),
      publishedAt: row.publishedAt instanceof Date ? row.publishedAt.toISOString() : row.publishedAt ? String(row.publishedAt) : null,
    }));
  })),

  adminCreate: publicProcedure.input(itemInput.extend({ sessionToken: session })).mutation(({ input }) => guarded("admin_create", async () => {
    const admin = await requireValidAdminSession(input.sessionToken);
    const problem = trustItemProblem(input);
    if (problem) throw new TRPCError({ code: "BAD_REQUEST", message: problem });
    const db = await requireDb();
    const adminEmail = String(admin.email ?? "administrateur");
    await db.insert(trustProofItems).values({
      ...valuesFrom(input),
      status: "draft",
      createdBy: adminEmail,
      history: historyLine(`créé (accord : ${input.consentChannel}, ${input.consentDate})`, adminEmail),
    });
    logger.info("trust_proofs.created", { admin: adminEmail, kind: input.kind });
    return { success: true, message: "Élément enregistré en brouillon : relisez-le puis publiez-le." };
  })),

  adminUpdate: publicProcedure.input(itemInput.extend({ sessionToken: session, id: z.number().int().positive() })).mutation(({ input }) => guarded("admin_update", async () => {
    const admin = await requireValidAdminSession(input.sessionToken);
    const problem = trustItemProblem(input);
    if (problem) throw new TRPCError({ code: "BAD_REQUEST", message: problem });
    const db = await requireDb();
    const [existing] = await db.select().from(trustProofItems).where(eq(trustProofItems.id, input.id)).limit(1);
    if (!existing) throw new TRPCError({ code: "NOT_FOUND", message: "Élément introuvable." });
    const adminEmail = String(admin.email ?? "administrateur");
    // Une modification d'un élément publié le repasse en brouillon : chaque texte public est relu avant d'être republié.
    const wasPublished = existing.status === "published";
    await db.update(trustProofItems).set({
      ...valuesFrom(input),
      status: wasPublished ? "draft" : existing.status,
      history: appendHistory(existing.history, historyLine(wasPublished ? "modifié (repassé en brouillon)" : "modifié", adminEmail)),
    }).where(eq(trustProofItems.id, input.id));
    return { success: true, message: wasPublished ? "Modifié : l'élément est repassé en brouillon, republiez-le après relecture." : "Modifié." };
  })),

  adminSetStatus: publicProcedure.input(z.object({ sessionToken: session, id: z.number().int().positive(), status: z.enum(TRUST_PROOF_STATUSES) })).mutation(({ input }) => guarded("admin_set_status", async () => {
    const admin = await requireValidAdminSession(input.sessionToken);
    const db = await requireDb();
    const [existing] = await db.select().from(trustProofItems).where(eq(trustProofItems.id, input.id)).limit(1);
    if (!existing) throw new TRPCError({ code: "NOT_FOUND", message: "Élément introuvable." });
    const adminEmail = String(admin.email ?? "administrateur");
    const publishing = input.status === "published";
    if (publishing && (!existing.consentProof || existing.consentProof.trim().length < 10)) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Publication impossible : la preuve de l'accord écrit manque." });
    }
    await db.update(trustProofItems).set({
      status: input.status,
      ...(publishing ? { publishedBy: adminEmail, publishedAt: new Date() } : {}),
      history: appendHistory(existing.history, historyLine({ published: "publié", draft: "repassé en brouillon", withdrawn: "retiré de la page" }[input.status], adminEmail)),
    }).where(eq(trustProofItems.id, input.id));
    logger.info("trust_proofs.status", { admin: adminEmail, id: input.id, status: input.status });
    return { success: true };
  })),

  /** Suppression définitive (par exemple quand la personne retire son accord) : seulement pour un élément qui n'est pas publié. */
  adminDelete: publicProcedure.input(z.object({ sessionToken: session, id: z.number().int().positive() })).mutation(({ input }) => guarded("admin_delete", async () => {
    const admin = await requireValidAdminSession(input.sessionToken);
    const db = await requireDb();
    const [existing] = await db.select({ status: trustProofItems.status }).from(trustProofItems).where(eq(trustProofItems.id, input.id)).limit(1);
    if (!existing) throw new TRPCError({ code: "NOT_FOUND", message: "Élément introuvable." });
    if (existing.status === "published") throw new TRPCError({ code: "BAD_REQUEST", message: "Retirez d'abord l'élément de la page avant de le supprimer." });
    await db.delete(trustProofItems).where(and(eq(trustProofItems.id, input.id), ne(trustProofItems.status, "published")));
    logger.info("trust_proofs.deleted", { admin: admin.email, id: input.id });
    return { success: true };
  })),
});
