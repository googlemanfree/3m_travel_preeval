/**
 * Chargement des alertes de relance (dossiers bloqués, réponses université en attente) : partagé par l'écran
 * d'administration (server/routers/followUpAlerts.ts) et le rapport hebdomadaire de l'équipe. Lecture seule ;
 * le calcul est dans shared/followUpAlerts.ts.
 */
import { and, desc, eq, inArray, isNull, lte } from "drizzle-orm";
import { agencyDossiers, applications, candidates } from "../../drizzle/schema";
import { caseDocuments, cases, documentRequirements } from "../../drizzle/caseTrackingSchema";
import { studyApplications, studyInstitutions, studyIntakes, studyPrograms } from "../../drizzle/studyCatalogSchema";
import { universityPartnershipRequests } from "../../drizzle/universityPartnershipSchema";
import { buildFollowUpAlerts, type FollowUpDossierInput, type FollowUpStudyInput } from "../../shared/followUpAlerts";
import type { getDb } from "../db";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;
const DAY = 24 * 60 * 60 * 1000;

const safe = async <T,>(promise: Promise<T>, fallback: T, label: string): Promise<T> => {
  try { return await promise; } catch (error) { console.warn(`[relances] ${label} indisponible :`, (error as Error)?.message ?? error); return fallback; }
};

const maxTime = (...values: Array<Date | string | null | undefined>): Date | null => {
  const times = values.map((value) => (value ? new Date(value).getTime() : NaN)).filter((value) => Number.isFinite(value));
  return times.length ? new Date(Math.max(...times)) : null;
};

