/**
 * Partenaires « assistance visa » : fiches, dossiers confiés, pièces, factures et règlements.
 * Tables additives créées au premier usage : aucune migration manuelle, aucune table existante modifiée.
 * Règles métier : shared/visaPartners.ts.
 */
import { sql } from "drizzle-orm";
import type { getDb } from "../db";
import {
  PROPOSED_RATE_GRID, rateGridProblem, sanitizeOverrides,
  type InvoiceLine, type InvoicePaymentMethod, type InvoiceTotals, type VisaDocumentStatus, type VisaDocumentType, type VisaDossierStatus, type VisaRateGrid, type VisaRateOverrides, type VisaService,
} from "../../shared/visaPartners";
import { readDraftSetting, writeDraftSetting } from "./documentDrafts";
import { rowsOf } from "./partnerConventionStore";

export type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;
type Executor = Pick<Db, "execute">;

export const VISA_PARTNER_DDL = [
  `CREATE TABLE IF NOT EXISTS visa_partners (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  country VARCHAR(120) NOT NULL,
  city VARCHAR(120) NULL,
  address VARCHAR(400) NULL,
  legalRegistration VARCHAR(120) NULL,
  taxId VARCHAR(120) NULL,
  contactName VARCHAR(255) NOT NULL,
  contactRole VARCHAR(160) NULL,
  email VARCHAR(320) NOT NULL,
  phone VARCHAR(60) NULL,
  ratesJson TEXT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'active',
  accessTokenHash VARCHAR(128) NULL,
  accessTokenExpiresAt TIMESTAMP NULL,
  lastSeenAt TIMESTAMP NULL,
  createdBy VARCHAR(320) NOT NULL,
  createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_vp_email (email),
  KEY idx_vp_token (accessTokenHash)
)`,
  `CREATE TABLE IF NOT EXISTS visa_partner_dossiers (
  id INT AUTO_INCREMENT PRIMARY KEY,
  partnerId INT NOT NULL,
  partnerRef VARCHAR(80) NULL,
  candidateName VARCHAR(255) NOT NULL,
  nationality VARCHAR(120) NULL,
  destination VARCHAR(120) NOT NULL,
  service VARCHAR(24) NOT NULL,
  urgent TINYINT NOT NULL DEFAULT 0,
  travelDate DATE NULL,
  instructions TEXT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'submitted',
  noteToPartner TEXT NULL,
  partnerReply TEXT NULL,
  priceXaf INT NULL,
  acceptedAt TIMESTAMP NULL,
  deliveredAt TIMESTAMP NULL,
  invoiceId INT NULL,
  assignedTo VARCHAR(320) NULL,
  createdBy VARCHAR(320) NOT NULL,
  createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_vpd_partner (partnerId, status),
  KEY idx_vpd_status (status, createdAt),
  KEY idx_vpd_invoice (invoiceId)
)`,
  `CREATE TABLE IF NOT EXISTS visa_partner_documents (
  id INT AUTO_INCREMENT PRIMARY KEY,
  dossierId INT NOT NULL,
  direction VARCHAR(16) NOT NULL,
  documentType VARCHAR(40) NOT NULL,
  fileName VARCHAR(255) NOT NULL,
  mimeType VARCHAR(80) NOT NULL,
  sizeBytes INT NOT NULL,
  storageKey VARCHAR(500) NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'received',
  comment VARCHAR(500) NULL,
  createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_vpdoc_dossier (dossierId, createdAt)
)`,
  `CREATE TABLE IF NOT EXISTS visa_partner_events (
  id INT AUTO_INCREMENT PRIMARY KEY,
  partnerId INT NOT NULL,
  dossierId INT NULL,
  invoiceId INT NULL,
  kind VARCHAR(40) NOT NULL,
  summary VARCHAR(500) NOT NULL,
  actor VARCHAR(320) NULL,
  createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_vpe_partner (partnerId, createdAt),
  KEY idx_vpe_dossier (dossierId, createdAt)
)`,
  `CREATE TABLE IF NOT EXISTS visa_partner_invoices (
  id INT AUTO_INCREMENT PRIMARY KEY,
  partnerId INT NOT NULL,
  invoiceYear INT NOT NULL,
  sequence INT NOT NULL,
  number VARCHAR(32) NOT NULL,
  issuedAt TIMESTAMP NOT NULL,
  dueAt TIMESTAMP NOT NULL,
  buyerJson TEXT NOT NULL,
  linesJson MEDIUMTEXT NOT NULL,
  totalsJson TEXT NOT NULL,
  totalXaf INT NOT NULL,
  note VARCHAR(500) NULL,
  pdfKey VARCHAR(500) NULL,
  issuedBy VARCHAR(320) NOT NULL,
  cancelledAt TIMESTAMP NULL,
  cancelReason VARCHAR(500) NULL,
  createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_vpi_sequence (invoiceYear, sequence),
  KEY idx_vpi_partner (partnerId, issuedAt)
)`,
  `CREATE TABLE IF NOT EXISTS visa_partner_payments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  invoiceId INT NOT NULL,
  amountXaf INT NOT NULL,
  method VARCHAR(24) NOT NULL,
  reference VARCHAR(120) NULL,
  paidAt TIMESTAMP NOT NULL,
  recordedBy VARCHAR(320) NOT NULL,
  voidedAt TIMESTAMP NULL,
  voidReason VARCHAR(500) NULL,
  createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_vpp_invoice (invoiceId)
)`,
];

