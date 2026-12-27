import { TRPCError } from "@trpc/server";
import { randomBytes } from "node:crypto";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { placementAccessRequests, placementOrganizations } from "../../drizzle/placementPortalSchema";
import { universityPartnershipRequests } from "../../drizzle/universityPartnershipSchema";
import {
  CONVENTION_CANCEL_REASON_MIN,
  CONVENTION_KINDS,
  CONVENTION_KIND_LABELS,
  CONVENTION_NOUNS,
  CONVENTION_ROUTES,
  CONVENTION_SIGNING_VALIDITY_DAYS,
  CONVENTION_STATUSES,
  CONVENTION_STATUS_LABELS,
  CONVENTION_TEXT_MAX,
  CONVENTION_TITLES,
  buildConventionText,
  conventionIssueProblem,
  conventionReference,
  conventionSigningState,
  defaultFinancialTerms,
  type ConventionKind,
} from "../../shared/partnerConvention";
import { logger } from "../_core/logger";
import { clientKeyOf } from "../_core/publicRateLimit";
import { publicProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { storageGetSignedUrl, storagePut } from "../storage";
import { createPartnershipProtocolPdf, partnershipProvider, protocolFingerprint } from "../services/partnershipProtocol";
import {
  ensurePartnerConventionTables,
  findOpenConventionForSource,
  insertConvention,
  listConventionEvents,
  listConventions,
  loadConvention,
  loadConventionByToken,
  logConventionEvent,
  setConventionText,
  updateConventionIfStatus,
  type ConventionRow,
} from "../services/partnerConventionStore";
import { insertPartnerLog } from "../services/partnerRelanceStore";
import { requireValidAdminSession } from "./adminAuth";
import { notifyAdmins } from "./adminNotifications";
import { assertSigningRate, dataUrlToPng, emailShell, esc, trySend } from "./partnership";
import { hashToken } from "./placementPortal";
import { isVisaAgreementKind, visaContractFinancialTerms } from "../../shared/visaPartnerAgreements";
import { listVisaPartners, loadVisaPartner, readRateGrid } from "../services/visaPartnerStore";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

const SITE_URL = (process.env.SITE_URL || "https://www.3mtravelagency.com").replace(/\/$/, "");
/** Marqueur remplacé par la référence définitive à l'envoi (la référence dépend du numéro attribué en base). */
export const CONVENTION_REFERENCE_MARKER = "[référence attribuée à l'envoi]";

async function requireDb(): Promise<Db> {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base indisponible." });
  return db;
}

async function guarded<T>(label: string, work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof TRPCError) throw error;
    logger.error(`conventions.${label}`, {}, error);
    throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Opération impossible pour le moment. Réessayez dans quelques instants." });
  }
}

const actorOf = (admin: { email?: string | null } | null | undefined) => (admin?.email || "Administrateur").slice(0, 320);
const signingLink = (token: string) => `${SITE_URL}${CONVENTION_ROUTES.sign}?token=${encodeURIComponent(token)}`;
const shortTitle = (kind: ConventionKind) => CONVENTION_NOUNS[kind].short;
const cap = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);
/** Convention, contrat ou protocole d'accord : la phrase nomme le document réellement envoyé. */
const words = (kind: ConventionKind) => {
  const noun = CONVENTION_NOUNS[kind];
  return { ...noun, The: cap(noun.the), This: cap(noun.this), e: noun.feminine ? "e" : "", it: noun.feminine ? "elle" : "il", l: noun.feminine ? "la" : "le", full: noun.feminine ? "la convention de partenariat" : noun.the, full2: noun.feminine ? "convention de partenariat" : noun.the.replace(/^le /, "") };
};
const effectNote = (kind: ConventionKind) => `Lu et approuvé. ${words(kind).The} produit ses effets à la contresignature de 3M.`;
const fileStem = (kind: ConventionKind) => (kind === "visa_contract" ? "contrat" : kind === "visa_protocol" ? "protocole-accord" : "convention");

type SourceParty = { city?: string | null; legalRegistration?: string | null; taxId?: string | null; sourceId: number; partyName: string; partyCountry: string | null; contactName: string; contactRole: string | null; contactEmail: string; status: string };

