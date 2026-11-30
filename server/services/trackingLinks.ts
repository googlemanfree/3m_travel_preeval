/**
 * Liens privés « Où en est mon dossier ? » : un jeton aléatoire de 192 bits remis au client ; seule son empreinte (SHA-256) est conservée.
 * Un seul lien actif par dossier (un nouveau remplace l'ancien), expiration à 90 jours, révocation immédiate.
 * Stockage dans agency_settings, sans migration. La vue publique ne lit que des données déjà montrables à un proche (shared/dossierTracking.ts).
 */
import crypto from "node:crypto";
import { and, count, eq, isNull, sql } from "drizzle-orm";
import { agencyDossiers, applications, candidateFiles, candidates } from "../../drizzle/schema";
import { dossierStageOf } from "../../shared/dossierStages";
import { TRACKING_LINK_DAYS, TRACKING_TOKEN_PATTERN, buildTrackingView, type TrackingView } from "../../shared/dossierTracking";
import { summarizeCountryProcedureChecklist } from "../../shared/countryProcedureChecklist";
import { completenessFromChecklist } from "../../shared/procedureWorkflow";
import type { getDb } from "../db";
import { readDraftSetting, writeDraftSetting } from "./documentDrafts";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;
type LinkRecord = { ref: string; createdAt: string; expiresAt: string; by: string };

const hashOf = (token: string) => crypto.createHash("sha256").update(token).digest("hex");
const linkKey = (token: string) => `track:${hashOf(token)}`;
const refKey = (ref: string) => `track_ref:${ref}`;
export const isTrackableRef = (ref: string) => /^(online|agency|account)_\d{1,10}$/.test(ref);

export async function issueTrackingLink(db: Db, input: { ref: string; by: string }, now = new Date()): Promise<{ token: string; expiresAt: string }> {
  if (!isTrackableRef(input.ref)) throw new Error("Référence de dossier invalide.");
  // L'ancien lien de ce dossier est révoqué : un seul lien actif à la fois.
  await revokeTrackingLink(db, input.ref);
  const token = crypto.randomBytes(24).toString("base64url");
  const record: LinkRecord = { ref: input.ref, createdAt: now.toISOString(), expiresAt: new Date(now.getTime() + TRACKING_LINK_DAYS * 86_400_000).toISOString(), by: input.by };
  await writeDraftSetting(db, linkKey(token), JSON.stringify(record));
  await writeDraftSetting(db, refKey(input.ref), hashOf(token));
  return { token, expiresAt: record.expiresAt };
}

export async function revokeTrackingLink(db: Db, ref: string): Promise<boolean> {
  const hash = await readDraftSetting(db, refKey(ref));
  if (!hash) return false;
  await writeDraftSetting(db, `track:${hash}`, "");
  await writeDraftSetting(db, refKey(ref), "");
  return true;
}

/** Dossier désigné par ce jeton, ou null (inconnu, expiré, révoqué ou mal formé : une seule réponse, aucun détail). */
export async function resolveTrackingToken(db: Db, token: string, now = new Date()): Promise<string | null> {
  if (!TRACKING_TOKEN_PATTERN.test(token)) return null;
  try {
    const record = JSON.parse((await readDraftSetting(db, linkKey(token))) || "null") as LinkRecord | null;
    if (!record?.ref || !isTrackableRef(record.ref) || new Date(record.expiresAt).getTime() <= now.getTime()) return null;
    return record.ref;
  } catch { return null; }
}

/** Vue publique du dossier (aucune donnée de contact, de paiement ou interne). */
export async function loadTrackingView(db: Db, ref: string): Promise<TrackingView | null> {
  const [source, rawId] = ref.split("_");
  const id = Number(rawId);
  let base: { fullName: string; email: string; status: string | null; destination: string | null; visaType: string | null; updatedAt: Date | null; candidateId: number | null } | null = null;
  if (source === "online") {
    const [row] = await db.select({ fullName: applications.fullName, email: applications.email, status: applications.dossierStatus, destination: applications.destination, visaType: applications.visaType, updatedAt: applications.lastStatusUpdateAt, createdAt: applications.createdAt, candidateId: applications.candidateId }).from(applications).where(and(eq(applications.id, id), isNull(applications.deletedAt))).limit(1);
    if (row) base = { ...row, updatedAt: row.updatedAt ?? row.createdAt };
  } else if (source === "agency") {
    const [row] = await db.select({ fullName: agencyDossiers.fullName, email: agencyDossiers.email, status: agencyDossiers.status, destination: agencyDossiers.destination, visaType: agencyDossiers.visaType, updatedAt: agencyDossiers.lastStatusChangeAt, createdAt: agencyDossiers.createdAt }).from(agencyDossiers).where(and(eq(agencyDossiers.id, id), isNull(agencyDossiers.deletedAt))).limit(1);
    if (row) base = { ...row, updatedAt: row.updatedAt ?? row.createdAt, candidateId: null };
  } else {
    const [row] = await db.select({ fullName: candidates.fullName, email: candidates.email, status: candidates.dossierStatus, destination: candidates.destination, visaType: candidates.visaType, createdAt: candidates.createdAt, candidateId: candidates.id }).from(candidates).where(and(eq(candidates.id, id), isNull(candidates.deletedAt))).limit(1);
    if (row) base = { ...row, updatedAt: row.createdAt };
  }
  if (!base) return null;
  let candidateId = base.candidateId;
  if (!candidateId) {
    const [account] = await db.select({ id: candidates.id }).from(candidates).where(sql`LOWER(${candidates.email}) = ${base.email.toLowerCase()}`).limit(1);
    candidateId = account?.id ?? null;
  }
  let missing: string[] = [], toReplace: string[] = [], pendingReview = 0;
  if (candidateId) {
    const files = await db.select({ fileType: candidateFiles.fileType, fileName: candidateFiles.fileName, status: candidateFiles.status }).from(candidateFiles).where(eq(candidateFiles.candidateId, candidateId));
    const checklist = completenessFromChecklist(summarizeCountryProcedureChecklist({ destination: base.destination, procedureType: base.visaType, documents: files.map((file) => ({ documentType: file.fileType, documentName: file.fileName, status: file.status })) }));
    missing = checklist.missing; toReplace = checklist.toReplace;
    const [pending] = await db.select({ n: count() }).from(candidateFiles).where(and(eq(candidateFiles.candidateId, candidateId), eq(candidateFiles.status, "uploaded")));
    pendingReview = Number(pending?.n ?? 0);
  }
  return buildTrackingView({ fullName: base.fullName, stage: dossierStageOf(base.status), destination: base.destination, visaType: base.visaType, updatedAt: base.updatedAt, missing, toReplace, pendingReview });
}