let ensured = false;
export async function ensureVisaPartnerTables(db: Db): Promise<void> {
  if (ensured) return;
  for (const statement of VISA_PARTNER_DDL) await db.execute(sql.raw(statement));
  ensured = true;
}
export const resetVisaPartnerGuardForTests = () => { ensured = false; };

const str = (value: unknown): string | null => (value === null || value === undefined || value === "" ? null : String(value));
const num = (value: unknown): number | null => (value === null || value === undefined ? null : Number(value));
const date = (value: unknown): Date | null => (value ? new Date(value as string) : null);
const json = <T>(value: unknown, fallback: T): T => { try { return value ? JSON.parse(String(value)) as T : fallback; } catch { return fallback; } };
const header = (result: unknown) => ((Array.isArray(result) ? result[0] : result) ?? {}) as { insertId?: number; affectedRows?: number };
const cut = (value: string | null | undefined, max: number) => (value ? value.slice(0, max) : null);

// ───────────────────────────── Grille tarifaire ─────────────────────────────

const RATE_GRID_KEY = "visa_partner_rate_grid";
export type StoredRateGrid = { grid: VisaRateGrid; validatedAt: string | null; validatedBy: string | null };

/** Tant que la direction n'a pas validé, `validatedAt` est nul : la grille renvoyée n'est qu'une proposition à relire. */
export async function readRateGrid(db: Db): Promise<StoredRateGrid> {
  const stored = json<StoredRateGrid | null>(await readDraftSetting(db, RATE_GRID_KEY), null);
  if (!stored?.grid || !stored.validatedAt || rateGridProblem(stored.grid)) return { grid: PROPOSED_RATE_GRID, validatedAt: null, validatedBy: null };
  return stored;
}
export const saveRateGrid = (db: Db, grid: VisaRateGrid, actor: string): Promise<void> =>
  writeDraftSetting(db, RATE_GRID_KEY, JSON.stringify({ grid, validatedAt: new Date().toISOString(), validatedBy: actor } satisfies StoredRateGrid));

// ───────────────────────────── Partenaires ─────────────────────────────

export type VisaPartnerRow = {
  id: number; name: string; country: string; city: string | null; address: string | null; legalRegistration: string | null; taxId: string | null;
  contactName: string; contactRole: string | null; email: string; phone: string | null; rates: VisaRateOverrides; status: "active" | "suspended";
  accessTokenExpiresAt: Date | null; hasAccess: boolean; lastSeenAt: Date | null; createdAt: Date;
};
const mapPartner = (row: Record<string, unknown>): VisaPartnerRow => ({
  id: Number(row.id), name: String(row.name ?? ""), country: String(row.country ?? ""), city: str(row.city), address: str(row.address),
  legalRegistration: str(row.legalRegistration), taxId: str(row.taxId), contactName: String(row.contactName ?? ""), contactRole: str(row.contactRole),
  email: String(row.email ?? ""), phone: str(row.phone), rates: sanitizeOverrides(json(row.ratesJson, {})), status: row.status === "suspended" ? "suspended" : "active",
  accessTokenExpiresAt: date(row.accessTokenExpiresAt), hasAccess: Boolean(row.accessTokenHash), lastSeenAt: date(row.lastSeenAt), createdAt: date(row.createdAt) ?? new Date(),
});