/** Organisations auxquelles 3M peut proposer une convention : employeurs/organismes du portail recruteurs, demandes des établissements. */
async function loadSources(db: Db, kind: ConventionKind): Promise<SourceParty[]> {
  if (isVisaAgreementKind(kind)) {
    return (await listVisaPartners(db)).filter((partner) => partner.status === "active").map((partner) => ({
      sourceId: partner.id, partyName: partner.name, partyCountry: partner.country, city: partner.city, legalRegistration: partner.legalRegistration, taxId: partner.taxId,
      contactName: partner.contactName, contactRole: partner.contactRole, contactEmail: partner.email, status: partner.status,
    }));
  }
  if (kind === "employer") {
    const orgs = await db.select().from(placementOrganizations).orderBy(desc(placementOrganizations.createdAt)).limit(300);
    const requests = await db.select({ organizationId: placementAccessRequests.organizationId, contactFullName: placementAccessRequests.contactFullName, contactRole: placementAccessRequests.contactRole, contactEmail: placementAccessRequests.contactEmail })
      .from(placementAccessRequests).orderBy(desc(placementAccessRequests.createdAt)).limit(1000);
    return orgs.filter((org) => org.verificationStatus !== "suspended").map((org) => {
      const request = requests.find((item) => item.organizationId === org.id);
      return { sourceId: org.id, partyName: org.legalName, partyCountry: org.country, contactName: request?.contactFullName ?? "", contactRole: request?.contactRole ?? null, contactEmail: org.contactEmail || request?.contactEmail || "", status: org.verificationStatus };
    });
  }
  try {
    const rows = await db.select().from(universityPartnershipRequests).orderBy(desc(universityPartnershipRequests.createdAt)).limit(300);
    return rows.filter((row) => row.status !== "declined").map((row) => ({ sourceId: row.id, partyName: row.institutionName, partyCountry: row.countryCode, contactName: row.contactName, contactRole: row.contactRole ?? null, contactEmail: row.email, status: row.status }));
  } catch {
    return [];
  }
}

function adminView(row: ConventionRow) {
  return {
    id: row.id,
    reference: conventionReference(row.id, row.createdAt),
    kind: row.kind,
    kindLabel: CONVENTION_KIND_LABELS[row.kind],
    sourceId: row.sourceId,
    partyName: row.partyName,
    partyCountry: row.partyCountry,
    contactName: row.contactName,
    contactRole: row.contactRole,
    contactEmail: row.contactEmail,
    termMonths: row.termMonths,
    noticeDays: row.noticeDays,
    status: row.status,
    statusLabel: CONVENTION_STATUS_LABELS[row.status] ?? row.status,
    signingState: conventionSigningState(row),
    issuedBy: row.issuedBy,
    partnerSignedAt: row.partnerSignedAt,
    partnerSignatureName: row.partnerSignatureName,
    countersignedAt: row.countersignedAt,
    countersignedBy: row.countersignedBy,
    cancelledAt: row.cancelledAt,
    cancelReason: row.cancelReason,
    hasPdf: Boolean(row.finalPdfKey || row.partnerSignedPdfKey),
    createdAt: row.createdAt,
  };
}

async function sendSigningEmail(row: ConventionRow, token: string, reminder = false) {
  const reference = conventionReference(row.id, row.createdAt);
  const w = words(row.kind);
  return trySend(reminder ? "convention_link_resent" : "convention_issued", row.id, {
    to: row.contactEmail,
    subject: `${CONVENTION_TITLES[row.kind]} à signer — ${reference}`,
    html: emailShell([
      `Bonjour ${esc(row.contactName)},`,
      `3M TRAVEL AGENCY vous adresse ${w.full} <strong>${esc(reference)}</strong> entre ${esc(row.partyName)} et 3M. Vous pouvez ${w.l} lire en entier, puis ${w.l} signer en ligne, depuis le lien personnel ci-dessous.`,
      `Ce lien est valable ${CONVENTION_SIGNING_VALIDITY_DAYS} jours. ${w.The} produit ses effets à la contresignature de 3M ; vous recevrez alors l'exemplaire signé par les deux parties.`,
      "Une question sur le texte avant de signer ? Répondez simplement à ce message.",
    ], { label: `Lire et signer ${w.the}`, url: signingLink(token) }),
  });
}

