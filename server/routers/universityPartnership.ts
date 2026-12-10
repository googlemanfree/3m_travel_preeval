import { TRPCError } from "@trpc/server";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { universityPartnershipRequests, type UniversityPartnershipRequestRow } from "../../drizzle/universityPartnershipSchema";
import { studyInstitutions } from "../../drizzle/studyCatalogSchema";
import {
  UNIVERSITY_FIELD_LIMITS,
  UNIVERSITY_INSTITUTION_KINDS,
  UNIVERSITY_INTERESTS,
  UNIVERSITY_INTEREST_LABELS,
  UNIVERSITY_REQUEST_OPEN_STATUSES,
  UNIVERSITY_REQUEST_STATUSES,
  UNIVERSITY_REQUEST_STATUS_LABELS,
  agencyRelationForRequestStatus,
  normalizeInstitutionWebsite,
  universityRequestProblem,
  universityRequestReference,
  type UniversityInterest,
  type UniversityRequestStatus,
} from "../../shared/universityPartnership";
import { WORLD_COUNTRY_ROWS } from "../../shared/worldCountries";
import { countryNameFr } from "../../shared/publicJobOffers";
import { sendEmail } from "../_core/email";
import { logger } from "../_core/logger";
import { clientKeyOf, createSubmissionGuard } from "../_core/publicRateLimit";
import { publicProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { adminLabel } from "../services/partnerProfiles";
import { recordPrivacyEvent } from "../services/privacyAudit";
import { ensureUniversityRequestsTable } from "../services/universityPartnershipStore";
import { requireValidAdminSession } from "./adminAuth";
import { notifyAdmins } from "./adminNotifications";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;
const WORLD_CODES = new Set(WORLD_COUNTRY_ROWS.map((row) => row[0]));
const L = UNIVERSITY_FIELD_LIMITS;

/** Formulaire public qui écrit en base et envoie un e-mail : freiné par connexion, par adresse et au global. */
const submissionGuard = createSubmissionGuard({
  perClient: { limit: 5, windowMs: 60 * 60_000 },
  perEmail: { limit: 3, windowMs: 60 * 60_000 },
  global: { limit: 120, windowMs: 60 * 60_000 },
});
export const resetUniversitySubmissionGuardForTests = () => submissionGuard.reset();

async function requireDb(): Promise<Db> {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
  await ensureUniversityRequestsTable(db);
  return db;
}

async function guarded<T>(label: string, work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof TRPCError) throw error;
    logger.error(`university_partnership.${label}`, {}, error);
    throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Opération impossible pour le moment. Réessayez dans quelques instants." });
  }
}

const esc = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const optionalText = (max: number) => z.string().trim().max(max).nullish().transform((value) => (value ? value : null));
const iso = (value: Date | string | null | undefined) => (value ? new Date(value).toISOString() : null);
const insertIdOf = (result: unknown) => Number((result as Array<{ insertId?: number }>)[0]?.insertId ?? 0);

const submitInput = z.object({
  institutionName: z.string().trim().min(3).max(L.institutionName),
  countryCode: z.string().trim().length(2).transform((value) => value.toUpperCase()).refine((value) => WORLD_CODES.has(value), "Pays inconnu / Unknown country."),
  city: optionalText(L.city),
  website: optionalText(L.website),
  institutionKind: z.enum(UNIVERSITY_INSTITUTION_KINDS),
  publicPrivate: z.enum(["public", "private"]).nullish().transform((value) => value ?? null),
  contactName: z.string().trim().min(2).max(L.contactName),
  contactRole: optionalText(L.contactRole),
  email: z.string().trim().email("Adresse e-mail invalide / Invalid email address.").max(L.email).transform((value) => value.toLowerCase()),
  phone: optionalText(L.phone),
  programs: optionalText(L.programs),
  intakes: optionalText(L.intakes),
  interests: z.array(z.enum(UNIVERSITY_INTERESTS)).min(1).max(UNIVERSITY_INTERESTS.length),
  message: optionalText(L.message),
  displayConsent: z.boolean().default(false),
  privacyConsent: z.boolean(),
  locale: z.enum(["fr", "en"]).default("fr"),
  /** Champ piège invisible : rempli seulement par les robots. */
  hp: z.string().max(200).optional(),
});

