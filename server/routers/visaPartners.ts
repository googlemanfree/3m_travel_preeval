/**
 * Partenaires « assistance visa » : l'équipe tient les fiches, traite les dossiers confiés et facture ; le partenaire travaille
 * depuis une page privée ouverte par un lien personnel. Règles : shared/visaPartners.ts.
 */
import { randomBytes } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { formatXaf } from "../../shared/openingFee";
import {
  computeInvoiceTotals, dossierPrice, dossierTransitionProblem, INVOICE_STATE_LABELS, invoiceNumber, invoiceState, isBillable, missingStarterDocuments, PAYMENT_METHODS, RATE_LIMITS, rateGridProblem,
  sniffUploadMime, statusAfterPartnerReply, VISA_DOCUMENT_LABELS, VISA_DOCUMENT_STATUS_LABELS, VISA_DOCUMENT_TYPES, VISA_DOSSIER_STATUS_LABELS, VISA_DOSSIER_STATUSES, VISA_PARTNER_LINK_DAYS, VISA_PARTNER_ROUTE,
  VISA_SERVICE_LABELS, VISA_SERVICES, VISA_UPLOAD, visaDossierReference, visaPartnerReference,
  type InvoiceLine, type InvoicePaymentMethod, type VisaDocumentStatus, type VisaRateGrid,
} from "../../shared/visaPartners";
import { clientKeyOf, createFixedWindowLimiter } from "../_core/publicRateLimit";
import { logger } from "../_core/logger";
import { publicProcedure, router } from "../_core/trpc";
import { createVisaInvoicePdf } from "../services/visaPartnerInvoicePdf";
import {
  cancelVisaInvoice, DossiersNoLongerBillable, insertVisaDocument, insertVisaDossier, insertVisaInvoice, listDossierEvents, listInvoicePayments, listVisaDocuments, listVisaDossiers, listVisaInvoices, listVisaPartners,
  loadVisaDocument, loadVisaDossier, loadVisaInvoice, loadVisaPartner, loadVisaPartnerByEmail, loadVisaPartnerByToken, logVisaPartnerEvent, readRateGrid, recordInvoicePayment, reviewVisaDocument, saveRateGrid,
  saveVisaPartner, setInvoicePdf, setVisaPartnerAccess, touchVisaPartner, updateDossierIfStatus, voidInvoicePayment,
  type Db, type InvoiceBuyer, type VisaDocumentRow, type VisaDossierRow, type VisaInvoiceRow, type VisaPartnerRow,
} from "../services/visaPartnerStore";
import { storageGetSignedUrl, storagePut } from "../storage";
import { requireValidAdminSession } from "./adminAuth";
import { notifyAdmins } from "./adminNotifications";
import { adminActor, emailShell, esc, guarded, requireDb, trySend } from "./partnership";
import { loadInstructions } from "./paymentInstructions";
import { hashToken } from "./placementPortal";

const SITE_URL = (process.env.SITE_URL || "https://www.3mtravelagency.com").replace(/\/$/, "");
const DAY_MS = 86_400_000;
const session = z.string().min(32).max(512);
const id = z.number().int().positive();
const text = (max: number, min = 0) => z.string().trim().min(min).max(max);
const optional = (max: number) => z.string().trim().max(max).nullish().transform((value) => value || null);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date attendue au format AAAA-MM-JJ.").refine((value) => !Number.isNaN(Date.parse(value)), "Date invalide.");
const notFound = (message: string) => new TRPCError({ code: "NOT_FOUND", message });
const refuse = (message: string) => new TRPCError({ code: "PRECONDITION_FAILED", message });
const changed = () => new TRPCError({ code: "CONFLICT", message: "Ce dossier vient d'être modifié : actualisez la page." });

const partnerInput = z.object({
  name: text(255, 2), country: text(120, 2), city: optional(120), address: optional(400), legalRegistration: optional(120), taxId: optional(120), contactName: text(255, 2), contactRole: optional(160),
  email: z.string().trim().toLowerCase().email().max(320), phone: optional(60), rates: z.record(z.string(), z.number()).default({}), status: z.enum(["active", "suspended"]).default("active"),
});
const dossierInput = z.object({
  partnerRef: optional(80), candidateName: text(255, 3), nationality: optional(120), destination: text(120, 2), service: z.enum(VISA_SERVICES), urgent: z.boolean().default(false),
  travelDate: day.nullish().transform((value) => value || null), instructions: optional(3000),
});
const fileInput = z.object({ documentType: z.enum(VISA_DOCUMENT_TYPES), fileName: text(255, 1), base64: z.string().min(8).max(Math.ceil((VISA_UPLOAD.maxBytes * 4) / 3) + 16) });
const gridInput = z.object({
  prices: z.object(Object.fromEntries(VISA_SERVICES.map((service) => [service, z.number().int()])) as Record<(typeof VISA_SERVICES)[number], z.ZodNumber>),
  urgentBps: z.number().int(), tiers: z.array(z.object({ minDossiers: z.number().int(), discountBps: z.number().int() })).max(6), vatBps: z.number().int().nullable(), paymentTermsDays: z.number().int(),
});
const invoiceInput = z.object({
  sessionToken: session, partnerId: id, dossierIds: z.array(id).max(200).transform((values) => Array.from(new Set(values))),
  extras: z.array(z.object({ label: text(200, 3), amountXaf: z.number().int().min(100).max(RATE_LIMITS.price.max) })).max(20).default([]), note: optional(500),
});