export type VisaPartnerInput = Pick<VisaPartnerRow, "name" | "country" | "contactName" | "email" | "rates" | "status"> & Partial<Pick<VisaPartnerRow, "city" | "address" | "legalRegistration" | "taxId" | "contactRole" | "phone">>;

export async function saveVisaPartner(db: Db, id: number | null, input: VisaPartnerInput, actor: string): Promise<number> {
  await ensureVisaPartnerTables(db);
  const rates = JSON.stringify(sanitizeOverrides(input.rates));
  const email = input.email.trim().toLowerCase();
  if (id) {
    await db.execute(sql`UPDATE visa_partners SET name = ${input.name}, country = ${input.country}, city = ${input.city ?? null}, address = ${input.address ?? null}, legalRegistration = ${input.legalRegistration ?? null}, taxId = ${input.taxId ?? null},
      contactName = ${input.contactName}, contactRole = ${input.contactRole ?? null}, email = ${email}, phone = ${input.phone ?? null}, ratesJson = ${rates}, status = ${input.status} WHERE id = ${id}`);
    return id;
  }
  return Number(header(await db.execute(sql`INSERT INTO visa_partners (name, country, city, address, legalRegistration, taxId, contactName, contactRole, email, phone, ratesJson, status, createdBy)
    VALUES (${input.name}, ${input.country}, ${input.city ?? null}, ${input.address ?? null}, ${input.legalRegistration ?? null}, ${input.taxId ?? null}, ${input.contactName}, ${input.contactRole ?? null}, ${email}, ${input.phone ?? null}, ${rates}, ${input.status}, ${actor.slice(0, 320)})`)).insertId ?? 0);
}

export async function listVisaPartners(db: Db): Promise<VisaPartnerRow[]> {
  await ensureVisaPartnerTables(db);
  return rowsOf(await db.execute(sql`SELECT * FROM visa_partners ORDER BY name LIMIT 500`)).map(mapPartner);
}
export async function loadVisaPartner(db: Db, id: number): Promise<VisaPartnerRow | null> {
  await ensureVisaPartnerTables(db);
  const [row] = rowsOf(await db.execute(sql`SELECT * FROM visa_partners WHERE id = ${id} LIMIT 1`));
  return row ? mapPartner(row) : null;
}
export async function loadVisaPartnerByEmail(db: Db, email: string): Promise<VisaPartnerRow | null> {
  await ensureVisaPartnerTables(db);
  const [row] = rowsOf(await db.execute(sql`SELECT * FROM visa_partners WHERE email = ${email.trim().toLowerCase()} LIMIT 1`));
  return row ? mapPartner(row) : null;
}
export async function loadVisaPartnerByToken(db: Db, tokenHash: string): Promise<VisaPartnerRow | null> {
  await ensureVisaPartnerTables(db);
  const [row] = rowsOf(await db.execute(sql`SELECT * FROM visa_partners WHERE accessTokenHash = ${tokenHash} LIMIT 1`));
  return row ? mapPartner(row) : null;
}
/** Un nouveau lien remplace le précédent ; `null` ferme l'accès. */
export const setVisaPartnerAccess = (db: Db, id: number, access: { tokenHash: string; expiresAt: Date } | null) =>
  db.execute(sql`UPDATE visa_partners SET accessTokenHash = ${access?.tokenHash ?? null}, accessTokenExpiresAt = ${access?.expiresAt ?? null} WHERE id = ${id}`);
export const touchVisaPartner = (db: Db, id: number) => db.execute(sql`UPDATE visa_partners SET lastSeenAt = ${new Date()}, updatedAt = updatedAt WHERE id = ${id}`);

// ───────────────────────────── Dossiers ─────────────────────────────

