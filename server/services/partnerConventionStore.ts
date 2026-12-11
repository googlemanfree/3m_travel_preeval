/**
 * Conventions de partenariat B2B (employeurs / organismes de placement, établissements d'enseignement).
 * Tables additives créées au premier usage : aucune migration manuelle, aucune table existante modifiée.
 * Le texte émis est figé (empreinte SHA-256) ; chaque étape est inscrite dans partner_convention_events.
 */
import { sql } from "drizzle-orm";
import type { getDb } from "../db";
import type { ConventionKind, ConventionStatus } from "../../shared/partnerConvention";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

export const PARTNER_CONVENTIONS_DDL = `CREATE TABLE IF NOT EXISTS partner_conventions (
  id INT AUTO_INCREMENT PRIMARY KEY,
  kind VARCHAR(16) NOT NULL,
  sourceId INT NULL,
  partyName VARCHAR(255) NOT NULL,
  partyCountry VARCHAR(120) NULL,
  contactName VARCHAR(255) NOT NULL,
  contactRole VARCHAR(160) NULL,
  contactEmail VARCHAR(320) NOT NULL,
  termMonths INT NOT NULL,
  noticeDays INT NOT NULL,
  conventionText MEDIUMTEXT NOT NULL,
  fingerprint CHAR(64) NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'issued',
  signTokenHash VARCHAR(128) NULL,
  signTokenExpiresAt TIMESTAMP NULL,
  issuedBy VARCHAR(320) NOT NULL,
  partnerSignedAt TIMESTAMP NULL,
  partnerSignatureName VARCHAR(255) NULL,
  partnerSignatureIp VARCHAR(64) NULL,
  partnerSignatureKey VARCHAR(500) NULL,
  partnerSignedPdfKey VARCHAR(500) NULL,
  countersignedAt TIMESTAMP NULL,
  countersignedBy VARCHAR(320) NULL,
  finalPdfKey VARCHAR(500) NULL,
  cancelledAt TIMESTAMP NULL,
  cancelReason VARCHAR(500) NULL,
  createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_pc_status (status, createdAt),
  KEY idx_pc_source (kind, sourceId),
  KEY idx_pc_token (signTokenHash)
)`;

export const PARTNER_CONVENTION_EVENTS_DDL = `CREATE TABLE IF NOT EXISTS partner_convention_events (
  id INT AUTO_INCREMENT PRIMARY KEY,
  conventionId INT NOT NULL,
  kind VARCHAR(40) NOT NULL,
  summary VARCHAR(500) NOT NULL,
  actor VARCHAR(320) NULL,
  createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_pce_convention (conventionId, createdAt)
)`;

let ensured = false;
export async function ensurePartnerConventionTables(db: Db): Promise<void> {
  if (ensured) return;
  await db.execute(sql.raw(PARTNER_CONVENTIONS_DDL));
  await db.execute(sql.raw(PARTNER_CONVENTION_EVENTS_DDL));
  ensured = true;
}
export const resetPartnerConventionGuardForTests = () => { ensured = false; };

export const rowsOf = (result: unknown): Array<Record<string, unknown>> => {
  const first = Array.isArray(result) ? result[0] : result;
  return Array.isArray(first) ? (first as Array<Record<string, unknown>>) : [];
};
const str = (value: unknown): string | null => (value === null || value === undefined || value === "" ? null : String(value));
const date = (value: unknown): Date | null => (value ? new Date(value as string) : null);

export type ConventionRow = {
  id: number; kind: ConventionKind; sourceId: number | null; partyName: string; partyCountry: string | null;
  contactName: string; contactRole: string | null; contactEmail: string; termMonths: number; noticeDays: number;
  conventionText: string; fingerprint: string; status: ConventionStatus; signTokenHash: string | null; signTokenExpiresAt: Date | null;
  issuedBy: string; partnerSignedAt: Date | null; partnerSignatureName: string | null; partnerSignatureIp: string | null;
  partnerSignatureKey: string | null; partnerSignedPdfKey: string | null; countersignedAt: Date | null; countersignedBy: string | null;
  finalPdfKey: string | null; cancelledAt: Date | null; cancelReason: string | null; createdAt: Date; updatedAt: Date | null;
};