// ───────────────────────────── Vues ─────────────────────────────

const documentView = (row: VisaDocumentRow, downloadable: boolean) => ({
  id: row.id, direction: row.direction, documentType: row.documentType, typeLabel: VISA_DOCUMENT_LABELS[row.documentType] ?? "Document", fileName: row.fileName, sizeBytes: row.sizeBytes,
  status: row.status, statusLabel: VISA_DOCUMENT_STATUS_LABELS[row.status] ?? row.status, comment: row.comment, createdAt: row.createdAt, downloadable,
});
function dossierView(row: VisaDossierRow, documents: VisaDocumentRow[], forPartner: boolean) {
  const own = documents.filter((item) => item.dossierId === row.id);
  return {
    id: row.id, reference: visaDossierReference(row.id, row.createdAt), partnerId: row.partnerId, partnerRef: row.partnerRef, candidateName: row.candidateName, nationality: row.nationality, destination: row.destination,
    service: row.service, serviceLabel: VISA_SERVICE_LABELS[row.service], urgent: row.urgent, travelDate: row.travelDate, instructions: row.instructions, status: row.status, statusLabel: VISA_DOSSIER_STATUS_LABELS[row.status],
    noteToPartner: row.noteToPartner, partnerReply: row.partnerReply, priceXaf: row.priceXaf, invoiceId: row.invoiceId, createdAt: row.createdAt, acceptedAt: row.acceptedAt, deliveredAt: row.deliveredAt, updatedAt: row.updatedAt,
    missing: missingStarterDocuments(row.service, own.filter((item) => item.direction === "from_partner")).map((type) => VISA_DOCUMENT_LABELS[type]),
    // Le partenaire récupère ce que 3M lui remet, jamais les pièces d'identité déjà déposées : un lien égaré n'expose pas les passeports.
    documents: own.map((item) => documentView(item, !forPartner || item.direction === "to_partner")),
    ...(forPartner ? {} : { assignedTo: row.assignedTo }),
  };
}
const invoiceView = (row: VisaInvoiceRow) => {
  const state = invoiceState(row);
  return { id: row.id, partnerId: row.partnerId, number: row.number, issuedAt: row.issuedAt, dueAt: row.dueAt, dossiers: row.totals.dossiers, totalXaf: row.totalXaf, paidXaf: row.paidXaf, balanceXaf: state === "cancelled" ? 0 : Math.max(0, row.totalXaf - row.paidXaf), state, stateLabel: INVOICE_STATE_LABELS[state], cancelReason: row.cancelReason, buyerName: row.buyer.name };
};

const partnerLink = (token: string) => `${SITE_URL}${VISA_PARTNER_ROUTE}?token=${encodeURIComponent(token)}`;
const partnerMail = (partner: VisaPartnerRow, label: string, subject: string, paragraphs: string[], cta?: { label: string; url: string }, attachments?: Array<{ filename: string; content: Buffer; contentType?: string }>) =>
  trySend(label, partner.id, { to: partner.email, subject, html: emailShell([`Bonjour ${esc(partner.contactName)},`, ...paragraphs], cta), attachments });

async function storeFile(db: Db, dossier: VisaDossierRow, file: z.infer<typeof fileInput>, direction: "from_partner" | "to_partner"): Promise<string> {
  const bytes = Buffer.from(file.base64, "base64");
  if (bytes.length === 0 || bytes.length > VISA_UPLOAD.maxBytes) throw new TRPCError({ code: "BAD_REQUEST", message: "Fichier vide ou trop lourd (10 Mo au plus)." });
  const mimeType = sniffUploadMime(bytes);
  if (!mimeType) throw new TRPCError({ code: "BAD_REQUEST", message: "Format non accepté : envoyez un PDF, un JPG ou un PNG." });
  const existing = (await listVisaDocuments(db, [dossier.id])).filter((item) => item.direction === direction);
  if (existing.length >= VISA_UPLOAD.maxPerDossier) throw refuse(`Ce dossier contient déjà ${VISA_UPLOAD.maxPerDossier} fichiers : regroupez vos pièces dans un même PDF.`);
  const extension = mimeType === "application/pdf" ? "pdf" : mimeType === "image/png" ? "png" : "jpg";
  const stored = await storagePut(`visa-partners/${dossier.partnerId}/${dossier.id}/${randomBytes(12).toString("hex")}.${extension}`, bytes, mimeType);
  await insertVisaDocument(db, { dossierId: dossier.id, direction, documentType: file.documentType, fileName: file.fileName, mimeType, sizeBytes: bytes.length, storageKey: stored.key, status: "received" });
  return VISA_DOCUMENT_LABELS[file.documentType];
}