function emailShell(paragraphs: string[]) {
  return paragraphs.map((paragraph) => `<p style="margin:0 0 12px;font:14px/1.6 Arial,Helvetica,sans-serif;color:#1f2937">${paragraph}</p>`).join("");
}

async function trySend(label: string, mail: { to: string; subject: string; html: string }) {
  try {
    await sendEmail(mail);
    return true;
  } catch (error) {
    logger.error(`university_partnership.email_${label}`, {}, error);
    return false;
  }
}

/** Accusé de réception bilingue : le partenariat n'est jamais présenté comme acquis. */
export function universityAckEmail(row: Pick<UniversityPartnershipRequestRow, "contactName" | "institutionName" | "locale">, reference: string) {
  if (row.locale === "en") {
    return {
      subject: `Your partnership request — ${reference}`,
      html: emailShell([
        `Dear ${esc(row.contactName)},`,
        `Thank you for your interest in working with 3M TRAVEL AGENCY. We have received the partnership request for <strong>${esc(row.institutionName)}</strong> (reference <strong>${esc(reference)}</strong>).`,
        "Our team first verifies the institution (official registration, accreditation, international admissions contact), then replies by email to agree on the terms of the collaboration.",
        "This request does not constitute an agreement: your institution will only be presented to candidates once the collaboration has been confirmed in writing.",
        "3M TRAVEL AGENCY — Yaoundé (Cameroon) · Ottawa (Canada)",
      ]),
    };
  }
  return {
    subject: `Votre demande de partenariat — ${reference}`,
    html: emailShell([
      `Bonjour ${esc(row.contactName)},`,
      `Merci de l'intérêt que vous portez à 3M TRAVEL AGENCY. Nous avons bien reçu la demande de partenariat de <strong>${esc(row.institutionName)}</strong> (référence <strong>${esc(reference)}</strong>).`,
      "Notre équipe vérifie d'abord l'établissement (enregistrement officiel, accréditation, contact du service des admissions internationales), puis vous répond par e-mail pour convenir des modalités de la collaboration.",
      "Cette demande ne vaut pas accord : votre établissement ne sera présenté aux candidats qu'une fois la collaboration confirmée par écrit.",
      "3M TRAVEL AGENCY — Yaoundé (Cameroun) · Ottawa (Canada)",
    ]),
  };
}

function toAdminView(row: UniversityPartnershipRequestRow) {
  const interests = row.interests.split(",").filter((item): item is UniversityInterest => (UNIVERSITY_INTERESTS as readonly string[]).includes(item));
  return {
    id: row.id,
    reference: universityRequestReference(row.id, row.createdAt),
    institutionName: row.institutionName,
    countryCode: row.countryCode,
    countryName: countryNameFr(row.countryCode),
    city: row.city,
    website: row.website,
    institutionKind: row.institutionKind,
    publicPrivate: row.publicPrivate,
    contactName: row.contactName,
    contactRole: row.contactRole,
    email: row.email,
    phone: row.phone,
    programs: row.programs,
    intakes: row.intakes,
    interests,
    interestLabels: interests.map((item) => UNIVERSITY_INTEREST_LABELS[item].fr),
    message: row.message,
    displayConsent: Boolean(row.displayConsent),
    locale: row.locale,
    status: row.status as UniversityRequestStatus,
    statusLabel: UNIVERSITY_REQUEST_STATUS_LABELS[row.status as UniversityRequestStatus]?.fr ?? row.status,
    adminNote: row.adminNote,
    linkedInstitutionId: row.linkedInstitutionId,
    reviewedAt: iso(row.reviewedAt),
    reviewedBy: row.reviewedBy,
    createdAt: iso(row.createdAt),
  };
}

async function loadRequest(db: Db, id: number) {
  const [row] = await db.select().from(universityPartnershipRequests).where(eq(universityPartnershipRequests.id, id)).limit(1);
  if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "Demande de partenariat introuvable." });
  return row;
}