const issueInput = z.object({
  sessionToken: z.string().min(32),
  kind: z.enum(CONVENTION_KINDS),
  sourceId: z.number().int().positive().nullable(),
  partyName: z.string().trim().min(2).max(255),
  partyCountry: z.string().trim().max(120).nullable().optional(),
  contactName: z.string().trim().min(3).max(255),
  contactRole: z.string().trim().max(160).nullable().optional(),
  contactEmail: z.string().trim().toLowerCase().email().max(320),
  termMonths: z.number().int().min(1).max(60),
  noticeDays: z.number().int().min(0).max(180),
  text: z.string().max(CONVENTION_TEXT_MAX),
});

export const partnerConventionRouter = router({
  /** Organisations proposables (sélecteur de la fiche « Nouvelle convention »), avec la convention ouverte éventuelle. */
  adminSources: publicProcedure.input(z.object({ sessionToken: z.string().min(32), kind: z.enum(CONVENTION_KINDS) })).query(({ input }) => guarded("sources", async () => {
    await requireValidAdminSession(input.sessionToken);
    const db = await requireDb();
    await ensurePartnerConventionTables(db);
    const sources = await loadSources(db, input.kind);
    const open = await listConventions(db, { kind: input.kind });
    return sources.map((source) => {
      const current = open.find((row) => row.sourceId === source.sourceId && ["issued", "partner_signed", "active"].includes(row.status));
      return { ...source, openConvention: current ? { id: current.id, reference: conventionReference(current.id, current.createdAt), statusLabel: CONVENTION_STATUS_LABELS[current.status] } : null };
    });
  })),

  /** Proposition de texte à partir du modèle : 3M la relit et peut la modifier librement avant l'envoi. */
  adminDraft: publicProcedure.input(z.object({
    sessionToken: z.string().min(32),
    kind: z.enum(CONVENTION_KINDS),
    sourceId: z.number().int().positive().nullable().optional(),
    partyName: z.string().trim().max(255),
    partyCountry: z.string().trim().max(120).nullable().optional(),
    contactName: z.string().trim().max(255),
    contactRole: z.string().trim().max(160).nullable().optional(),
    contactEmail: z.string().trim().max(320),
    termMonths: z.number().int().min(1).max(60),
    noticeDays: z.number().int().min(0).max(180),
    financialTerms: z.string().trim().max(4000).nullable().optional(),
  })).mutation(({ input }) => guarded("draft", async () => {
    await requireValidAdminSession(input.sessionToken);
    // Assistance visa : identité légale lue sur la fiche du partenaire, prix lus dans la grille validée (jamais dans les propositions du code).
    const db = isVisaAgreementKind(input.kind) ? await requireDb() : null;
    const partner = db && input.sourceId ? await loadVisaPartner(db, input.sourceId) : null;
    const grid = db ? await readRateGrid(db) : null;
    const fromGrid = input.kind === "visa_contract" && grid?.validatedAt ? visaContractFinancialTerms(grid.grid, partner?.rates) : null;
    const financialTerms = input.financialTerms?.trim() || fromGrid || defaultFinancialTerms(input.kind);
    return {
      financialTerms,
      text: buildConventionText({
        kind: input.kind,
        reference: CONVENTION_REFERENCE_MARKER,
        issuedAt: new Date(),
        provider: partnershipProvider(),
        party: { name: input.partyName, country: input.partyCountry ?? "", representativeName: input.contactName, representativeRole: input.contactRole ?? "", email: input.contactEmail, city: partner?.city, legalRegistration: partner?.legalRegistration, taxId: partner?.taxId },
        terms: { financialTerms, termMonths: input.termMonths, noticeDays: input.noticeDays },
      }),
    };
  })),

  /** Aperçu PDF non signé du texte relu : pour l'imprimer ou le montrer au partenaire avant l'envoi. */
  adminPreviewPdf: publicProcedure.input(z.object({ sessionToken: z.string().min(32), kind: z.enum(CONVENTION_KINDS), partyName: z.string().trim().min(2).max(255), text: z.string().min(100).max(CONVENTION_TEXT_MAX) })).mutation(({ input }) => guarded("preview_pdf", async () => {
    await requireValidAdminSession(input.sessionToken);
    const text = input.text.trim().split(CONVENTION_REFERENCE_MARKER).join("PROJET");
    const pdf = await createPartnershipProtocolPdf({
      kind: "travel_agency", reference: "PROJET", partnerName: input.partyName, protocolText: text, fingerprint: protocolFingerprint(text),
      documentKind: `${shortTitle(input.kind)} — projet`, partyLabel: "Le Partenaire", effectNote: "Projet de texte, sans valeur tant qu'il n'est pas signé par les deux Parties.",
    });
    return { fileName: `projet-${fileStem(input.kind)}.pdf`, base64: pdf.toString("base64") };
  })),

  /** Émission : texte figé (référence insérée, empreinte SHA-256), lien personnel envoyé au signataire. */
  adminIssue: publicProcedure.input(issueInput).mutation(({ input }) => guarded("issue", async () => {
    const admin = await requireValidAdminSession(input.sessionToken);
    const problem = conventionIssueProblem({ text: input.text, contactEmail: input.contactEmail, contactName: input.contactName, partyName: input.partyName, termMonths: input.termMonths, noticeDays: input.noticeDays });
    if (problem) throw new TRPCError({ code: "BAD_REQUEST", message: problem });
    const db = await requireDb();
    if (input.sourceId) {
      const open = await findOpenConventionForSource(db, input.kind, input.sourceId);
      if (open) throw new TRPCError({ code: "CONFLICT", message: `Un document du même type est déjà ouvert pour cette organisation (${conventionReference(open.id, open.createdAt)} — ${CONVENTION_STATUS_LABELS[open.status]}). Annulez-le avant d'en envoyer un nouveau.` });
    }
    const token = randomBytes(32).toString("base64url");
    const expiresAt = new Date(Date.now() + CONVENTION_SIGNING_VALIDITY_DAYS * 24 * 3600 * 1000);
    const draft = input.text.trim();
    const id = await insertConvention(db, {
      kind: input.kind, sourceId: input.sourceId, partyName: input.partyName, partyCountry: input.partyCountry ?? null, contactName: input.contactName, contactRole: input.contactRole ?? null,
      contactEmail: input.contactEmail, termMonths: input.termMonths, noticeDays: input.noticeDays, conventionText: draft, fingerprint: protocolFingerprint(draft),
      signTokenHash: hashToken(token), signTokenExpiresAt: expiresAt, issuedBy: actorOf(admin),
    });
    if (!id) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "La convention n'a pas pu être enregistrée." });
    const created = await loadConvention(db, id);
    if (!created) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "La convention n'a pas pu être enregistrée." });
    const reference = conventionReference(id, created.createdAt);
    const finalText = draft.split(CONVENTION_REFERENCE_MARKER).join(reference);
    const fingerprint = protocolFingerprint(finalText);
    await setConventionText(db, id, finalText, fingerprint);
    await logConventionEvent(db, id, "issued", `Convention émise (${CONVENTION_KIND_LABELS[input.kind]}) pour ${input.partyName} ; lien de signature envoyé à ${input.contactEmail}. Empreinte ${fingerprint.slice(0, 12)}…`, actorOf(admin));
    // Établissement : la demande passe en « Convention en préparation » (jamais « Partenaire actif » : ce choix reste dans l'écran des demandes).
    if (input.kind === "university" && input.sourceId) {
      try {
        const [request] = await db.select({ status: universityPartnershipRequests.status }).from(universityPartnershipRequests).where(eq(universityPartnershipRequests.id, input.sourceId)).limit(1);
        if (request && ["submitted", "in_review"].includes(request.status)) {
          await db.update(universityPartnershipRequests).set({ status: "agreement_in_progress", reviewedAt: new Date(), reviewedBy: actorOf(admin) }).where(eq(universityPartnershipRequests.id, input.sourceId));
        }
      } catch (error) {
        logger.error("conventions.university_status_failed", { id }, error);
      }
    }
    const emailSent = await sendSigningEmail({ ...created, conventionText: finalText, fingerprint }, token);
    // Lien rendu à l'administrateur : si l'e-mail ne part pas, il peut le transmettre lui-même (comme pour les protocoles de partenariat).
    return { id, reference, emailSent, link: signingLink(token), expiresAt };
  })),

  adminList: publicProcedure.input(z.object({ sessionToken: z.string().min(32), status: z.enum(CONVENTION_STATUSES).optional() })).query(({ input }) => guarded("list", async () => {
    await requireValidAdminSession(input.sessionToken);
    const db = await requireDb();
    return (await listConventions(db, { status: input.status })).map(adminView);
  })),

  adminGet: publicProcedure.input(z.object({ sessionToken: z.string().min(32), id: z.number().int().positive() })).query(({ input }) => guarded("get", async () => {
    await requireValidAdminSession(input.sessionToken);
    const db = await requireDb();
    const row = await loadConvention(db, input.id);
    if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "Convention introuvable." });
    return { ...adminView(row), text: row.conventionText, fingerprint: row.fingerprint, events: await listConventionEvents(db, row.id) };
  })),

  /** Contresignature de 3M : la convention entre en vigueur ; l'exemplaire signé des deux parties est envoyé au partenaire. */
  adminCountersign: publicProcedure.input(z.object({ sessionToken: z.string().min(32), id: z.number().int().positive() })).mutation(({ input }) => guarded("countersign", async () => {
    const admin = await requireValidAdminSession(input.sessionToken);
    const db = await requireDb();
    const row = await loadConvention(db, input.id);
    if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "Convention introuvable." });
    if (row.status !== "partner_signed" || !row.partnerSignedAt) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Le partenaire doit d'abord avoir signé la convention." });
    const countersignedAt = new Date();
    const reference = conventionReference(row.id, row.createdAt);
    let png: Buffer | null = null;
    if (row.partnerSignatureKey) {
      try {
        const response = await fetch(await storageGetSignedUrl(row.partnerSignatureKey));
        if (response.ok) png = Buffer.from(await response.arrayBuffer());
      } catch (error) {
        logger.error("conventions.signature_png_unavailable", { id: row.id }, error);
      }
    }
    const pdf = await createPartnershipProtocolPdf({
      kind: "travel_agency", reference, partnerName: row.partyName, protocolText: row.conventionText, fingerprint: row.fingerprint,
      partnerSignature: { name: row.partnerSignatureName || row.contactName, signedAt: row.partnerSignedAt, ipAddress: row.partnerSignatureIp, pngBytes: png },
      countersignature: { name: actorOf(admin), signedAt: countersignedAt },
      documentKind: shortTitle(row.kind), partyLabel: "Le Partenaire", effectNote: effectNote(row.kind),
    });
    const stored = await storagePut(`conventions/${row.id}/convention-signee-finale.pdf`, pdf, "application/pdf");
    const updated = await updateConventionIfStatus(db, row.id, "partner_signed", { status: "active", countersignedAt, countersignedBy: actorOf(admin), finalPdfKey: stored.key, signTokenHash: null });
    if (!updated) throw new TRPCError({ code: "CONFLICT", message: "Cette convention vient d'être modifiée : actualisez la page." });
    await logConventionEvent(db, row.id, "active", `Contresignée par ${actorOf(admin)} : convention en vigueur pour ${row.termMonths} mois.`, actorOf(admin));
    const emailSent = await trySend("convention_active", row.id, {
      to: row.contactEmail,
      subject: `Votre ${words(row.kind).full2} avec 3M est en vigueur — ${reference}`,
      html: emailShell([
        `Bonjour ${esc(row.contactName)},`,
        `3M a contresigné ${words(row.kind).the} <strong>${esc(reference)}</strong> : ${words(row.kind).it} est en vigueur à compter d'aujourd'hui. L'exemplaire signé par les deux parties est joint à ce message ; conservez-le.`,
        "Votre interlocuteur reste l'équipe 3M : écrivez à hello@3mtravelagency.com pour toute question.",
      ]),
      attachments: [{ filename: `${fileStem(row.kind)}-${reference}-signee.pdf`, content: pdf, contentType: "application/pdf" }],
    });
    return { ok: true as const, emailSent };
  })),

  /** Annulation avant contresignature (motif conservé) : le lien de signature est désactivé. */
  adminCancel: publicProcedure.input(z.object({ sessionToken: z.string().min(32), id: z.number().int().positive(), reason: z.string().trim().min(CONVENTION_CANCEL_REASON_MIN).max(500) })).mutation(({ input }) => guarded("cancel", async () => {
    const admin = await requireValidAdminSession(input.sessionToken);
    const db = await requireDb();
    const row = await loadConvention(db, input.id);
    if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "Convention introuvable." });
    if (row.status !== "issued" && row.status !== "partner_signed") throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Seule une convention non encore contresignée peut être annulée. Une convention en vigueur se résilie par écrit selon son article sur la durée et la résiliation." });
    const updated = await updateConventionIfStatus(db, row.id, row.status, { status: "cancelled", cancelledAt: new Date(), cancelReason: input.reason, signTokenHash: null, signTokenExpiresAt: null });
    if (!updated) throw new TRPCError({ code: "CONFLICT", message: "Cette convention vient d'être modifiée : actualisez la page." });
    await logConventionEvent(db, row.id, "cancelled", `Annulée : ${input.reason}`, actorOf(admin));
    return { ok: true as const };
  })),

  /** Nouveau lien (perdu ou expiré), sans changer le texte. */
  adminResendLink: publicProcedure.input(z.object({ sessionToken: z.string().min(32), id: z.number().int().positive() })).mutation(({ input }) => guarded("resend", async () => {
    const admin = await requireValidAdminSession(input.sessionToken);
    const db = await requireDb();
    const row = await loadConvention(db, input.id);
    if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "Convention introuvable." });
    if (row.status !== "issued") throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Aucune signature n'est attendue sur cette convention." });
    const token = randomBytes(32).toString("base64url");
    const expiresAt = new Date(Date.now() + CONVENTION_SIGNING_VALIDITY_DAYS * 24 * 3600 * 1000);
    await updateConventionIfStatus(db, row.id, "issued", { signTokenHash: hashToken(token), signTokenExpiresAt: expiresAt });
    const emailSent = await sendSigningEmail(row, token, true);
    await logConventionEvent(db, row.id, "link_resent", emailSent ? `Nouveau lien de signature envoyé à ${row.contactEmail}.` : `Nouveau lien de signature créé ; l'e-mail à ${row.contactEmail} n'est pas parti (lien à transmettre par l'équipe).`, actorOf(admin));
    // Un lien renvoyé à la main compte comme une relance : pas de relance automatique juste après.
    await insertPartnerLog(db, { item: { key: `convention:${row.id}`, kind: "convention", partnerName: row.partyName, contactEmail: row.contactEmail }, entry: "relance", status: emailSent ? "sent" : "failed", note: "Lien de signature renvoyé", actor: actorOf(admin) }).catch((error) => logger.error("conventions.relance_log_failed", { id: row.id }, error));
    return { ok: true as const, emailSent, link: signingLink(token), expiresAt };
  })),

  /** Lien temporaire vers l'exemplaire signé (final si contresigné, sinon signé par le partenaire). */
  adminPdfUrl: publicProcedure.input(z.object({ sessionToken: z.string().min(32), id: z.number().int().positive() })).query(({ input }) => guarded("pdf", async () => {
    await requireValidAdminSession(input.sessionToken);
    const db = await requireDb();
    const row = await loadConvention(db, input.id);
    const key = row?.finalPdfKey || row?.partnerSignedPdfKey;
    if (!key) throw new TRPCError({ code: "NOT_FOUND", message: "Aucun exemplaire signé n'est disponible pour cette convention." });
    return { url: await storageGetSignedUrl(key), final: Boolean(row?.finalPdfKey) };
  })),

  /** Lecture par lien personnel (page publique /conventions/signature). */
  getForSigning: publicProcedure.input(z.object({ token: z.string().min(20).max(200) })).query(({ ctx, input }) => guarded("get_for_signing", async () => {
    assertSigningRate(ctx);
    const db = await requireDb();
    const row = await loadConventionByToken(db, hashToken(input.token));
    if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "Ce lien n'est pas valide. Demandez-en un nouveau à 3M." });
    const state = conventionSigningState(row);
    return {
      state,
      kind: row.kind,
      reference: conventionReference(row.id, row.createdAt),
      title: CONVENTION_TITLES[row.kind],
      partyName: row.partyName,
      contactName: row.contactName,
      termMonths: row.termMonths,
      noticeDays: row.noticeDays,
      text: state === "ready" || state === "signed" ? row.conventionText : null,
      expiresAt: row.signTokenExpiresAt,
    };
  })),

  /** Signature électronique : nom saisi, trois déclarations cochées, signature manuscrite facultative. */
  sign: publicProcedure.input(z.object({
    token: z.string().min(20).max(200),
    signatureName: z.string().trim().min(3).max(255),
    declarations: z.array(z.boolean()).length(3),
    signaturePng: z.string().max(600_000).optional(),
  })).mutation(({ ctx, input }) => guarded("sign", async () => {
    assertSigningRate(ctx);
    if (!input.declarations.every(Boolean)) throw new TRPCError({ code: "BAD_REQUEST", message: "Cochez les trois déclarations pour signer." });
    const db = await requireDb();
    const row = await loadConventionByToken(db, hashToken(input.token));
    if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "Ce lien n'est pas valide. Demandez-en un nouveau à 3M." });
    const state = conventionSigningState(row);
    if (state === "signed") throw new TRPCError({ code: "CONFLICT", message: `${words(row.kind).This} a déjà été signé${words(row.kind).e}.` });
    if (state === "expired") throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Ce lien a expiré. Demandez-en un nouveau à 3M." });
    if (state !== "ready") throw new TRPCError({ code: "PRECONDITION_FAILED", message: `${words(row.kind).This} n'est plus disponible à la signature.` });
    // Garde-fou d'intégrité : le texte lu est celui dont l'empreinte a été enregistrée à l'émission.
    if (protocolFingerprint(row.conventionText) !== row.fingerprint) {
      logger.error("conventions.fingerprint_mismatch", { id: row.id });
      throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Le texte de la convention ne peut pas être vérifié. 3M a été prévenue." });
    }
    const signedAt = new Date();
    const ip = clientKeyOf(ctx?.req as never)?.slice(0, 64) ?? null;
    const png = dataUrlToPng(input.signaturePng);
    const reference = conventionReference(row.id, row.createdAt);
    const pdf = await createPartnershipProtocolPdf({
      kind: "travel_agency", reference, partnerName: row.partyName, protocolText: row.conventionText, fingerprint: row.fingerprint,
      partnerSignature: { name: input.signatureName, signedAt, ipAddress: ip, pngBytes: png },
      documentKind: shortTitle(row.kind), partyLabel: "Le Partenaire", effectNote: effectNote(row.kind),
    });
    const storedPdf = await storagePut(`conventions/${row.id}/convention-signee-partenaire.pdf`, pdf, "application/pdf");
    const storedPng = png ? await storagePut(`conventions/${row.id}/signature-partenaire.png`, png, "image/png") : null;
    const updated = await updateConventionIfStatus(db, row.id, "issued", {
      status: "partner_signed", partnerSignedAt: signedAt, partnerSignatureName: input.signatureName, partnerSignatureIp: ip,
      partnerSignatureKey: storedPng?.key ?? null, partnerSignedPdfKey: storedPdf.key,
    });
    if (!updated) throw new TRPCError({ code: "CONFLICT", message: "Cette convention vient d'être signée." });
    await logConventionEvent(db, row.id, "partner_signed", `Signée par ${input.signatureName}${ip ? ` (IP ${ip})` : ""}. Empreinte ${row.fingerprint.slice(0, 12)}…`, row.contactEmail);
    const emailSent = await trySend("convention_signed", row.id, {
      to: row.contactEmail,
      subject: `Votre ${words(row.kind).full2} signé${words(row.kind).e} — ${reference}`,
      html: emailShell([
        `Bonjour ${esc(row.contactName)},`,
        `Nous avons bien enregistré votre signature sur ${words(row.kind).the} <strong>${esc(reference)}</strong>. Vous en trouverez l'exemplaire signé en pièce jointe.`,
        `${words(row.kind).The} produit ses effets à la contresignature de 3M ; vous recevrez alors l'exemplaire signé par les deux parties.`,
      ]),
      attachments: [{ filename: `${fileStem(row.kind)}-${reference}-signee-partenaire.pdf`, content: pdf, contentType: "application/pdf" }],
    });
    await notifyAdmins({
      type: "new_contact_message",
      title: `${shortTitle(row.kind).replace(" (admission)", "")} signé${words(row.kind).e} : à contresigner`,
      message: `${reference} — ${row.partyName} a signé. Contresignature de 3M requise.${emailSent ? "" : " L’e-mail avec l’exemplaire signé n’est pas parti : transmettez-le au partenaire."}`,
      relatedId: `convention-${row.id}`,
      targetAdminType: "accompagnement",
    });
    return { ok: true as const, reference, emailSent };
  })),
});