export const mapConvention = (row: Record<string, unknown>): ConventionRow => ({
  id: Number(row.id), kind: String(row.kind) as ConventionKind, sourceId: row.sourceId === null || row.sourceId === undefined ? null : Number(row.sourceId),
  partyName: String(row.partyName ?? ""), partyCountry: str(row.partyCountry), contactName: String(row.contactName ?? ""), contactRole: str(row.contactRole),
  contactEmail: String(row.contactEmail ?? ""), termMonths: Number(row.termMonths ?? 0), noticeDays: Number(row.noticeDays ?? 0),
  conventionText: String(row.conventionText ?? ""), fingerprint: String(row.fingerprint ?? ""), status: String(row.status) as ConventionStatus,
  signTokenHash: str(row.signTokenHash), signTokenExpiresAt: date(row.signTokenExpiresAt), issuedBy: String(row.issuedBy ?? ""),
  partnerSignedAt: date(row.partnerSignedAt), partnerSignatureName: str(row.partnerSignatureName), partnerSignatureIp: str(row.partnerSignatureIp),
  partnerSignatureKey: str(row.partnerSignatureKey), partnerSignedPdfKey: str(row.partnerSignedPdfKey), countersignedAt: date(row.countersignedAt),
  countersignedBy: str(row.countersignedBy), finalPdfKey: str(row.finalPdfKey), cancelledAt: date(row.cancelledAt), cancelReason: str(row.cancelReason),
  createdAt: date(row.createdAt) ?? new Date(), updatedAt: date(row.updatedAt),
});

export async function insertConvention(db: Db, input: {
  kind: ConventionKind; sourceId: number | null; partyName: string; partyCountry: string | null; contactName: string; contactRole: string | null;
  contactEmail: string; termMonths: number; noticeDays: number; conventionText: string; fingerprint: string; signTokenHash: string; signTokenExpiresAt: Date; issuedBy: string;
}): Promise<number> {
  await ensurePartnerConventionTables(db);
  const result = await db.execute(sql`INSERT INTO partner_conventions (kind, sourceId, partyName, partyCountry, contactName, contactRole, contactEmail, termMonths, noticeDays, conventionText, fingerprint, status, signTokenHash, signTokenExpiresAt, issuedBy)
    VALUES (${input.kind}, ${input.sourceId}, ${input.partyName.slice(0, 255)}, ${input.partyCountry?.slice(0, 120) ?? null}, ${input.contactName.slice(0, 255)}, ${input.contactRole?.slice(0, 160) ?? null}, ${input.contactEmail.slice(0, 320)}, ${input.termMonths}, ${input.noticeDays}, ${input.conventionText}, ${input.fingerprint}, 'issued', ${input.signTokenHash}, ${input.signTokenExpiresAt}, ${input.issuedBy.slice(0, 320)})`);
  const header = (Array.isArray(result) ? result[0] : result) as { insertId?: number } | undefined;
  return Number(header?.insertId ?? 0);
}

export async function loadConvention(db: Db, id: number): Promise<ConventionRow | null> {
  await ensurePartnerConventionTables(db);
  const [row] = rowsOf(await db.execute(sql`SELECT * FROM partner_conventions WHERE id = ${id} LIMIT 1`));
  return row ? mapConvention(row) : null;
}

export async function loadConventionByToken(db: Db, tokenHash: string): Promise<ConventionRow | null> {
  await ensurePartnerConventionTables(db);
  const [row] = rowsOf(await db.execute(sql`SELECT * FROM partner_conventions WHERE signTokenHash = ${tokenHash} LIMIT 1`));
  return row ? mapConvention(row) : null;
}

