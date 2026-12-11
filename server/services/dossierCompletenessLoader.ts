/**
 * Complétude des dossiers d'une page de la liste des candidats (au plus 100 références à la fois).
 * Lecture seule. Les pièces viennent des mêmes tables que la fiche 360 ; le calcul est dans shared/dossierCompleteness.ts.
 * Aucune donnée de contact n'est renvoyée : seulement le score et les noms de pièces.
 */
import { and, inArray, isNull, or } from "drizzle-orm";
import { agencyDossierDocuments, agencyDossiers, applications, candidateFiles, candidates, clientDocuments } from "../../drizzle/schema";
import { caseDocuments, cases, documentRequirements } from "../../drizzle/caseTrackingSchema";
import { computeDossierCompleteness, type CompletenessSources, type DossierCompleteness } from "../../shared/dossierCompleteness";
import type { getDb } from "../db";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

export const COMPLETENESS_REF_PATTERN = /^(online|agency|account)_\d{1,10}$/;

const firstPreferred = (value: string | null | undefined): string | null => {
  if (!value) return null;
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) && typeof parsed[0] === "string" && parsed[0].trim() ? parsed[0].trim() : null;
  } catch {
    return null;
  }
};

const safe = async <T,>(promise: Promise<T>, fallback: T): Promise<T> => {
  try { return await promise; } catch (error) { console.warn("[complétude] lecture partielle :", (error as Error)?.message ?? error); return fallback; }
};

