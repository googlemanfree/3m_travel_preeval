import { randomBytes } from "node:crypto";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { universityPartnerLinks } from "../../drizzle/universityPartnershipSchema";
import { UNIVERSITY_LINK_VALIDITY_DAYS, UNIVERSITY_SPACE_PATH } from "../../shared/partnerDashboard";
import type { getDb } from "../db";
import { hashToken } from "../routers/placementPortal";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

/** Table additive créée au premier usage (même contenu que drizzle/0103_university_partner_links.sql). */
export const UNIVERSITY_PARTNER_LINKS_DDL = `CREATE TABLE IF NOT EXISTS university_partner_links (
  id INT AUTO_INCREMENT PRIMARY KEY, request_id INT NOT NULL, token_hash VARCHAR(128) NOT NULL, created_by VARCHAR(320) NULL,
  expires_at TIMESTAMP NOT NULL, revoked_at TIMESTAMP NULL, last_used_at TIMESTAMP NULL, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_university_partner_links_token (token_hash), KEY idx_university_partner_links_request (request_id)
)`;

let ensured = false;
export async function ensureUniversityPartnerLinksTable(db: Db): Promise<void> {
  if (ensured) return;
  await db.execute(sql.raw(UNIVERSITY_PARTNER_LINKS_DDL));
  ensured = true;
}
export const resetUniversityPartnerLinksGuardForTests = () => { ensured = false; };

const SITE_URL = (process.env.SITE_URL || "https://www.3mtravelagency.com").replace(/\/$/, "");
export const universitySpaceUrl = (token: string) => `${SITE_URL}${UNIVERSITY_SPACE_PATH}?token=${encodeURIComponent(token)}`;

/** Nouveau lien privé : les liens encore actifs de la même demande sont révoqués (un seul lien valable à la fois). */
export async function issueUniversityLink(db: Db, requestId: number, createdBy: string, now: Date = new Date()) {
  await ensureUniversityPartnerLinksTable(db);
  await db.update(universityPartnerLinks).set({ revokedAt: now }).where(and(eq(universityPartnerLinks.requestId, requestId), isNull(universityPartnerLinks.revokedAt)));
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(now.getTime() + UNIVERSITY_LINK_VALIDITY_DAYS * 24 * 3600 * 1000);
  await db.insert(universityPartnerLinks).values({ requestId, tokenHash: hashToken(token), createdBy: createdBy.slice(0, 320), expiresAt });
  return { token, link: universitySpaceUrl(token), expiresAt };
}

export async function revokeUniversityLinks(db: Db, requestId: number, now: Date = new Date()) {
  await ensureUniversityPartnerLinksTable(db);
  await db.update(universityPartnerLinks).set({ revokedAt: now }).where(and(eq(universityPartnerLinks.requestId, requestId), isNull(universityPartnerLinks.revokedAt)));
}

export type UniversityLinkResolution = { requestId: number; linkId: number; expiresAt: Date } | { error: "invalid" | "revoked" | "expired" };

export async function resolveUniversityLink(db: Db, token: string, now: Date = new Date()): Promise<UniversityLinkResolution> {
  await ensureUniversityPartnerLinksTable(db);
  const [link] = await db.select().from(universityPartnerLinks).where(eq(universityPartnerLinks.tokenHash, hashToken(token))).limit(1);
  if (!link) return { error: "invalid" };
  if (link.revokedAt) return { error: "revoked" };
  if (link.expiresAt.getTime() <= now.getTime()) return { error: "expired" };
  return { requestId: link.requestId, linkId: link.id, expiresAt: link.expiresAt };
}

export async function touchUniversityLink(db: Db, linkId: number, now: Date = new Date()) {
  await db.update(universityPartnerLinks).set({ lastUsedAt: now }).where(eq(universityPartnerLinks.id, linkId));
}

/** État du lien pour l'administration (jamais le jeton : il n'est montré qu'une fois, à la création). */
export async function latestUniversityLink(db: Db, requestId: number) {
  await ensureUniversityPartnerLinksTable(db);
  const [link] = await db.select().from(universityPartnerLinks).where(eq(universityPartnerLinks.requestId, requestId)).orderBy(desc(universityPartnerLinks.createdAt)).limit(1);
  return link ?? null;
}