export async function listConventions(db: Db, filter: { status?: ConventionStatus; kind?: ConventionKind } = {}): Promise<ConventionRow[]> {
  await ensurePartnerConventionTables(db);
  const rows = rowsOf(await db.execute(sql`SELECT * FROM partner_conventions
    WHERE (${filter.status ?? null} IS NULL OR status = ${filter.status ?? null}) AND (${filter.kind ?? null} IS NULL OR kind = ${filter.kind ?? null})
    ORDER BY createdAt DESC LIMIT 300`));
  return rows.map(mapConvention);
}

/** Mise à jour conditionnelle : n'écrit que si le statut est encore celui attendu (deux signatures simultanées → une seule). */
export async function updateConventionIfStatus(db: Db, id: number, expected: ConventionStatus, values: Partial<Record<keyof ConventionRow, string | number | Date | null>>): Promise<boolean> {
  await ensurePartnerConventionTables(db);
  const allowed = ["status", "signTokenHash", "signTokenExpiresAt", "partnerSignedAt", "partnerSignatureName", "partnerSignatureIp", "partnerSignatureKey", "partnerSignedPdfKey", "countersignedAt", "countersignedBy", "finalPdfKey", "cancelledAt", "cancelReason"] as const;
  const entries = Object.entries(values).filter(([key]) => (allowed as readonly string[]).includes(key));
  if (entries.length === 0) return false;
  const assignments = sql.join(entries.map(([key, value]) => sql`${sql.raw(key)} = ${value ?? null}`), sql`, `);
  const result = await db.execute(sql`UPDATE partner_conventions SET ${assignments} WHERE id = ${id} AND status = ${expected}`);
  const header = (Array.isArray(result) ? result[0] : result) as { affectedRows?: number } | undefined;
  return Number(header?.affectedRows ?? 1) > 0;
}

export async function logConventionEvent(db: Db, conventionId: number, kind: string, summary: string, actor: string | null): Promise<void> {
  try {
    await ensurePartnerConventionTables(db);
    await db.execute(sql`INSERT INTO partner_convention_events (conventionId, kind, summary, actor) VALUES (${conventionId}, ${kind.slice(0, 40)}, ${summary.slice(0, 500)}, ${actor?.slice(0, 320) ?? null})`);
  } catch (error) {
    console.error("[conventions] journal indisponible", error instanceof Error ? error.message : error);
  }
}

export async function listConventionEvents(db: Db, conventionId: number): Promise<Array<{ kind: string; summary: string; actor: string | null; createdAt: string }>> {
  await ensurePartnerConventionTables(db);
  return rowsOf(await db.execute(sql`SELECT kind, summary, actor, createdAt FROM partner_convention_events WHERE conventionId = ${conventionId} ORDER BY createdAt DESC LIMIT 100`))
    .map((row) => ({ kind: String(row.kind), summary: String(row.summary), actor: str(row.actor), createdAt: new Date(row.createdAt as string).toISOString() }));
}

/** Texte définitif (référence insérée) et son empreinte : écrit une seule fois, juste après la création, avant tout envoi. */
export async function setConventionText(db: Db, id: number, text: string, fingerprint: string): Promise<void> {
  await ensurePartnerConventionTables(db);
  await db.execute(sql`UPDATE partner_conventions SET conventionText = ${text}, fingerprint = ${fingerprint} WHERE id = ${id} AND status = 'issued' AND partnerSignedAt IS NULL`);
}

/** Convention encore ouverte (envoyée, signée ou en vigueur) pour la même organisation : évite deux conventions en parallèle. */
export async function findOpenConventionForSource(db: Db, kind: ConventionKind, sourceId: number): Promise<ConventionRow | null> {
  await ensurePartnerConventionTables(db);
  const [row] = rowsOf(await db.execute(sql`SELECT * FROM partner_conventions WHERE kind = ${kind} AND sourceId = ${sourceId} AND status IN ('issued', 'partner_signed', 'active') ORDER BY createdAt DESC LIMIT 1`));
  return row ? mapConvention(row) : null;
}