/** Lignes et totaux d'une facture, relus en base : le navigateur ne fournit que les dossiers choisis et les frais avancés. */
async function prepareInvoice(db: Db, input: z.infer<typeof invoiceInput>) {
  const partner = await loadVisaPartner(db, input.partnerId);
  if (!partner) throw notFound("Partenaire introuvable.");
  const { grid, validatedAt } = await readRateGrid(db);
  if (!validatedAt || grid.vatBps === null) throw refuse("Validez d'abord la grille tarifaire et le régime de TVA : aucune facture ne peut être émise avant.");
  if (input.dossierIds.length + input.extras.length === 0) throw new TRPCError({ code: "BAD_REQUEST", message: "Choisissez au moins un dossier à facturer." });
  const byId = new Map((await listVisaDossiers(db, partner.id)).map((dossier) => [dossier.id, dossier]));
  const dossiers = input.dossierIds.map((dossierId) => byId.get(dossierId));
  if (dossiers.some((dossier) => !dossier || !isBillable(dossier))) throw new TRPCError({ code: "CONFLICT", message: "Un des dossiers n'est plus facturable (déjà facturé ou pas encore pris en charge) : actualisez la page." });
  const lines: InvoiceLine[] = [
    ...(dossiers as VisaDossierRow[]).map((dossier): InvoiceLine => ({
      kind: "dossier", dossierId: dossier.id, label: `${VISA_SERVICE_LABELS[dossier.service]} : ${dossier.destination}`,
      detail: [visaDossierReference(dossier.id, dossier.createdAt), dossier.candidateName, dossier.partnerRef ? `votre réf. ${dossier.partnerRef}` : "", dossier.urgent ? "traitement urgent" : ""].filter(Boolean).join(" · "), amountXaf: dossier.priceXaf ?? 0,
    })),
    ...input.extras.map((extra): InvoiceLine => ({ kind: "extra", dossierId: null, label: extra.label, detail: "Frais avancés pour votre compte", amountXaf: extra.amountXaf })),
  ];
  const buyer: InvoiceBuyer = { name: partner.name, address: [partner.address, partner.city, partner.country].filter(Boolean).join(", "), legalRegistration: partner.legalRegistration, taxId: partner.taxId, contactName: partner.contactName, email: partner.email };
  const issuedAt = new Date();
  return { partner, lines, buyer, totals: computeInvoiceTotals(lines, { tiers: grid.tiers, vatBps: grid.vatBps }), issuedAt, dueAt: new Date(issuedAt.getTime() + grid.paymentTermsDays * DAY_MS), note: input.note };
}

/** Le PDF émis est conservé ; s'il manque (stockage indisponible à l'émission), il est refait à l'identique depuis la facture figée. */
async function invoicePdfUrl(db: Db, row: VisaInvoiceRow): Promise<string> {
  let key = row.pdfKey;
  if (!key) {
    const pdf = await createVisaInvoicePdf({ ...row, instructions: await loadInstructions() });
    key = (await storagePut(`visa-partners/${row.partnerId}/factures/${row.number}.pdf`, pdf, "application/pdf")).key;
    await setInvoicePdf(db, row.id, key);
  }
  return storageGetSignedUrl(key);
}

// ───────────────────────────── Accès du partenaire ─────────────────────────────

const readLimiter = createFixedWindowLimiter({ limit: 240, windowMs: 10 * 60_000 });
const writeLimiter = createFixedWindowLimiter({ limit: 90, windowMs: 10 * 60_000 });
async function partnerFromToken(ctx: { req?: unknown }, token: string, write: boolean): Promise<{ db: Db; partner: VisaPartnerRow }> {
  const key = clientKeyOf(ctx?.req as never);
  if (key !== null && !(write ? writeLimiter : readLimiter).check(key).allowed) throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Trop de demandes. Réessayez dans quelques minutes." });
  const db = await requireDb();
  const partner = await loadVisaPartnerByToken(db, hashToken(token));
  if (!partner || !partner.accessTokenExpiresAt || partner.accessTokenExpiresAt.getTime() < Date.now()) throw new TRPCError({ code: "UNAUTHORIZED", message: "Ce lien n'est plus valable. Demandez-en un nouveau à votre contact chez 3M." });
  if (write && partner.status !== "active") throw new TRPCError({ code: "FORBIDDEN", message: "Votre accès est suspendu : vous pouvez consulter vos dossiers, mais pas en envoyer. Contactez 3M." });
  return { db, partner };
}
async function ownDossier(db: Db, partner: VisaPartnerRow, dossierId: number): Promise<VisaDossierRow> {
  const dossier = await loadVisaDossier(db, dossierId);
  if (!dossier || dossier.partnerId !== partner.id) throw notFound("Dossier introuvable.");
  return dossier;
}
const token = z.string().min(20).max(200);
const tellTeam = (partner: VisaPartnerRow, dossierId: number, title: string, message: string, type: "new_contact_message" | "new_document" = "new_contact_message") =>
  notifyAdmins({ type, title: title.slice(0, 255), message: `${partner.name} : ${message}`.slice(0, 1000), relatedId: `visa_dossier-${dossierId}`, targetAdminType: "procedures" });