export type VisaDossierRow = {
  id: number; partnerId: number; partnerRef: string | null; candidateName: string; nationality: string | null; destination: string; service: VisaService; urgent: boolean;
  travelDate: string | null; instructions: string | null; status: VisaDossierStatus; noteToPartner: string | null; partnerReply: string | null; priceXaf: number | null;
  acceptedAt: Date | null; deliveredAt: Date | null; invoiceId: number | null; assignedTo: string | null; createdAt: Date; updatedAt: Date;
};
const dayOnly = (value: unknown): string | null => (value ? (value instanceof Date ? value.toISOString() : String(value)).slice(0, 10) : null);
const mapDossier = (row: Record<string, unknown>): VisaDossierRow => ({
  id: Number(row.id), partnerId: Number(row.partnerId), partnerRef: str(row.partnerRef), candidateName: String(row.candidateName ?? ""), nationality: str(row.nationality),
  destination: String(row.destination ?? ""), service: String(row.service) as VisaService, urgent: Number(row.urgent) === 1, travelDate: dayOnly(row.travelDate), instructions: str(row.instructions),
  status: String(row.status) as VisaDossierStatus, noteToPartner: str(row.noteToPartner), partnerReply: str(row.partnerReply), priceXaf: num(row.priceXaf), acceptedAt: date(row.acceptedAt),
  deliveredAt: date(row.deliveredAt), invoiceId: num(row.invoiceId), assignedTo: str(row.assignedTo), createdAt: date(row.createdAt) ?? new Date(), updatedAt: date(row.updatedAt) ?? new Date(),
});

export type VisaDossierInput = Pick<VisaDossierRow, "candidateName" | "destination" | "service" | "urgent"> & Partial<Pick<VisaDossierRow, "partnerRef" | "nationality" | "travelDate" | "instructions">>;

export async function insertVisaDossier(db: Db, partnerId: number, input: VisaDossierInput, actor: string): Promise<number> {
  await ensureVisaPartnerTables(db);
  return Number(header(await db.execute(sql`INSERT INTO visa_partner_dossiers (partnerId, partnerRef, candidateName, nationality, destination, service, urgent, travelDate, instructions, createdBy)
    VALUES (${partnerId}, ${input.partnerRef ?? null}, ${input.candidateName}, ${input.nationality ?? null}, ${input.destination}, ${input.service}, ${input.urgent ? 1 : 0}, ${input.travelDate ?? null}, ${input.instructions ?? null}, ${actor.slice(0, 320)})`)).insertId ?? 0);
}
export async function listVisaDossiers(db: Db, partnerId?: number): Promise<VisaDossierRow[]> {
  await ensureVisaPartnerTables(db);
  return rowsOf(await db.execute(sql`SELECT * FROM visa_partner_dossiers WHERE (${partnerId ?? null} IS NULL OR partnerId = ${partnerId ?? null}) ORDER BY urgent DESC, createdAt DESC LIMIT 1000`)).map(mapDossier);
}
export async function loadVisaDossier(db: Db, id: number): Promise<VisaDossierRow | null> {
  await ensureVisaPartnerTables(db);
  const [row] = rowsOf(await db.execute(sql`SELECT * FROM visa_partner_dossiers WHERE id = ${id} LIMIT 1`));
  return row ? mapDossier(row) : null;
}
/** Mise à jour conditionnelle : n'écrit que si le statut est encore celui que la personne a vu à l'écran. */
export async function updateDossierIfStatus(db: Db, id: number, expected: VisaDossierStatus, values: Partial<Pick<VisaDossierRow, "status" | "noteToPartner" | "partnerReply" | "priceXaf" | "acceptedAt" | "deliveredAt" | "assignedTo">>): Promise<boolean> {
  const columns = ["status", "noteToPartner", "partnerReply", "priceXaf", "acceptedAt", "deliveredAt", "assignedTo"] as const;
  const entries = columns.filter((column) => values[column] !== undefined);
  if (entries.length === 0) return false;
  const assignments = sql.join([...entries.map((column) => sql`${sql.raw(column)} = ${values[column] ?? null}`), sql`updatedAt = ${new Date()}`], sql`, `);
  return Number(header(await db.execute(sql`UPDATE visa_partner_dossiers SET ${assignments} WHERE id = ${id} AND status = ${expected}`)).affectedRows ?? 0) > 0;
}

// ───────────────────────────── Pièces ─────────────────────────────

