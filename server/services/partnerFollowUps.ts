/**
 * Suivi des partenaires : lit les dossiers ouverts (protocoles, conventions, profils présentés, demandes, rappels prévus),
 * envoie une relance et tient l'historique du dossier concerné à jour.
 */
import { randomBytes } from "node:crypto";
import { and, desc, eq, inArray, isNull, lte, ne } from "drizzle-orm";
import { candidatePlacementConsents, partnerProfiles, partnershipApplications, partnershipEvents, placementAccessRequests, placementCandidateProfiles, placementOrganizations, placementProfileSubmissions } from "../../drizzle/schema";
import { universityPartnershipRequests } from "../../drizzle/universityPartnershipSchema";
import { escapeBrandHtml, renderBrandedEmailHtml } from "../../shared/brandHtml";
import { CONVENTION_ROUTES, CONVENTION_SIGNING_VALIDITY_DAYS, conventionReference } from "../../shared/partnerConvention";
import { PARTNER_ROUTES } from "../../shared/partnerModule";
import { PARTNERSHIP_ROUTES, PARTNERSHIP_SIGNING_VALIDITY_DAYS, partnershipReference } from "../../shared/partnershipProgram";
import { buildPartnerRelanceEmail, isPartnerRelanceKind, partnerLanguageFor, type PartnerItem, type PartnerLanguage } from "../../shared/partnerRelance";
import { sendEmail } from "../_core/email";
import { logger } from "../_core/logger";
import type { getDb } from "../db";
import { hashToken } from "../routers/placementPortal";
import { listConventions, logConventionEvent, updateConventionIfStatus } from "./partnerConventionStore";
import { logPartnerInteraction } from "./partnerProfiles";
import { insertPartnerLog, markPartnerLogFailed } from "./partnerRelanceStore";
import { ensureUniversityRequestsTable } from "./universityPartnershipStore";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

const DAY_MS = 24 * 60 * 60 * 1000;
const siteUrl = () => (process.env.SITE_URL || "https://www.3mtravelagency.com").replace(/\/+$/, "");

/** Une source indisponible (table absente, migration en attente) ne masque jamais les autres. */
async function source(label: string, work: () => Promise<PartnerItem[]>): Promise<{ items: PartnerItem[]; failed: string | null }> {
  try {
    return { items: await work(), failed: null };
  } catch (error) {
    logger.error("partner_followups.source_failed", { label }, error);
    return { items: [], failed: label };
  }
}

async function partnershipItems(db: Db): Promise<PartnerItem[]> {
  const rows = await db.select().from(partnershipApplications).where(inArray(partnershipApplications.status, ["submitted", "in_review", "protocol_issued", "partner_signed"])).orderBy(desc(partnershipApplications.createdAt)).limit(300);
  return rows.map((row): PartnerItem => {
    const base = {
      partnerName: row.kind === "travel_agency" ? row.companyName || row.contactName : row.contactName, contactName: row.contactName, contactEmail: row.email, contactPhone: row.phone,
      country: row.country, reference: partnershipReference(row.id, row.createdAt), profileCodes: [], language: partnerLanguageFor(row.country), anchor: "admin-partnership", expiresAt: null,
    };
    if (row.status === "protocol_issued") {
      const since = row.protocolIssuedAt ?? row.createdAt;
      return { ...base, key: `protocole:${row.id}`, kind: "protocole", waitingOn: "partner", since, clockFrom: since, expiresAt: row.signTokenExpiresAt, detail: "Protocole envoyé, pas encore signé." };
    }
    if (row.status === "partner_signed") {
      const since = row.partnerSignedAt ?? row.updatedAt;
      return { ...base, key: `contresignature:protocole-${row.id}`, kind: "contresignature", waitingOn: "agency", since, clockFrom: since, detail: "Protocole signé par le partenaire : contresignature de 3M attendue." };
    }
    return { ...base, key: `candidature:${row.id}`, kind: "candidature", waitingOn: "agency", since: row.createdAt, clockFrom: row.createdAt, detail: row.status === "in_review" ? "Candidature en vérification, sans décision." : "Candidature reçue, pas encore étudiée." };
  });
}