async function audit(db: Db, admin: { id: number; email?: string | null }, action: string, resourceId: number, details: string) {
  await recordPrivacyEvent(db, { actorType: "admin", actorId: admin.id, actorLabel: adminLabel(admin), action, resourceType: "university_partnership", resourceId, details: details.slice(0, 300) });
}

/** Aligne la relation « partenaire / référencé » de l'établissement relié sur le statut de la demande. */
async function syncLinkedInstitution(db: Db, row: { linkedInstitutionId: number | null; displayConsent: boolean | number | null }, status: UniversityRequestStatus) {
  if (!row.linkedInstitutionId) return null;
  const relation = agencyRelationForRequestStatus(status, Boolean(row.displayConsent));
  await db.update(studyInstitutions).set({ agencyRelation: relation }).where(eq(studyInstitutions.id, row.linkedInstitutionId));
  return relation;
}

export const universityPartnershipRouter = router({
  /** Demande publique (bilingue). Ne crée aucun droit et ne publie rien. */
  submit: publicProcedure.input(submitInput).mutation(({ ctx, input }) => guarded("submit", async () => {
    submissionGuard.assertAllowed(ctx?.req as never, input.email);
    if (input.hp && input.hp.trim()) return { received: true as const, reference: "UNI-0000-0000", alreadyReceived: false };
    const problem = universityRequestProblem({ ...input, countryCode: input.countryCode ?? "", email: input.email ?? "", privacyConsent: input.privacyConsent === true });
    if (problem) throw new TRPCError({ code: "BAD_REQUEST", message: problem });

    const db = await requireDb();
    const previous = await db.select().from(universityPartnershipRequests).where(eq(universityPartnershipRequests.email, input.email)).orderBy(desc(universityPartnershipRequests.createdAt)).limit(10);
    const open = previous.find((row) => (UNIVERSITY_REQUEST_OPEN_STATUSES as readonly string[]).includes(row.status) && row.institutionName.trim().toLowerCase() === input.institutionName.trim().toLowerCase());
    if (open) return { received: true as const, reference: universityRequestReference(open.id, open.createdAt), alreadyReceived: true };

    const inserted = await db.insert(universityPartnershipRequests).values({
      institutionName: input.institutionName,
      countryCode: input.countryCode,
      city: input.city,
      website: normalizeInstitutionWebsite(input.website),
      institutionKind: input.institutionKind,
      publicPrivate: input.publicPrivate,
      contactName: input.contactName,
      contactRole: input.contactRole,
      email: input.email,
      phone: input.phone,
      programs: input.programs,
      intakes: input.intakes,
      interests: input.interests.join(","),
      message: input.message,
      displayConsent: input.displayConsent,
      locale: input.locale,
      privacyConsentAt: new Date(),
      sourceIp: clientKeyOf(ctx?.req as never)?.slice(0, 64) ?? null,
    });
    const row = await loadRequest(db, insertIdOf(inserted));
    const reference = universityRequestReference(row.id, row.createdAt);
    await notifyAdmins({
      type: "new_contact_message",
      title: "Nouvelle demande de partenariat université",
      message: `${reference} — ${input.institutionName} (${countryNameFr(input.countryCode)})`,
      relatedId: `universite-${row.id}`,
      targetAdminType: "accompagnement",
    });
    const mail = universityAckEmail(row, reference);
    await trySend("ack", { to: input.email, ...mail });
    return { received: true as const, reference, alreadyReceived: false };
  })),

  adminList: publicProcedure.input(z.object({ sessionToken: z.string().min(20), status: z.enum(UNIVERSITY_REQUEST_STATUSES).optional() })).query(({ input }) => guarded("admin_list", async () => {
    await requireValidAdminSession(input.sessionToken);
    const db = await requireDb();
    const rows = await db.select().from(universityPartnershipRequests).where(input.status ? eq(universityPartnershipRequests.status, input.status) : undefined).orderBy(desc(universityPartnershipRequests.createdAt)).limit(200);
    return rows.map(toAdminView);
  })),

  /** Statut, note interne et établissement du catalogue relié. « Partenaire actif » marque l'établissement relié partenaire (si autorisé). */
  adminUpdate: publicProcedure.input(z.object({
    sessionToken: z.string().min(20),
    id: z.number().int().positive(),
    status: z.enum(UNIVERSITY_REQUEST_STATUSES),
    adminNote: optionalText(L.adminNote),
    linkedInstitutionId: z.number().int().positive().nullish().transform((value) => value ?? null),
  })).mutation(({ input }) => guarded("admin_update", async () => {
    const admin = await requireValidAdminSession(input.sessionToken);
    const db = await requireDb();
    const row = await loadRequest(db, input.id);
    if (input.linkedInstitutionId) {
      const [institution] = await db.select({ id: studyInstitutions.id }).from(studyInstitutions).where(eq(studyInstitutions.id, input.linkedInstitutionId)).limit(1);
      if (!institution) throw new TRPCError({ code: "NOT_FOUND", message: "Établissement du catalogue introuvable." });
    }
    if (input.status === "active" && !input.linkedInstitutionId) {
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Reliez d'abord la demande à un établissement du catalogue études (bouton « Créer la fiche catalogue »)." });
    }
    // Une fiche déliée retrouve « référencé » : elle ne garde jamais un statut partenaire sans demande active.
    if (row.linkedInstitutionId && row.linkedInstitutionId !== input.linkedInstitutionId) {
      await db.update(studyInstitutions).set({ agencyRelation: "listed" }).where(eq(studyInstitutions.id, row.linkedInstitutionId));
    }
    await db.update(universityPartnershipRequests).set({
      status: input.status,
      adminNote: input.adminNote,
      linkedInstitutionId: input.linkedInstitutionId,
      reviewedAt: new Date(),
      reviewedBy: adminLabel(admin),
    }).where(eq(universityPartnershipRequests.id, row.id));
    const relation = await syncLinkedInstitution(db, { linkedInstitutionId: input.linkedInstitutionId, displayConsent: row.displayConsent }, input.status);
    await audit(db, admin, "university_partnership.updated", row.id, `${row.status} -> ${input.status}${relation ? ` · fiche ${input.linkedInstitutionId} ${relation}` : ""}`);
    return { ok: true as const, agencyRelation: relation };
  })),

  /**
   * Crée la fiche de l'établissement dans le catalogue études, en BROUILLON et « référencé » : l'équipe complète
   * l'accréditation, relit, ajoute programmes et rentrées, puis publie. Rien n'est visible avant.
   */
  adminCreateInstitutionDraft: publicProcedure.input(z.object({ sessionToken: z.string().min(20), id: z.number().int().positive() })).mutation(({ input }) => guarded("admin_create_institution", async () => {
    const admin = await requireValidAdminSession(input.sessionToken);
    const db = await requireDb();
    const row = await loadRequest(db, input.id);
    if (row.linkedInstitutionId) return { institutionId: row.linkedInstitutionId, created: false as const };
    const kind = (UNIVERSITY_INSTITUTION_KINDS as readonly string[]).includes(row.institutionKind) ? row.institutionKind as (typeof UNIVERSITY_INSTITUTION_KINDS)[number] : "other";
    const created = await db.insert(studyInstitutions).values({
      countryCode: row.countryCode,
      city: row.city,
      name: row.institutionName,
      institutionType: kind,
      publicPrivate: row.publicPrivate === "public" || row.publicPrivate === "private" ? row.publicPrivate : null,
      adminWebsite: row.website,
      agencyRelation: "listed",
      status: "draft",
    });
    const institutionId = insertIdOf(created);
    await db.update(universityPartnershipRequests).set({ linkedInstitutionId: institutionId, reviewedAt: new Date(), reviewedBy: adminLabel(admin) }).where(eq(universityPartnershipRequests.id, row.id));
    await audit(db, admin, "university_partnership.institution_draft", row.id, `fiche catalogue ${institutionId} créée (brouillon)`);
    return { institutionId, created: true as const };
  })),
});