export type VisaDocumentRow = {
  id: number; dossierId: number; direction: "from_partner" | "to_partner"; documentType: VisaDocumentType; fileName: string; mimeType: string; sizeBytes: number;
  storageKey: string; status: VisaDocumentStatus; comment: string | null; createdAt: Date;
};
const mapDocument = (row: Record<string, unknown>): VisaDocumentRow => ({
  id: Number(row.id), dossierId: Number(row.dossierId), direction: row.direction === "to_partner" ? "to_partner" : "from_partner", documentType: String(row.documentType) as VisaDocumentType,
  fileName: String(row.fileName ?? ""), mimeType: String(row.mimeType ?? ""), sizeBytes: Number(row.sizeBytes ?? 0), storageKey: String(row.storageKey ?? ""),
  status: String(row.status) as VisaDocumentStatus, comment: str(row.comment), createdAt: date(row.createdAt) ?? new Date(),
});
export async function insertVisaDocument(db: Db, input: Omit<VisaDocumentRow, "id" | "createdAt" | "comment">): Promise<number> {
  await ensureVisaPartnerTables(db);
  return Number(header(await db.execute(sql`INSERT INTO visa_partner_documents (dossierId, direction, documentType, fileName, mimeType, sizeBytes, storageKey, status)
    VALUES (${input.dossierId}, ${input.direction}, ${input.documentType}, ${input.fileName.slice(0, 255)}, ${input.mimeType}, ${input.sizeBytes}, ${input.storageKey}, ${input.status})`)).insertId ?? 0);
}
export async function listVisaDocuments(db: Db, dossierIds: number[]): Promise<VisaDocumentRow[]> {
  if (dossierIds.length === 0) return [];
  await ensureVisaPartnerTables(db);
  return rowsOf(await db.execute(sql`SELECT * FROM visa_partner_documents WHERE dossierId IN (${sql.join(dossierIds.map((id) => sql`${id}`), sql`, `)}) ORDER BY createdAt DESC, id DESC`)).map(mapDocument);
}
export async function loadVisaDocument(db: Db, id: number): Promise<VisaDocumentRow | null> {
  await ensureVisaPartnerTables(db);
  const [row] = rowsOf(await db.execute(sql`SELECT * FROM visa_partner_documents WHERE id = ${id} LIMIT 1`));
  return row ? mapDocument(row) : null;
}
export const reviewVisaDocument = (db: Db, id: number, status: VisaDocumentStatus, comment: string | null) =>
  db.execute(sql`UPDATE visa_partner_documents SET status = ${status}, comment = ${cut(comment, 500)} WHERE id = ${id} AND direction = 'from_partner'`);

// ───────────────────────────── Journal ─────────────────────────────

export type VisaPartnerEvent = { kind: string; summary: string; actor: string | null; createdAt: Date };
export async function logVisaPartnerEvent(db: Executor, input: { partnerId: number; dossierId?: number | null; invoiceId?: number | null; kind: string; summary: string; actor: string | null }): Promise<void> {
  await db.execute(sql`INSERT INTO visa_partner_events (partnerId, dossierId, invoiceId, kind, summary, actor) VALUES (${input.partnerId}, ${input.dossierId ?? null}, ${input.invoiceId ?? null}, ${input.kind.slice(0, 40)}, ${input.summary.slice(0, 500)}, ${cut(input.actor, 320)})`);
}
export async function listDossierEvents(db: Db, dossierId: number): Promise<VisaPartnerEvent[]> {
  await ensureVisaPartnerTables(db);
  return rowsOf(await db.execute(sql`SELECT * FROM visa_partner_events WHERE dossierId = ${dossierId} ORDER BY createdAt DESC, id DESC LIMIT 100`))
    .map((row) => ({ kind: String(row.kind), summary: String(row.summary), actor: str(row.actor), createdAt: date(row.createdAt) ?? new Date() }));
}

// ───────────────────────────── Factures ─────────────────────────────