async function conventionItems(db: Db): Promise<PartnerItem[]> {
  const rows = [...(await listConventions(db, { status: "issued" })), ...(await listConventions(db, { status: "partner_signed" }))];
  return rows.map((row): PartnerItem => {
    const issued = row.status === "issued";
    const since = issued ? row.createdAt : row.partnerSignedAt ?? row.createdAt;
    return {
      key: issued ? `convention:${row.id}` : `contresignature:convention-${row.id}`, kind: issued ? "convention" : "contresignature", waitingOn: issued ? "partner" : "agency",
      partnerName: row.partyName, contactName: row.contactName, contactEmail: row.contactEmail, contactPhone: null, country: row.partyCountry, reference: conventionReference(row.id, row.createdAt),
      detail: issued ? "Convention envoyée, pas encore signée." : "Convention signée par le partenaire : contresignature de 3M attendue.",
      since, clockFrom: since, expiresAt: issued ? row.signTokenExpiresAt : null, profileCodes: [], language: partnerLanguageFor(row.partyCountry), anchor: "admin-partner-conventions",
    };
  });
}

/** Un employeur = une ligne, même avec plusieurs profils en attente. Profil archivé ou consentement retiré : jamais relancé. */
async function profileItems(db: Db): Promise<PartnerItem[]> {
  const rows = await db.select({ submission: placementProfileSubmissions, organization: placementOrganizations, code: placementCandidateProfiles.profileCode })
    .from(placementProfileSubmissions)
    .innerJoin(placementOrganizations, eq(placementProfileSubmissions.organizationId, placementOrganizations.id))
    .innerJoin(placementCandidateProfiles, eq(placementProfileSubmissions.profileId, placementCandidateProfiles.id))
    .innerJoin(candidatePlacementConsents, eq(candidatePlacementConsents.candidateId, placementCandidateProfiles.candidateId))
    .where(and(inArray(placementProfileSubmissions.status, ["submitted", "under_review"]), eq(placementOrganizations.verificationStatus, "verified"), isNull(placementCandidateProfiles.archivedAt), eq(candidatePlacementConsents.status, "granted")))
    .orderBy(placementProfileSubmissions.submittedAt).limit(1000);
  const groups = new Map<number, typeof rows>();
  for (const row of rows) groups.set(row.organization.id, [...(groups.get(row.organization.id) ?? []), row]);
  const ids = Array.from(groups.keys());
  const requests = ids.length ? await db.select({ organizationId: placementAccessRequests.organizationId, contactFullName: placementAccessRequests.contactFullName, contactPhone: placementAccessRequests.contactPhone }).from(placementAccessRequests).where(inArray(placementAccessRequests.organizationId, ids)).orderBy(desc(placementAccessRequests.createdAt)) : [];
  return Array.from(groups.values()).map((group): PartnerItem => {
    const organization = group[0].organization;
    const contact = requests.find((request) => request.organizationId === organization.id);
    const moments = group.map((row) => (row.submission.lastResponseAt ?? row.submission.submittedAt).getTime());
    const codes = Array.from(new Set(group.map((row) => row.code)));
    const studied = group.filter((row) => row.submission.status === "under_review").length;
    return {
      key: `profil:${organization.id}`, kind: "profil", waitingOn: "partner", partnerName: organization.legalName, contactName: contact?.contactFullName ?? "", contactEmail: organization.contactEmail, contactPhone: contact?.contactPhone ?? null,
      country: organization.country, reference: null, detail: `${codes.length} profil(s) sans décision : ${codes.slice(0, 5).join(", ")}${codes.length > 5 ? "…" : ""}${studied ? ` (${studied} en cours d'étude)` : ""}.`,
      since: new Date(Math.min(...moments)), clockFrom: new Date(Math.max(...moments)), expiresAt: null, profileCodes: codes, language: partnerLanguageFor(organization.country), anchor: "admin-placement-pipeline",
    };
  });
}

async function universityItems(db: Db): Promise<PartnerItem[]> {
  await ensureUniversityRequestsTable(db);
  const rows = await db.select().from(universityPartnershipRequests).where(inArray(universityPartnershipRequests.status, ["submitted", "in_review"])).orderBy(desc(universityPartnershipRequests.createdAt)).limit(200);
  return rows.map((row): PartnerItem => ({
    key: `etablissement:${row.id}`, kind: "etablissement", waitingOn: "agency", partnerName: row.institutionName, contactName: row.contactName, contactEmail: row.email, contactPhone: row.phone, country: row.countryCode, reference: null,
    detail: row.status === "in_review" ? "Demande de partenariat en cours d'étude." : "Demande de partenariat reçue, sans réponse.", since: row.createdAt, clockFrom: row.createdAt, expiresAt: null, profileCodes: [], language: row.locale === "en" ? "en" : "fr", anchor: "university",
  }));
}

async function accessItems(db: Db): Promise<PartnerItem[]> {
  const rows = await db.select().from(placementAccessRequests).where(inArray(placementAccessRequests.status, ["pending", "under_review"])).orderBy(desc(placementAccessRequests.createdAt)).limit(200);
  return rows.map((row): PartnerItem => ({
    key: `acces:${row.id}`, kind: "acces", waitingOn: "agency", partnerName: row.legalName, contactName: row.contactFullName, contactEmail: row.contactEmail, contactPhone: row.contactPhone, country: row.country, reference: null,
    detail: row.status === "under_review" ? "Demande d'accès en vérification, sans décision." : "Demande d'accès au portail recruteurs, sans réponse.", since: row.createdAt, clockFrom: row.createdAt, expiresAt: null, profileCodes: [], language: partnerLanguageFor(row.country), anchor: "admin-placement-pipeline",
  }));
}

/** Date « Prochaine relance » saisie par un agent dans la fiche partenaire : jusqu'ici personne n'était prévenu le jour venu. */
async function plannedItems(db: Db, now: Date): Promise<PartnerItem[]> {
  const rows = await db.select({ profile: partnerProfiles, organization: placementOrganizations }).from(partnerProfiles)
    .innerJoin(placementOrganizations, eq(partnerProfiles.organizationId, placementOrganizations.id))
    .where(and(lte(partnerProfiles.nextFollowUpAt, now), ne(partnerProfiles.relationshipStatus, "suspended"))).limit(200);
  return rows.map(({ profile, organization }): PartnerItem => {
    const since = profile.nextFollowUpAt ?? now;
    return {
      key: `suivi:${organization.id}`, kind: "suivi", waitingOn: "agency", partnerName: organization.legalName, contactName: profile.primaryContactName ?? "", contactEmail: profile.primaryContactEmail || organization.contactEmail, contactPhone: profile.primaryContactPhone,
      country: organization.country, reference: null, detail: `Rappel prévu${profile.ownerAdminLabel ? `, responsable : ${profile.ownerAdminLabel}` : ""}.`, since, clockFrom: since, expiresAt: null, profileCodes: [], language: partnerLanguageFor(organization.country), anchor: "admin-partner-module",
    };
  });
}

export async function loadPartnerItems(db: Db, now = new Date()): Promise<{ items: PartnerItem[]; failedSources: string[] }> {
  const results = await Promise.all([
    source("protocoles", () => partnershipItems(db)),
    source("conventions", () => conventionItems(db)),
    source("profils présentés", () => profileItems(db)),
    source("établissements", () => universityItems(db)),
    source("accès recruteurs", () => accessItems(db)),
    source("rappels prévus", () => plannedItems(db, now)),
  ]);
  return { items: results.flatMap((result) => result.items), failedSources: results.flatMap((result) => (result.failed ? [result.failed] : [])) };
}

/** Trace dans l'historique propre au dossier (protocole, convention, fiche partenaire). Ne fait jamais échouer le geste. */
export async function traceInPartnerFile(db: Db, item: PartnerItem, summary: string, actor: string, channel: "email" | "call" | "note" = "note"): Promise<void> {
  const id = Number(/(\d+)$/.exec(item.key)?.[1] ?? 0);
  if (!id) return;
  try {
    if (item.anchor === "admin-partnership") await db.insert(partnershipEvents).values({ applicationId: id, kind: "relance", summary: summary.slice(0, 500), actor: actor.slice(0, 320) });
    else if (item.anchor === "admin-partner-conventions") await logConventionEvent(db, id, "relance", summary, actor);
    else if (item.kind === "profil" || item.kind === "suivi") await logPartnerInteraction(db, { organizationId: id, kind: channel, summary: `${summary} (${actor})` });
  } catch (error) {
    logger.error("partner_followups.trace_failed", { key: item.key }, error);
  }
}

export function renderPartnerRelance(item: PartnerItem, options: { language?: PartnerLanguage; message?: string | null; expiresAt?: Date | null; url: string }): { subject: string; html: string } {
  if (!isPartnerRelanceKind(item.kind)) throw new Error("Aucune relance pour ce type de suivi.");
  const mail = buildPartnerRelanceEmail({ kind: item.kind, language: options.language ?? item.language, partnerName: item.partnerName, contactName: item.contactName, reference: item.reference, since: item.since, expiresAt: options.expiresAt ?? item.expiresAt, profileCodes: item.profileCodes, message: options.message });
  return {
    subject: mail.subject,
    html: renderBrandedEmailHtml({ title: mail.title, reference: item.reference, preheader: mail.paragraphs[1]?.slice(0, 140), bodyHtml: mail.paragraphs.map((line) => `<p>${escapeBrandHtml(line)}</p>`).join(""), cta: { label: mail.ctaLabel, url: options.url }, noteHtml: escapeBrandHtml(mail.note) }),
  };
}

const validityDays = (item: PartnerItem) => (item.kind === "protocole" ? PARTNERSHIP_SIGNING_VALIDITY_DAYS : CONVENTION_SIGNING_VALIDITY_DAYS);
/** Relance manuelle : le lien repart pour sa durée complète (comme « Renvoyer le lien »). Automatique : l'échéance ne bouge pas. */
export const relanceExpiry = (item: PartnerItem, origin: "auto" | "manual", now: Date): Date | null =>
  item.kind === "profil" ? null : origin === "manual" || !item.expiresAt ? new Date(now.getTime() + validityDays(item) * DAY_MS) : item.expiresAt;

export function relanceUrl(item: PartnerItem, token: string): string {
  if (item.kind === "profil") return `${siteUrl()}${PARTNER_ROUTES.login}`;
  return `${siteUrl()}${item.kind === "protocole" ? PARTNERSHIP_ROUTES.sign : CONVENTION_ROUTES.sign}?token=${encodeURIComponent(token)}`;
}

/**
 * Envoie une relance. Ordre voulu :
 *  1. la trace est écrite avant l'envoi : si le journal est indisponible, rien ne part (jamais de relance en double) ;
 *  2. l'ancien lien de signature n'est remplacé qu'après un envoi réussi : un e-mail en échec ne prive pas le partenaire de son lien.
 */
export async function sendPartnerRelance(db: Db, item: PartnerItem, options: { origin: "auto" | "manual"; actor: string; step: number; language?: PartnerLanguage; message?: string | null; now?: Date }): Promise<{ sent: boolean; error?: string }> {
  const now = options.now ?? new Date();
  const token = randomBytes(32).toString("base64url");
  const expiresAt = relanceExpiry(item, options.origin, now);
  const mail = renderPartnerRelance(item, { language: options.language, message: options.message, expiresAt, url: relanceUrl(item, token) });
  const logId = await insertPartnerLog(db, { item, entry: "relance", status: "sent", step: options.step, note: options.message?.trim() || null, actor: options.actor });
  try {
    await sendEmail({ to: item.contactEmail.trim(), subject: mail.subject, html: mail.html });
  } catch (error) {
    const reason = error instanceof Error ? error.message : "échec d'envoi";
    await markPartnerLogFailed(db, logId, reason);
    logger.error("partner_followups.email_failed", { key: item.key }, error);
    return { sent: false, error: reason };
  }
  const id = Number(item.key.split(":")[1]);
  if (item.kind === "protocole") {
    await db.update(partnershipApplications).set({ signTokenHash: hashToken(token), signTokenExpiresAt: expiresAt }).where(and(eq(partnershipApplications.id, id), eq(partnershipApplications.status, "protocol_issued")));
  } else if (item.kind === "convention") {
    await updateConventionIfStatus(db, id, "issued", { signTokenHash: hashToken(token), signTokenExpiresAt: expiresAt });
  }
  await traceInPartnerFile(db, item, `Relance n° ${options.step} envoyée par e-mail à ${item.contactEmail}.`, options.actor, "email");
  return { sent: true };
}