export async function loadFollowUpAlerts(db: Db, options: { staleDays: number; now?: Date; limit?: number }) {
  const now = options.now ?? new Date();
  const staleDays = options.staleDays;
  const staleBefore = new Date(now.getTime() - staleDays * DAY);

  const [onlineRows, agencyRows] = await Promise.all([
    safe(db.select({ id: applications.id, reference: applications.dossierNumber, fullName: applications.fullName, status: applications.dossierStatus, destination: applications.destination, phone: applications.whatsappNumber, createdAt: applications.createdAt, lastStatusAt: applications.lastStatusUpdateAt, updatedAt: applications.updatedAt })
      .from(applications).where(and(isNull(applications.deletedAt), lte(applications.updatedAt, staleBefore))).limit(20000), [], "dossiers en ligne"),
    safe(db.select({ id: agencyDossiers.id, fullName: agencyDossiers.fullName, status: agencyDossiers.status, destination: agencyDossiers.destination, phone: agencyDossiers.phone, createdAt: agencyDossiers.createdAt, lastStatusAt: agencyDossiers.lastStatusChangeAt, updatedAt: agencyDossiers.updatedAt })
      .from(agencyDossiers).where(and(isNull(agencyDossiers.deletedAt), lte(agencyDossiers.updatedAt, staleBefore))).limit(20000), [], "dossiers agence"),
  ]);

  // Pièces « à fournir » / « à corriger » des dossiers opérationnels liés à ces dossiers.
  const onlineIds = onlineRows.map((row) => row.id), agencyIds = agencyRows.map((row) => row.id);
  const caseRows = [
    ...(onlineIds.length ? await safe(db.select({ id: cases.id, onlineId: cases.legacyApplicationId, agencyId: cases.legacyAgencyDossierId }).from(cases).where(inArray(cases.legacyApplicationId, onlineIds)), [], "dossiers opérationnels") : []),
    ...(agencyIds.length ? await safe(db.select({ id: cases.id, onlineId: cases.legacyApplicationId, agencyId: cases.legacyAgencyDossierId }).from(cases).where(inArray(cases.legacyAgencyDossierId, agencyIds)), [], "dossiers opérationnels") : []),
  ];
  const caseIds = caseRows.map((row) => row.id);
  const [requirementRows, uploads] = caseIds.length ? await Promise.all([
    safe(db.select({ caseId: documentRequirements.caseId, documentType: documentRequirements.documentType, status: documentRequirements.status, isRequired: documentRequirements.isRequired, requestedAt: documentRequirements.requestedAt, validatedAt: documentRequirements.validatedAt, rejectedAt: documentRequirements.rejectedAt })
      .from(documentRequirements).where(inArray(documentRequirements.caseId, caseIds)), [], "pièces demandées"),
    safe(db.select({ caseId: caseDocuments.caseId, uploadedAt: caseDocuments.uploadedAt }).from(caseDocuments).where(inArray(caseDocuments.caseId, caseIds)), [], "pièces déposées"),
  ]) : [[], []];
  const caseByRef = new Map<string, number>();
  for (const row of caseRows) {
    if (row.onlineId) caseByRef.set(`online_${row.onlineId}`, row.id);
    if (row.agencyId) caseByRef.set(`agency_${row.agencyId}`, row.id);
  }
  const docsFor = (ref: string) => {
    const caseId = caseByRef.get(ref);
    if (!caseId) return { missing: [] as string[], lastActivity: null as Date | null };
    const rows = requirementRows.filter((row) => row.caseId === caseId);
    const missing = rows.filter((row) => row.isRequired && (row.status === "pending" || row.status === "rejected")).map((row) => row.documentType);
    const lastActivity = maxTime(...rows.flatMap((row) => [row.requestedAt, row.validatedAt, row.rejectedAt]), ...uploads.filter((row) => row.caseId === caseId).map((row) => row.uploadedAt));
    return { missing, lastActivity };
  };

  const phoneByRef = new Map<string, string>();
  const dossiers: FollowUpDossierInput[] = [];
  for (const row of onlineRows) {
    const ref = `online_${row.id}`;
    const docs = docsFor(ref);
    phoneByRef.set(ref, row.phone ?? "");
    dossiers.push({ ref, reference: row.reference, fullName: row.fullName, status: row.status, destination: row.destination, createdAt: row.createdAt, lastStatusAt: row.lastStatusAt, updatedAt: row.updatedAt, missingDocuments: docs.missing, lastDocumentActivityAt: docs.lastActivity });
  }
  for (const row of agencyRows) {
    const ref = `agency_${row.id}`;
    const docs = docsFor(ref);
    phoneByRef.set(ref, row.phone ?? "");
    dossiers.push({ ref, reference: `3M-AGN-${row.id.toString().padStart(4, "0")}`, fullName: row.fullName, status: row.status ?? "", destination: row.destination, createdAt: row.createdAt, lastStatusAt: row.lastStatusAt, updatedAt: row.updatedAt, missingDocuments: docs.missing, lastDocumentActivityAt: docs.lastActivity });
  }

  // Candidatures études déposées auprès de l'établissement, sans nouvelle depuis N jours.
  const studyRows = await safe(db.select({
    applicationId: studyApplications.id, candidateId: studyApplications.candidateId, status: studyApplications.status, lastStatusAt: studyApplications.lastStatusAt, submittedAt: studyApplications.submittedAt,
    institutionReference: studyApplications.institutionReference, candidateName: candidates.fullName, intakeLabel: studyIntakes.label, programName: studyPrograms.name, institutionId: studyInstitutions.id, institutionName: studyInstitutions.name,
  })
    .from(studyApplications)
    .innerJoin(studyIntakes, eq(studyIntakes.id, studyApplications.intakeId))
    .innerJoin(studyPrograms, eq(studyPrograms.id, studyIntakes.programId))
    .innerJoin(studyInstitutions, eq(studyInstitutions.id, studyPrograms.institutionId))
    .innerJoin(candidates, eq(candidates.id, studyApplications.candidateId))
    .where(and(eq(studyApplications.status, "submitted_to_institution"), lte(studyApplications.lastStatusAt, staleBefore)))
    .orderBy(desc(studyApplications.lastStatusAt)).limit(500), [], "candidatures études");
  const studies: FollowUpStudyInput[] = studyRows.map((row) => ({ ...row, candidateName: row.candidateName ?? "Candidat" }));

  // Contact de l'établissement : la demande de partenariat rattachée à l'établissement (table créée au premier usage, peut manquer).
  const institutionIds = Array.from(new Set(studyRows.map((row) => row.institutionId)));
  const contacts = institutionIds.length
    ? await safe(db.select({ institutionId: universityPartnershipRequests.linkedInstitutionId, email: universityPartnershipRequests.email, status: universityPartnershipRequests.status, updatedAt: universityPartnershipRequests.updatedAt })
      .from(universityPartnershipRequests).where(inArray(universityPartnershipRequests.linkedInstitutionId, institutionIds)).orderBy(desc(universityPartnershipRequests.updatedAt)), [], "contacts établissements")
    : [];
  const contactByInstitution = new Map<number, string>();
  for (const contact of contacts) if (contact.institutionId && contact.status !== "declined" && !contactByInstitution.has(contact.institutionId)) contactByInstitution.set(contact.institutionId, contact.email);
  const institutionByApplication = new Map(studyRows.map((row) => [row.applicationId, row.institutionId] as const));

  const { alerts, counts } = buildFollowUpAlerts({ now, staleDays, dossiers, studyApplications: studies, limit: options.limit });
  return { now, alerts, counts, phoneByRef, contactByInstitution, institutionByApplication };
}