export type InvoiceBuyer = { name: string; address: string; legalRegistration: string | null; taxId: string | null; contactName: string; email: string };
export type VisaInvoiceRow = {
  id: number; partnerId: number; number: string; issuedAt: Date; dueAt: Date; buyer: InvoiceBuyer; lines: InvoiceLine[]; totals: InvoiceTotals; totalXaf: number; paidXaf: number;
  note: string | null; pdfKey: string | null; issuedBy: string; cancelledAt: Date | null; cancelReason: string | null;
};
const mapInvoice = (row: Record<string, unknown>): VisaInvoiceRow => ({
  id: Number(row.id), partnerId: Number(row.partnerId), number: String(row.number), issuedAt: date(row.issuedAt) ?? new Date(), dueAt: date(row.dueAt) ?? new Date(),
  buyer: json<InvoiceBuyer>(row.buyerJson, { name: "", address: "", legalRegistration: null, taxId: null, contactName: "", email: "" }), lines: json<InvoiceLine[]>(row.linesJson, []),
  totals: json<InvoiceTotals>(row.totalsJson, {} as InvoiceTotals), totalXaf: Number(row.totalXaf ?? 0), paidXaf: Number(row.paidXaf ?? 0), note: str(row.note), pdfKey: str(row.pdfKey),
  issuedBy: String(row.issuedBy ?? ""), cancelledAt: date(row.cancelledAt), cancelReason: str(row.cancelReason),
});
const INVOICE_SELECT = sql`SELECT i.*, (SELECT COALESCE(SUM(p.amountXaf), 0) FROM visa_partner_payments p WHERE p.invoiceId = i.id AND p.voidedAt IS NULL) AS paidXaf FROM visa_partner_invoices i`;

export class DossiersNoLongerBillable extends Error {}
const isDuplicate = (error: unknown) => /ER_DUP_ENTRY|Duplicate entry/i.test(`${error instanceof Error ? error.message : error} ${String((error as { cause?: unknown } | null)?.cause ?? "")}`);

/**
 * Émission en une transaction : numéro séquentiel sans trou, facture et rattachement des dossiers. Si un seul dossier a été facturé
 * entre-temps, rien n'est écrit. Deux émissions simultanées : la contrainte unique (année, numéro) fait recommencer la seconde.
 */
export async function insertVisaInvoice(db: Db, input: {
  partnerId: number; year: number; numberOf: (sequence: number) => string; issuedAt: Date; dueAt: Date; buyer: InvoiceBuyer; lines: InvoiceLine[]; totals: InvoiceTotals; note: string | null; issuedBy: string; dossierIds: number[];
}): Promise<{ id: number; number: string }> {
  await ensureVisaPartnerTables(db);
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await db.transaction(async (tx) => {
        const [last] = rowsOf(await tx.execute(sql`SELECT COALESCE(MAX(sequence), 0) AS last FROM visa_partner_invoices WHERE invoiceYear = ${input.year}`));
        const sequence = Number(last?.last ?? 0) + 1;
        const number = input.numberOf(sequence);
        const id = Number(header(await tx.execute(sql`INSERT INTO visa_partner_invoices (partnerId, invoiceYear, sequence, number, issuedAt, dueAt, buyerJson, linesJson, totalsJson, totalXaf, note, issuedBy)
          VALUES (${input.partnerId}, ${input.year}, ${sequence}, ${number}, ${input.issuedAt}, ${input.dueAt}, ${JSON.stringify(input.buyer)}, ${JSON.stringify(input.lines)}, ${JSON.stringify(input.totals)}, ${input.totals.totalXaf}, ${cut(input.note, 500)}, ${input.issuedBy.slice(0, 320)})`)).insertId ?? 0);
        if (input.dossierIds.length > 0) {
          const attached = Number(header(await tx.execute(sql`UPDATE visa_partner_dossiers SET invoiceId = ${id} WHERE partnerId = ${input.partnerId} AND invoiceId IS NULL AND priceXaf IS NOT NULL AND status <> 'declined'
            AND id IN (${sql.join(input.dossierIds.map((dossierId) => sql`${dossierId}`), sql`, `)})`)).affectedRows ?? 0);
          if (attached !== input.dossierIds.length) throw new DossiersNoLongerBillable();
        }
        return { id, number };
      });
    } catch (error) {
      if (attempt < 4 && isDuplicate(error)) continue;
      throw error;
    }
  }
}
export const setInvoicePdf = (db: Db, id: number, key: string) => db.execute(sql`UPDATE visa_partner_invoices SET pdfKey = ${key} WHERE id = ${id}`);