export const visaPartnersRouter = router({
  // ───────── Équipe ─────────
  adminOverview: publicProcedure.input(z.object({ sessionToken: session })).query(({ input }) => guarded("visa_overview", async () => {
    await requireValidAdminSession(input.sessionToken);
    const db = await requireDb();
    const [partners, dossiers, invoices, rate] = await Promise.all([listVisaPartners(db), listVisaDossiers(db), listVisaInvoices(db), readRateGrid(db)]);
    const documents = await listVisaDocuments(db, dossiers.map((dossier) => dossier.id));
    const invoiceViews = invoices.map(invoiceView);
    return {
      rate,
      partners: partners.map((partner) => ({
        ...partner, reference: visaPartnerReference(partner.id, partner.createdAt), accessOpen: partner.hasAccess && Boolean(partner.accessTokenExpiresAt && partner.accessTokenExpiresAt.getTime() > Date.now()),
        openDossiers: dossiers.filter((dossier) => dossier.partnerId === partner.id && !["closed", "declined"].includes(dossier.status)).length,
        toInvoiceXaf: dossiers.filter((dossier) => dossier.partnerId === partner.id && isBillable(dossier)).reduce((sum, dossier) => sum + (dossier.priceXaf ?? 0), 0),
        balanceXaf: invoiceViews.filter((invoice) => invoice.partnerId === partner.id).reduce((sum, invoice) => sum + invoice.balanceXaf, 0),
      })),
      dossiers: dossiers.map((dossier) => ({ ...dossierView(dossier, documents, false), billable: isBillable(dossier), proposedPriceXaf: dossierPrice(rate.grid, partners.find((partner) => partner.id === dossier.partnerId)?.rates ?? {}, dossier.service, dossier.urgent) })),
      invoices: invoiceViews,
    };
  })),

  adminSaveRateGrid: publicProcedure.input(z.object({ sessionToken: session, grid: gridInput })).mutation(({ input }) => guarded("visa_rates", async () => {
    const admin = await requireValidAdminSession(input.sessionToken);
    const problem = rateGridProblem(input.grid as VisaRateGrid);
    if (problem) throw new TRPCError({ code: "BAD_REQUEST", message: problem });
    await saveRateGrid(await requireDb(), input.grid as VisaRateGrid, adminActor(admin));
    return { ok: true };
  })),

  adminSavePartner: publicProcedure.input(z.object({ sessionToken: session, id: id.nullable(), partner: partnerInput })).mutation(({ input }) => guarded("visa_partner_save", async () => {
    const admin = await requireValidAdminSession(input.sessionToken);
    const db = await requireDb();
    const clash = await loadVisaPartnerByEmail(db, input.partner.email);
    if (clash && clash.id !== input.id) throw new TRPCError({ code: "CONFLICT", message: `Cette adresse e-mail est déjà celle du partenaire ${clash.name}.` });
    if (input.id && !(await loadVisaPartner(db, input.id))) throw notFound("Partenaire introuvable.");
    const partnerId = await saveVisaPartner(db, input.id, input.partner, adminActor(admin));
    await logVisaPartnerEvent(db, { partnerId, kind: input.id ? "partner_updated" : "partner_created", summary: input.id ? "Fiche partenaire modifiée." : "Fiche partenaire créée.", actor: adminActor(admin) });
    return { id: partnerId };
  })),

  /** Crée un nouveau lien (le précédent cesse de fonctionner) et l'envoie par e-mail ; il est aussi rendu à l'équipe pour WhatsApp. */
  adminSendAccess: publicProcedure.input(z.object({ sessionToken: session, partnerId: id })).mutation(({ input }) => guarded("visa_partner_access", async () => {
    const admin = await requireValidAdminSession(input.sessionToken);
    const db = await requireDb();
    const partner = await loadVisaPartner(db, input.partnerId);
    if (!partner) throw notFound("Partenaire introuvable.");
    if (partner.status !== "active") throw refuse("Ce partenaire est suspendu : réactivez-le avant de lui ouvrir un accès.");
    const raw = randomBytes(32).toString("base64url");
    await setVisaPartnerAccess(db, partner.id, { tokenHash: hashToken(raw), expiresAt: new Date(Date.now() + VISA_PARTNER_LINK_DAYS * DAY_MS) });
    const link = partnerLink(raw);
    const emailSent = await partnerMail(partner, "visa_partner_access", "Votre espace partenaire 3M : confiez vos dossiers visa en ligne", [
      `Votre espace partenaire est ouvert pour <strong>${esc(partner.name)}</strong>. Vous y déposez les dossiers de vos clients, vous suivez leur traitement et vous retrouvez les documents remis par 3M ainsi que vos factures.`,
      `Ce lien est personnel et valable ${VISA_PARTNER_LINK_DAYS} jours : ne le transférez pas, il donne accès à vos dossiers.`,
    ], { label: "Ouvrir mon espace partenaire", url: link });
    await logVisaPartnerEvent(db, { partnerId: partner.id, kind: "access_sent", summary: emailSent ? `Lien d'accès envoyé à ${partner.email}.` : "Lien d'accès créé ; l'e-mail n'est pas parti.", actor: adminActor(admin) });
    return { partnerId: partner.id, link, emailSent };
  })),
  adminRevokeAccess: publicProcedure.input(z.object({ sessionToken: session, partnerId: id })).mutation(({ input }) => guarded("visa_partner_revoke", async () => {
    const admin = await requireValidAdminSession(input.sessionToken);
    const db = await requireDb();
    await setVisaPartnerAccess(db, input.partnerId, null);
    await logVisaPartnerEvent(db, { partnerId: input.partnerId, kind: "access_revoked", summary: "Lien d'accès fermé.", actor: adminActor(admin) });
    return { ok: true };
  })),

  /** Dossier reçu par WhatsApp, e-mail ou à l'agence : l'équipe le saisit pour le partenaire. */
  adminCreateDossier: publicProcedure.input(z.object({ sessionToken: session, partnerId: id, dossier: dossierInput })).mutation(({ input }) => guarded("visa_dossier_create", async () => {
    const admin = await requireValidAdminSession(input.sessionToken);
    const db = await requireDb();
    const partner = await loadVisaPartner(db, input.partnerId);
    if (!partner || partner.status !== "active") throw refuse("Choisissez un partenaire actif.");
    const dossierId = await insertVisaDossier(db, partner.id, input.dossier, adminActor(admin));
    await logVisaPartnerEvent(db, { partnerId: partner.id, dossierId, kind: "created", summary: "Dossier saisi par l'équipe.", actor: adminActor(admin) });
    return { id: dossierId };
  })),

  adminDossierEvents: publicProcedure.input(z.object({ sessionToken: session, dossierId: id })).query(({ input }) => guarded("visa_dossier_events", async () => {
    await requireValidAdminSession(input.sessionToken);
    return listDossierEvents(await requireDb(), input.dossierId);
  })),

  /** Prise en charge, complément demandé, remise, clôture ou refus. Le prix est figé à la première prise en charge. */
  adminSetDossierStatus: publicProcedure
    .input(z.object({ sessionToken: session, dossierId: id, from: z.enum(VISA_DOSSIER_STATUSES), to: z.enum(VISA_DOSSIER_STATUSES), note: z.string().trim().max(3000).default(""), priceXaf: z.number().int().min(RATE_LIMITS.price.min).max(RATE_LIMITS.price.max).nullish() }))
    .mutation(({ input }) => guarded("visa_dossier_status", async () => {
      const admin = await requireValidAdminSession(input.sessionToken);
      const db = await requireDb();
      const dossier = await loadVisaDossier(db, input.dossierId);
      const partner = dossier ? await loadVisaPartner(db, dossier.partnerId) : null;
      if (!dossier || !partner) throw notFound("Dossier introuvable.");
      if (dossier.status !== input.from) throw changed();
      const deliveredFiles = (await listVisaDocuments(db, [dossier.id])).filter((item) => item.direction === "to_partner").length;
      const problem = dossierTransitionProblem(dossier.status, input.to, { priced: dossier.priceXaf !== null, invoiced: dossier.invoiceId !== null, note: input.note, deliveredFiles });
      if (problem) throw refuse(problem);
      let price: number | undefined;
      if (input.to === "in_progress" && dossier.priceXaf === null) {
        const { grid, validatedAt } = await readRateGrid(db);
        if (!validatedAt) throw refuse("Validez d'abord la grille tarifaire : le prix du dossier est figé à sa prise en charge.");
        price = input.priceXaf ?? dossierPrice(grid, partner.rates, dossier.service, dossier.urgent);
      }
      const now = new Date();
      const saved = await updateDossierIfStatus(db, dossier.id, dossier.status, {
        status: input.to, noteToPartner: input.note || null, assignedTo: dossier.assignedTo ?? adminActor(admin),
        ...(price !== undefined ? { priceXaf: price, acceptedAt: now } : {}), ...(input.to === "delivered" ? { deliveredAt: now } : {}),
      });
      if (!saved) throw changed();
      const label = VISA_DOSSIER_STATUS_LABELS[input.to];
      const reference = visaDossierReference(dossier.id, dossier.createdAt);
      await logVisaPartnerEvent(db, { partnerId: partner.id, dossierId: dossier.id, kind: input.to, summary: `${label}${price !== undefined ? ` (prix figé : ${formatXaf(price)})` : ""}${input.note ? ` : ${input.note}` : ""}`, actor: adminActor(admin) });
      if (input.to === "closed") return { emailSent: null, priceXaf: dossier.priceXaf };
      const emailSent = await partnerMail(partner, `visa_dossier_${input.to}`, `Dossier ${reference} : ${label.toLowerCase()}`, [
        `Le dossier <strong>${esc(reference)}</strong>${dossier.partnerRef ? ` (votre référence ${esc(dossier.partnerRef)})` : ""} est maintenant : <strong>${esc(label)}</strong>.`,
        ...(price !== undefined ? [`Prix hors taxes de la prestation : <strong>${esc(formatXaf(price))}</strong>, hors remise de volume appliquée sur la facture.`] : []),
        ...(input.note ? [`Message de 3M : ${esc(input.note).replace(/\n/g, "<br>")}`] : []),
        "Retrouvez le détail dans votre espace partenaire, avec le lien personnel que 3M vous a envoyé.",
      ]);
      return { emailSent, priceXaf: price ?? dossier.priceXaf };
    })),

  adminUploadDeliverable: publicProcedure.input(z.object({ sessionToken: session, dossierId: id, file: fileInput })).mutation(({ input }) => guarded("visa_deliverable", async () => {
    const admin = await requireValidAdminSession(input.sessionToken);
    const db = await requireDb();
    const dossier = await loadVisaDossier(db, input.dossierId);
    if (!dossier) throw notFound("Dossier introuvable.");
    if (!["in_progress", "needs_info", "delivered"].includes(dossier.status)) throw refuse("Prenez d'abord le dossier en charge avant de remettre un document au partenaire.");
    await storeFile(db, dossier, input.file, "to_partner");
    await logVisaPartnerEvent(db, { partnerId: dossier.partnerId, dossierId: dossier.id, kind: "deliverable", summary: `Document remis au partenaire : ${input.file.fileName}`, actor: adminActor(admin) });
    return { ok: true };
  })),

  adminReviewDocument: publicProcedure.input(z.object({ sessionToken: session, documentId: id, status: z.enum(["accepted", "to_fix"]), comment: optional(500) })).mutation(({ input }) => guarded("visa_document_review", async () => {
    const admin = await requireValidAdminSession(input.sessionToken);
    const db = await requireDb();
    const document = await loadVisaDocument(db, input.documentId);
    const dossier = document ? await loadVisaDossier(db, document.dossierId) : null;
    if (!document || !dossier || document.direction !== "from_partner") throw notFound("Pièce introuvable.");
    if (input.status === "to_fix" && (input.comment ?? "").length < 5) throw new TRPCError({ code: "BAD_REQUEST", message: "Dites au partenaire ce qu'il faut corriger." });
    await reviewVisaDocument(db, document.id, input.status as VisaDocumentStatus, input.status === "to_fix" ? input.comment : null);
    await logVisaPartnerEvent(db, { partnerId: dossier.partnerId, dossierId: dossier.id, kind: "document_review", summary: `${VISA_DOCUMENT_LABELS[document.documentType]} : ${VISA_DOCUMENT_STATUS_LABELS[input.status].toLowerCase()}${input.comment ? ` (${input.comment})` : ""}`, actor: adminActor(admin) });
    return { ok: true };
  })),
  adminDocumentUrl: publicProcedure.input(z.object({ sessionToken: session, documentId: id })).query(({ input }) => guarded("visa_document_url", async () => {
    await requireValidAdminSession(input.sessionToken);
    const document = await loadVisaDocument(await requireDb(), input.documentId);
    if (!document) throw notFound("Pièce introuvable.");
    return { url: await storageGetSignedUrl(document.storageKey) };
  })),

  // ───────── Factures ─────────
  adminInvoicePreview: publicProcedure.input(invoiceInput).mutation(({ input }) => guarded("visa_invoice_preview", async () => {
    await requireValidAdminSession(input.sessionToken);
    const prepared = await prepareInvoice(await requireDb(), input);
    const pdf = await createVisaInvoicePdf({ ...prepared, number: "APERÇU", instructions: await loadInstructions(), preview: true });
    return { totals: prepared.totals, dueAt: prepared.dueAt, missingTaxId: !prepared.partner.taxId, base64: pdf.toString("base64") };
  })),

  adminIssueInvoice: publicProcedure.input(invoiceInput.extend({ /** Total vu à l'écran : l'émission est refusée s'il a changé entre-temps. */ expectedTotalXaf: z.number().int() })).mutation(({ input }) => guarded("visa_invoice_issue", async () => {
    const admin = await requireValidAdminSession(input.sessionToken);
    const db = await requireDb();
    const prepared = await prepareInvoice(db, input);
    if (prepared.totals.totalXaf !== input.expectedTotalXaf) throw new TRPCError({ code: "CONFLICT", message: "Le total a changé depuis l'aperçu : relisez l'aperçu avant d'émettre la facture." });
    const year = Number(new Intl.DateTimeFormat("en", { year: "numeric", timeZone: "Africa/Douala" }).format(prepared.issuedAt));
    let created: { id: number; number: string };
    try {
      created = await insertVisaInvoice(db, { ...prepared, partnerId: prepared.partner.id, year, numberOf: (sequence) => invoiceNumber(year, sequence), issuedBy: adminActor(admin), dossierIds: input.dossierIds });
    } catch (error) {
      if (error instanceof DossiersNoLongerBillable) throw new TRPCError({ code: "CONFLICT", message: "Un des dossiers vient d'être facturé : actualisez la page." });
      throw error;
    }
    await logVisaPartnerEvent(db, { partnerId: prepared.partner.id, invoiceId: created.id, kind: "invoice_issued", summary: `Facture ${created.number} émise : ${formatXaf(prepared.totals.totalXaf)}.`, actor: adminActor(admin) });
    // La facture existe déjà en base : un PDF ou un e-mail en échec ne doit pas laisser croire le contraire (sinon elle serait émise deux fois).
    let emailSent = false;
    try {
      const pdf = await createVisaInvoicePdf({ ...prepared, number: created.number, instructions: await loadInstructions() });
      const stored = await storagePut(`visa-partners/${prepared.partner.id}/factures/${created.number}.pdf`, pdf, "application/pdf");
      await setInvoicePdf(db, created.id, stored.key);
      emailSent = await partnerMail(prepared.partner, "visa_invoice", `Facture ${created.number} : ${formatXaf(prepared.totals.totalXaf)}`, [
        `Vous trouverez en pièce jointe la facture <strong>${esc(created.number)}</strong> de ${esc(formatXaf(prepared.totals.totalXaf))} pour ${prepared.totals.dossiers} dossier${prepared.totals.dossiers > 1 ? "s" : ""} confié${prepared.totals.dossiers > 1 ? "s" : ""} à 3M.`,
        `Elle est à régler au plus tard le ${prepared.dueAt.toLocaleDateString("fr-FR", { timeZone: "Africa/Douala" })}. Les moyens de règlement figurent sur la facture.`,
      ], undefined, [{ filename: `${created.number}.pdf`, content: pdf, contentType: "application/pdf" }]);
    } catch (error) {
      logger.error("visa_partners.invoice_delivery_failed", { invoiceId: created.id }, error);
    }
    return { ...created, emailSent };
  })),

  adminInvoiceGet: publicProcedure.input(z.object({ sessionToken: session, invoiceId: id })).query(({ input }) => guarded("visa_invoice_get", async () => {
    await requireValidAdminSession(input.sessionToken);
    const db = await requireDb();
    const row = await loadVisaInvoice(db, input.invoiceId);
    if (!row) throw notFound("Facture introuvable.");
    return { ...invoiceView(row), lines: row.lines, totals: row.totals, payments: (await listInvoicePayments(db, row.id)).map((payment) => ({ ...payment, methodLabel: PAYMENT_METHODS[payment.method] ?? payment.method })) };
  })),
  adminInvoicePdfUrl: publicProcedure.input(z.object({ sessionToken: session, invoiceId: id })).mutation(({ input }) => guarded("visa_invoice_pdf", async () => {
    await requireValidAdminSession(input.sessionToken);
    const db = await requireDb();
    const row = await loadVisaInvoice(db, input.invoiceId);
    if (!row) throw notFound("Facture introuvable.");
    return { url: await invoicePdfUrl(db, row) };
  })),
  adminCancelInvoice: publicProcedure.input(z.object({ sessionToken: session, invoiceId: id, reason: text(500, 10) })).mutation(({ input }) => guarded("visa_invoice_cancel", async () => {
    const admin = await requireValidAdminSession(input.sessionToken);
    const db = await requireDb();
    const row = await loadVisaInvoice(db, input.invoiceId);
    const partner = row ? await loadVisaPartner(db, row.partnerId) : null;
    if (!row || !partner) throw notFound("Facture introuvable.");
    if (!(await cancelVisaInvoice(db, row.id, input.reason))) throw refuse("Cette facture est déjà annulée, ou un règlement y est enregistré : annulez d'abord le règlement.");
    await logVisaPartnerEvent(db, { partnerId: row.partnerId, invoiceId: row.id, kind: "invoice_cancelled", summary: `Facture ${row.number} annulée : ${input.reason}`, actor: adminActor(admin) });
    const emailSent = await partnerMail(partner, "visa_invoice_cancelled", `Facture ${row.number} annulée`, [`La facture <strong>${esc(row.number)}</strong> est annulée et n'est plus à régler.`, `Motif : ${esc(input.reason)}`]);
    return { emailSent };
  })),
  adminRecordPayment: publicProcedure
    .input(z.object({ sessionToken: session, invoiceId: id, amountXaf: z.number().int().min(1).max(1_000_000_000), method: z.enum(Object.keys(PAYMENT_METHODS) as [InvoicePaymentMethod, ...InvoicePaymentMethod[]]), reference: optional(120), paidAt: day }))
    .mutation(({ input }) => guarded("visa_invoice_payment", async () => {
      const admin = await requireValidAdminSession(input.sessionToken);
      const db = await requireDb();
      const row = await loadVisaInvoice(db, input.invoiceId);
      if (!row) throw notFound("Facture introuvable.");
      const paidAt = new Date(`${input.paidAt}T12:00:00.000Z`);
      if (paidAt.getTime() > Date.now() + DAY_MS) throw new TRPCError({ code: "BAD_REQUEST", message: "La date du règlement est dans le futur." });
      const result = await recordInvoicePayment(db, { invoiceId: row.id, amountXaf: input.amountXaf, method: input.method, reference: input.reference, paidAt, recordedBy: adminActor(admin) });
      if (result === "cancelled") throw refuse("Cette facture est annulée.");
      if (result === "too_much") throw new TRPCError({ code: "BAD_REQUEST", message: `Le montant dépasse le solde restant (${formatXaf(row.totalXaf - row.paidXaf)}).` });
      await logVisaPartnerEvent(db, { partnerId: row.partnerId, invoiceId: row.id, kind: "payment", summary: `Règlement de ${formatXaf(input.amountXaf)} sur ${row.number} (${PAYMENT_METHODS[input.method]}).`, actor: adminActor(admin) });
      return { balanceXaf: row.totalXaf - row.paidXaf - input.amountXaf };
    })),
  adminVoidPayment: publicProcedure.input(z.object({ sessionToken: session, invoiceId: id, paymentId: id, reason: text(500, 10) })).mutation(({ input }) => guarded("visa_payment_void", async () => {
    const admin = await requireValidAdminSession(input.sessionToken);
    const db = await requireDb();
    const row = await loadVisaInvoice(db, input.invoiceId);
    if (!row || !(await voidInvoicePayment(db, input.paymentId, input.invoiceId, input.reason))) throw notFound("Règlement introuvable ou déjà annulé.");
    await logVisaPartnerEvent(db, { partnerId: row.partnerId, invoiceId: row.id, kind: "payment_void", summary: `Règlement annulé sur ${row.number} : ${input.reason}`, actor: adminActor(admin) });
    return { ok: true };
  })),

  // ───────── Partenaire (lien privé) ─────────
  space: publicProcedure.input(z.object({ token })).query(({ ctx, input }) => guarded("visa_space", async () => {
    const { db, partner } = await partnerFromToken(ctx, input.token, false);
    const [dossiers, invoices] = await Promise.all([listVisaDossiers(db, partner.id), listVisaInvoices(db, partner.id)]);
    const documents = await listVisaDocuments(db, dossiers.map((dossier) => dossier.id));
    await touchVisaPartner(db, partner.id);
    return {
      partner: { name: partner.name, contactName: partner.contactName, reference: visaPartnerReference(partner.id, partner.createdAt), status: partner.status, accessExpiresAt: partner.accessTokenExpiresAt },
      dossiers: dossiers.map((dossier) => dossierView(dossier, documents, true)), invoices: invoices.map(invoiceView),
    };
  })),
  spaceCreateDossier: publicProcedure.input(z.object({ token, dossier: dossierInput, /** Le partenaire atteste avoir l'accord de son client pour transmettre ses données à 3M. */ clientConsent: z.literal(true) })).mutation(({ ctx, input }) => guarded("visa_space_create", async () => {
    const { db, partner } = await partnerFromToken(ctx, input.token, true);
    const dossierId = await insertVisaDossier(db, partner.id, input.dossier, partner.email);
    await logVisaPartnerEvent(db, { partnerId: partner.id, dossierId, kind: "created", summary: "Dossier confié par le partenaire, qui atteste avoir l'accord de son client pour transmettre ses données.", actor: partner.email });
    await tellTeam(partner, dossierId, `Partenaire : nouveau dossier à traiter${input.dossier.urgent ? " (urgent)" : ""}`, `${VISA_SERVICE_LABELS[input.dossier.service]}, ${input.dossier.destination}.`);
    return { id: dossierId };
  })),
  spaceUpload: publicProcedure.input(z.object({ token, dossierId: id, file: fileInput })).mutation(({ ctx, input }) => guarded("visa_space_upload", async () => {
    const { db, partner } = await partnerFromToken(ctx, input.token, true);
    const dossier = await ownDossier(db, partner, input.dossierId);
    if (dossier.status === "closed" || dossier.status === "declined") throw refuse("Ce dossier est terminé : ouvrez un nouveau dossier pour envoyer d'autres pièces.");
    const label = await storeFile(db, dossier, input.file, "from_partner");
    await logVisaPartnerEvent(db, { partnerId: partner.id, dossierId: dossier.id, kind: "document", summary: `Pièce déposée : ${label}`, actor: partner.email });
    // Pas de cloche par fichier pendant la constitution du dossier : seules les pièces ajoutées en cours de traitement alertent l'équipe.
    if (dossier.status === "in_progress" || dossier.status === "delivered") await tellTeam(partner, dossier.id, "Partenaire : pièce ajoutée à un dossier en traitement", `${label}, dossier ${visaDossierReference(dossier.id, dossier.createdAt)}.`, "new_document");
    return { ok: true };
  })),
  spaceReply: publicProcedure.input(z.object({ token, dossierId: id, reply: text(3000, 3) })).mutation(({ ctx, input }) => guarded("visa_space_reply", async () => {
    const { db, partner } = await partnerFromToken(ctx, input.token, true);
    const dossier = await ownDossier(db, partner, input.dossierId);
    if (dossier.status !== "needs_info") throw refuse("Aucun complément n'est attendu sur ce dossier.");
    if (!(await updateDossierIfStatus(db, dossier.id, "needs_info", { status: statusAfterPartnerReply(dossier.priceXaf !== null), partnerReply: input.reply }))) throw changed();
    await logVisaPartnerEvent(db, { partnerId: partner.id, dossierId: dossier.id, kind: "partner_reply", summary: `Réponse du partenaire : ${input.reply}`, actor: partner.email });
    await tellTeam(partner, dossier.id, "Partenaire : complément reçu", `dossier ${visaDossierReference(dossier.id, dossier.createdAt)}. ${input.reply}`);
    return { ok: true };
  })),
  spaceDocumentUrl: publicProcedure.input(z.object({ token, documentId: id })).mutation(({ ctx, input }) => guarded("visa_space_document", async () => {
    const { db, partner } = await partnerFromToken(ctx, input.token, false);
    const document = await loadVisaDocument(db, input.documentId);
    if (!document || document.direction !== "to_partner") throw notFound("Document introuvable.");
    await ownDossier(db, partner, document.dossierId);
    return { url: await storageGetSignedUrl(document.storageKey) };
  })),
  spaceInvoiceUrl: publicProcedure.input(z.object({ token, invoiceId: id })).mutation(({ ctx, input }) => guarded("visa_space_invoice", async () => {
    const { db, partner } = await partnerFromToken(ctx, input.token, false);
    const row = await loadVisaInvoice(db, input.invoiceId);
    if (!row || row.partnerId !== partner.id) throw notFound("Facture introuvable.");
    return { url: await invoicePdfUrl(db, row) };
  })),
});