export async function loadDossierCompleteness(db: Db, refs: string[]): Promise<Record<string, DossierCompleteness | null>> {
  const valid = Array.from(new Set(refs.filter((ref) => COMPLETENESS_REF_PATTERN.test(ref)))).slice(0, 100);
  const idsOf = (prefix: string) => valid.filter((ref) => ref.startsWith(`${prefix}_`)).map((ref) => Number(ref.split("_")[1]));
  const onlineIds = idsOf("online"), agencyIds = idsOf("agency"), accountIds = idsOf("account");
  if (!valid.length) return {};

  const [onlineRows, agencyRows, accountRows] = await Promise.all([
    onlineIds.length ? safe(db.select({ id: applications.id, email: applications.email, destination: applications.destination, visaType: applications.visaType }).from(applications).where(inArray(applications.id, onlineIds)), []) : [],
    agencyIds.length ? safe(db.select({ id: agencyDossiers.id, email: agencyDossiers.email, destination: agencyDossiers.destination, visaType: agencyDossiers.visaType }).from(agencyDossiers).where(inArray(agencyDossiers.id, agencyIds)), []) : [],
    accountIds.length ? safe(db.select({ id: candidates.id, email: candidates.email, destination: candidates.destination, preferred: candidates.preferredDestinations, visaType: candidates.visaType }).from(candidates).where(inArray(candidates.id, accountIds)), []) : [],
  ]);

  // Comptes candidats des dossiers (même adresse e-mail) : leurs fichiers d'espace comptent aussi.
  const emails = Array.from(new Set([...onlineRows, ...agencyRows].map((row) => String(row.email ?? "").trim().toLowerCase()).filter(Boolean)));
  const linkedAccounts = emails.length ? await safe(db.select({ id: candidates.id, email: candidates.email }).from(candidates).where(and(isNull(candidates.deletedAt), inArray(candidates.email, emails))), []) : [];
  const accountByEmail = new Map(linkedAccounts.map((row) => [row.email.trim().toLowerCase(), row.id] as const));
  const allAccountIds = Array.from(new Set([...accountIds, ...linkedAccounts.map((row) => row.id)]));

  const caseConditions = [
    onlineIds.length ? inArray(cases.legacyApplicationId, onlineIds) : undefined,
    agencyIds.length ? inArray(cases.legacyAgencyDossierId, agencyIds) : undefined,
    accountIds.length ? and(inArray(cases.candidateId, accountIds), isNull(cases.legacyApplicationId), isNull(cases.legacyAgencyDossierId)) : undefined,
  ].filter(Boolean);
  const caseRows = caseConditions.length
    ? await safe(db.select({ id: cases.id, candidateId: cases.candidateId, legacyApplicationId: cases.legacyApplicationId, legacyAgencyDossierId: cases.legacyAgencyDossierId }).from(cases).where(caseConditions.length === 1 ? caseConditions[0] : or(...caseConditions)), [])
    : [];
  const caseIds = caseRows.map((row) => row.id);

  const [caseDocs, requirementRows, clientDocs, agencyDocs, files] = await Promise.all([
    caseIds.length ? safe(db.select({ caseId: caseDocuments.caseId, documentType: caseDocuments.documentType, fileName: caseDocuments.fileName, reviewStatus: caseDocuments.reviewStatus }).from(caseDocuments).where(inArray(caseDocuments.caseId, caseIds)), []) : [],
    caseIds.length ? safe(db.select({ caseId: documentRequirements.caseId, documentType: documentRequirements.documentType, status: documentRequirements.status }).from(documentRequirements).where(inArray(documentRequirements.caseId, caseIds)), []) : [],
    onlineIds.length ? safe(db.select({ evaluationId: clientDocuments.evaluationId, documentType: clientDocuments.documentType, documentName: clientDocuments.documentName, verificationStatus: clientDocuments.verificationStatus, status: clientDocuments.status }).from(clientDocuments).where(inArray(clientDocuments.evaluationId, onlineIds)), []) : [],
    agencyIds.length ? safe(db.select({ dossierId: agencyDossierDocuments.dossierId, documentType: agencyDossierDocuments.documentType, documentName: agencyDossierDocuments.documentName, verificationStatus: agencyDossierDocuments.verificationStatus }).from(agencyDossierDocuments).where(inArray(agencyDossierDocuments.dossierId, agencyIds)), []) : [],
    allAccountIds.length ? safe(db.select({ candidateId: candidateFiles.candidateId, fileType: candidateFiles.fileType, fileName: candidateFiles.fileName, status: candidateFiles.status }).from(candidateFiles).where(inArray(candidateFiles.candidateId, allAccountIds)), []) : [],
  ]);

  const caseOf = (ref: string, id: number) => caseRows.find((row) => (ref === "online" ? row.legacyApplicationId === id : ref === "agency" ? row.legacyAgencyDossierId === id : row.candidateId === id && !row.legacyApplicationId && !row.legacyAgencyDossierId));
  const sourcesFor = (kind: "online" | "agency" | "account", id: number, accountId: number | null): CompletenessSources => {
    const caseId = caseOf(kind, id)?.id ?? null;
    return {
      caseDocuments: caseId ? caseDocs.filter((row) => row.caseId === caseId) : [],
      requirements: caseId ? requirementRows.filter((row) => row.caseId === caseId) : [],
      clientDocuments: kind === "online" ? clientDocs.filter((row) => row.evaluationId === id) : [],
      agencyDocuments: kind === "agency" ? agencyDocs.filter((row) => row.dossierId === id) : [],
      candidateFiles: accountId ? files.filter((row) => row.candidateId === accountId).map((row) => ({ fileType: row.fileType, fileName: row.fileName, status: row.status })) : [],
    };
  };

  const result: Record<string, DossierCompleteness | null> = {};
  for (const row of onlineRows) result[`online_${row.id}`] = computeDossierCompleteness({ destination: row.destination, procedureType: row.visaType, ...sourcesFor("online", row.id, accountByEmail.get(String(row.email ?? "").trim().toLowerCase()) ?? null) });
  for (const row of agencyRows) result[`agency_${row.id}`] = computeDossierCompleteness({ destination: row.destination, procedureType: row.visaType, ...sourcesFor("agency", row.id, accountByEmail.get(String(row.email ?? "").trim().toLowerCase()) ?? null) });
  for (const row of accountRows) result[`account_${row.id}`] = computeDossierCompleteness({ destination: firstPreferred(row.preferred) ?? row.destination, procedureType: row.visaType, ...sourcesFor("account", row.id, row.id) });
  for (const ref of valid) if (!(ref in result)) result[ref] = null;
  return result;
}