export async function listVisaInvoices(db: Db, partnerId?: number): Promise<VisaInvoiceRow[]> {
  await ensureVisaPartnerTables(db);
  return rowsOf(await db.execute(sql`${INVOICE_SELECT} WHERE (${partnerId ?? null} IS NULL OR i.partnerId = ${partnerId ?? null}) ORDER BY i.issuedAt DESC, i.id DESC LIMIT 500`)).map(mapInvoice);
}
export async function loadVisaInvoice(db: Db, id: number): Promise<VisaInvoiceRow | null> {
  await ensureVisaPartnerTables(db);
  const [row] = rowsOf(await db.execute(sql`${INVOICE_SELECT} WHERE i.id = ${id} LIMIT 1`));
  return row ? mapInvoice(row) : null;
}

/** Annulation : le numéro reste attribué, le motif est conservé, et les dossiers redeviennent facturables. Refusée dès qu'un règlement est enregistré. */
export async function cancelVisaInvoice(db: Db, id: number, reason: string): Promise<boolean> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT id FROM visa_partner_invoices WHERE id = ${id} FOR UPDATE`);
    const done = Number(header(await tx.execute(sql`UPDATE visa_partner_invoices SET cancelledAt = ${new Date()}, cancelReason = ${reason.slice(0, 500)} WHERE id = ${id} AND cancelledAt IS NULL
      AND NOT EXISTS (SELECT 1 FROM visa_partner_payments p WHERE p.invoiceId = ${id} AND p.voidedAt IS NULL)`)).affectedRows ?? 0) > 0;
    if (done) await tx.execute(sql`UPDATE visa_partner_dossiers SET invoiceId = NULL WHERE invoiceId = ${id}`);
    return done;
  });
}

export type VisaPaymentRow = { id: number; invoiceId: number; amountXaf: number; method: InvoicePaymentMethod; reference: string | null; paidAt: Date; recordedBy: string; voidedAt: Date | null; voidReason: string | null };
export async function listInvoicePayments(db: Db, invoiceId: number): Promise<VisaPaymentRow[]> {
  await ensureVisaPartnerTables(db);
  return rowsOf(await db.execute(sql`SELECT * FROM visa_partner_payments WHERE invoiceId = ${invoiceId} ORDER BY paidAt, id`)).map((row) => ({
    id: Number(row.id), invoiceId: Number(row.invoiceId), amountXaf: Number(row.amountXaf), method: String(row.method) as InvoicePaymentMethod, reference: str(row.reference),
    paidAt: date(row.paidAt) ?? new Date(), recordedBy: String(row.recordedBy ?? ""), voidedAt: date(row.voidedAt), voidReason: str(row.voidReason),
  }));
}
/** Enregistre un règlement sans jamais dépasser le solde (facture verrouillée le temps du calcul : deux saisies simultanées ne se cumulent pas). */
export async function recordInvoicePayment(db: Db, input: { invoiceId: number; amountXaf: number; method: InvoicePaymentMethod; reference: string | null; paidAt: Date; recordedBy: string }): Promise<"ok" | "cancelled" | "too_much"> {
  await ensureVisaPartnerTables(db);
  return db.transaction(async (tx) => {
    const [invoice] = rowsOf(await tx.execute(sql`SELECT totalXaf, cancelledAt FROM visa_partner_invoices WHERE id = ${input.invoiceId} FOR UPDATE`));
    if (!invoice || invoice.cancelledAt) return "cancelled" as const;
    const [paid] = rowsOf(await tx.execute(sql`SELECT COALESCE(SUM(amountXaf), 0) AS paid FROM visa_partner_payments WHERE invoiceId = ${input.invoiceId} AND voidedAt IS NULL`));
    if (Number(paid?.paid ?? 0) + input.amountXaf > Number(invoice.totalXaf)) return "too_much" as const;
    await tx.execute(sql`INSERT INTO visa_partner_payments (invoiceId, amountXaf, method, reference, paidAt, recordedBy) VALUES (${input.invoiceId}, ${input.amountXaf}, ${input.method}, ${cut(input.reference, 120)}, ${input.paidAt}, ${input.recordedBy.slice(0, 320)})`);
    return "ok" as const;
  });
}
export async function voidInvoicePayment(db: Db, id: number, invoiceId: number, reason: string): Promise<boolean> {
  return Number(header(await db.execute(sql`UPDATE visa_partner_payments SET voidedAt = ${new Date()}, voidReason = ${reason.slice(0, 500)} WHERE id = ${id} AND invoiceId = ${invoiceId} AND voidedAt IS NULL`)).affectedRows ?? 0) > 0;
}
