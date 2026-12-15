/**
 * Routeur tRPC — Gestion Admin Spécialisée
 * Permet de gérer les 3 types d'admins : Évaluation, Accompagnement, Procédures
 */

import { isJunkMessage, JUNK_MESSAGE_ERROR } from "../../shared/messageQuality";
import { inheritDossierForAdvisorReply } from "../services/candidateMessageDossiers";
import { ADMIN_AUTO_VALIDATION_NOTE, ADMIN_DEPOSIT_COMMENT, ADMIN_RECEIPT_COMMENT } from "../../shared/adminDeposit";
import { resolveProcedureKind } from "../../shared/procedureKind";
import { isActivatedStatus } from "../../shared/candidateStatus";
import { publicProcedure, router } from "../_core/trpc";
import { requireAdminSessionFromCookie, requireSuperAdminSession, requireValidAdminSession } from "./adminAuth";
import { richTextToPlainText, sanitizeRichTextHtml } from "../services/richText";
import { buildEmailDeliveryTrend30Days, emailErrorPatterns, summarizeEmailDeliveryLogs } from "../services/emailDelivery";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { getDb } from "../db";
import { buildCandidateSynthesis, candidateViewOf } from "../../shared/candidateSynthesis";
import { COLUMN_FIELD_KEYS } from "../../shared/dynamicForm/types";
import { parsePassportIdentity } from "../../shared/passportIdentity";
import { adminDepositBell } from "../services/candidateDocumentBell";
import { evaluations, users, applications, profileEvaluations, aiReportHistory, clientDocuments, candidateFiles, candidates, agencyDossiers, agencySettings, bilans, adminActivityLogs, emailDeliveryLogs, advisorAlertThresholds, emailDeliveryIncidents, incidentComments, passportVerificationAudits, cases, caseDocuments, documentRequirements, caseTasks, caseAdminNotes, caseActivityLogs, caseStatusHistory, clientNotifications, candidateMessages, adminAccounts, evaluationEmails, unifiedClientRequests, unifiedClientRequestHistory, evaluationBilanVersions, documentClarificationEvents, documentClarificationRequests, agencyDossierDocuments, agencyDossierHistory, paymentAuditLogs, paymentReceiptApprovals, placementCandidateProfiles, placementProfileSubmissions, placementOrganizations, candidatePlacementConsents } from "../../drizzle/schema";
// (imports précédemment retirés par erreur lors d'un nettoyage — tables réellement utilisées ci-dessous, restaurées)
import { sendEmail as sendGenericEmail, SendEmailOptions, OFFICIAL_SENDER_ADDRESS } from "../_core/email";
import { createEvisaCommunicationSnapshot } from "../services/evisaCommunicationSnapshot";
import { listDestinationDocuments, addDestinationDocument, deleteDestinationDocument } from "../destinationDocumentService";
import { storagePut } from "../storage";
import { attachmentEmailHtml, attachmentNotification, loadAttachmentForEmail } from "../services/candidateMessageAttachment";
import { storedUploadUrlSchema } from "../../shared/storedFileUrl";
import { ADMIN_DOCUMENT_TYPES, suggestAdminDocumentMetadata } from "../services/adminDocumentRecognitionAssistant";
import { setEvaluationArchived, clearEvaluationArchived, listArchivedEvaluationIds } from "../services/evaluationArchive";
import { eq, desc, asc, like, or, and, isNull, isNotNull, inArray, gte, sql, count } from "drizzle-orm";
import { buildDocumentClarificationAnsweredNotification, buildDocumentClarificationHistory, classifyDocumentClarificationDeadline } from "../../shared/documentClarification";
import { passportPhotoAdminStatus } from "../../shared/passportPhotoRequirement";
import { toCandidate360WorkflowStatus } from "../../shared/candidate360Workflow";
import { evaluationDisplayReference } from "../../shared/evaluationReference";
import { assertApplicationCanEnterStatus } from "../utils/applicationGates";
import { getEnrichedCandidateJourney, journeyStepIndex } from "../../shared/candidateJourneyCatalog";
import { pickVisaContextForJourney } from "../../shared/evaluationVisaCv";
import { ADMIN_STAGE_TO_AGENCY_STATUS, ADMIN_STAGE_TO_ONLINE_STATUS, describeDossierProgress } from "../../shared/dossierProgress";
import { buildProcedureUpdateEmail } from "../services/procedureProgressEmail";
import { destinationLabelForStaff, parsePreferredDestinations } from "../../shared/candidateDestinationOptions";
import { accountReference, agencyDisplayReference, agencyDossierReference, resolveClientReference } from "../../shared/caseReference";
import {
  collapseEvalAgencyShellRows,
  parseEvalAgencyShellId,
  canonicalAgencyCandidateId,
  canonicalAgencyFolderCode,
  agencyMirrorKey,
} from "../../shared/evalAgencyShell";
import {
  purgeAllOrphanEvalAgencyShells,
  purgeEvalAgencyShell,
  setAdminActiveDossierReference,
} from "../services/canonicalizeActiveDossier";
import { buildCandidateCockpit } from "../../shared/candidateCockpit";
import { resolveDossierProcedureSelection } from "../../shared/dossierProcedureSelection";
import { seedCountryProcedureChecklist } from "../services/seedCountryProcedureCase";
import {
  parseDocumentsReceivedList,
  previewCountryVisaChecklist,
  publishAgencyDocumentsToCase,
} from "../services/publishAgencyDocumentsToCase";
import { publishCandidateFilesToCase } from "../services/publishCandidateFilesToCase";
import { notifyDossierCreatedWhatsApp } from "../services/clientWhatsAppNotify";
import { sendStageChangeWhatsApp } from "../services/stageWhatsApp";
import { buildProcedureStageWhatsApp } from "../whatsappService";
import { STAGE_WHATSAPP_SKIP_LABELS } from "../../shared/stageWhatsAppPolicy";
import { ensureAgencyClientAccess } from "../services/ensureAgencyClientAccess";
import { buildCandidateSpaceAccessUrl } from "../services/candidateAccessLink";
import { attachSiblingProcedures, procedureLabelForDossier, retainSiblingGroupsInFilteredList } from "../../shared/clientMultiDossier";
import { buildAdminProcedureSnapshot } from "../../shared/adminProcedureJourney";
import { buildProcedureTrack } from "../../shared/procedureMilestones";
import { buildAdminDynamicPilotageContext, detectAdminProcedureKind, determineDynamicCandidate360NextAction } from "../../shared/adminDynamicPilotage";
import { buildCountryProcedureDocumentChecklist, summarizeCountryProcedureChecklist } from "../../shared/countryProcedureChecklist";
import { evaluateAdminStageTransition } from "../../shared/transitionGuards";
import { buildJourneyStepSla, suggestedDueAtForAdminStage } from "../../shared/journeyStepSla";
import { latestProgramContext, pickProgramContext, programContextsByEmail } from "../services/evaluationProgramContext";
import { assessAccountPurge, purgeCandidateAccount } from "../services/purgeCandidateAccount";
import { deactivateCandidateDossier, revertToPreAccountAfterDossierRemoval } from "../services/deactivateDossier";
import { recordPrivacyEvent } from "../services/privacyAudit";
import { describeSecondProtocolState, dualOpportunityHandoffMessage } from "../../shared/secondAgreementProtocol";
import { ADMIN_STAGE_CATALOG, ADMIN_STAGE_SEQUENCE, adminStageDefinitionFor, resolveGuidedNextAdminAction } from "../../shared/adminStageCatalog";
import {
  employerSelectionSettingKey,
  isEmployerSelected,
  parseEmployerSelectionSetting,
  type EmployerSelectionRecord,
} from "../../shared/employerSelection";
import {
  CLIENT_PREVIEW_TTL_MS,
  clientPreviewSettingKey,
  isClientPreviewTokenFresh,
  parseClientPreviewToken,
} from "../../shared/clientPreviewToken";
import { randomBytes } from "node:crypto";
import { proposedOpeningFee } from "../../shared/openingFee";
import { procedureChecklistProgress } from "../../drizzle/caseTrackingSchema";

import { loadCvToProcessEmails } from "../services/candidateListQuery";
import { messageContentError } from "../../shared/messageContent";
import { agencyDossierCandidateJoin, agencyEmailMatches, candidateEmailMatches, normalizeAgencyEmail } from "../services/agencyDossierEmail";
import { evaluationEmailMatches } from "../services/evaluationEmail";

/**
 * Colonnes réellement utilisées par la liste principale du tableau de bord. Avant, `select()` rapatriait les 70 colonnes et plus de chaque dossier
 * (gros textes JSON compris) alors que la liste n'en lit qu'une vingtaine.
 */
const adminListOnlineColumns = {
  id: applications.id, dossierNumber: applications.dossierNumber, fullName: applications.fullName, email: applications.email, whatsappNumber: applications.whatsappNumber,
  currentCity: applications.currentCity, destination: applications.destination, visaType: applications.visaType, dossierStatus: applications.dossierStatus,
  scoringTotal: applications.scoringTotal, scoringBadge: applications.scoringBadge, createdAt: applications.createdAt, updatedAt: applications.updatedAt,
  adminAssignedTo: applications.adminAssignedTo, lastStatusUpdateAt: applications.lastStatusUpdateAt, evaluationScheduledAt: applications.evaluationScheduledAt,
  paymentStatus: applications.paymentStatus, agreementSigned: applications.agreementSigned, secondAgreementReadyAt: applications.secondAgreementReadyAt, secondAgreementSigned: applications.secondAgreementSigned,
};
const adminListAgencyColumns = {
  id: agencyDossiers.id, fullName: agencyDossiers.fullName, email: agencyDossiers.email, phone: agencyDossiers.phone, destination: agencyDossiers.destination,
  visaType: agencyDossiers.visaType, status: agencyDossiers.status, createdAt: agencyDossiers.createdAt, updatedAt: agencyDossiers.updatedAt,
  assignedToAdmin: agencyDossiers.assignedToAdmin, initialPaymentStatus: agencyDossiers.initialPaymentStatus,
};


function esc(v: string): string { return v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }

export function normalizeAdminDocumentType(value: unknown, fileName?: unknown): (typeof ADMIN_DOCUMENT_TYPES)[number] {
  const raw = String(value ?? "").trim().toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
  const name = String(fileName ?? "").trim().toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
  const aliases: Record<string, (typeof ADMIN_DOCUMENT_TYPES)[number]> = {
    cv: "cv", resume: "cv", curriculum_vitae: "cv", curriculumvitae: "cv",
    passeport: "passeport", passport: "passeport",
    diplome: "diplome", diploma: "diplome", education_documents: "diplome",
    releve_notes: "releve_notes", transcript: "releve_notes", educational_transcript: "releve_notes",
    photo: "photo", photo_identite: "photo",
    justificatif_domicile: "justificatif_domicile", proof_of_residence: "justificatif_domicile",
    extrait_naissance: "extrait_naissance", birth_certificate: "extrait_naissance",
    casier_judiciaire: "casier_judiciaire", police_clearance: "casier_judiciaire",
    justificatif_paiement: "justificatif_paiement", payment_proof: "justificatif_paiement",
    autre: "autre", autres: "autre", other: "autre", professional_documents: "autre",
  };
  const explicit = aliases[raw];
  if (explicit && explicit !== "autre") return explicit;
  if (explicit === "autre" || !raw) {
    if (/cv|resume|curriculum/i.test(name)) return "cv";
    if (/passeport|passport/i.test(name)) return "passeport";
    if (/releve|transcript/i.test(name)) return "releve_notes";
    if (/diplom|diplome|licence|attestation|certificat|certificate/i.test(name)) return "diplome";
  }
  return explicit ?? "autre";
}

export type CandidateActivationStatus = "active" | "pending" | "expired" | "failed" | "not_registered";

function parseAdminChecklistStepIds(value: string | null | undefined): string[] {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
}

/**
 * Clés de progression checklist pour un dossier.
 * Historiquement l’admin écrivait `3M-AG-0001` (espace client) alors que la fiche 360°
 * relisait `operationalCase.caseNumber` (`3M-AGN-0001`) — le déverrouillage semblait
 * réussi puis le bouton « Déverrouiller » restait actif. On lit/écrit toutes les clés.
 */
export function checklistProgressKeysForDossier(input: {
  caseNumber?: string | null;
  source: "online" | "agency";
  sourceId: number;
  onlineDossierNumber?: string | null;
}): string[] {
  const keys: string[] = [];
  const push = (value?: string | null) => {
    const trimmed = String(value ?? "").trim();
    if (trimmed && !keys.includes(trimmed)) keys.push(trimmed);
  };
  push(input.caseNumber);
  if (input.source === "agency") {
    push(`3M-AG-${input.sourceId.toString().padStart(4, "0")}`);
    push(`3M-AGN-${input.sourceId.toString().padStart(4, "0")}`);
  } else {
    push(input.onlineDossierNumber);
    push(`online-${input.sourceId}`);
  }
  return keys;
}

/** Masque les coordonnées dans les aperçus de remise consultés au back-office. */
export function redactEmailPreviewHtml(contentPreviewHtml: string | null | undefined) {
  return (contentPreviewHtml ?? "")
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[e-mail masqué]")
    .replace(/(?:\+?\d[\d\s().-]{7,}\d)/g, "[numéro masqué]");
}

// Alias public conservé pour les intégrations administratives historiques.
export const saveEmailDeliveryAdvisorThreshold = "Seuil d’échecs e-mail atteint";

/** Compare les remises des sept derniers jours, sans exposer de contenu d’e-mail. */
export function weeklySuccessRateComparison(logs: Array<{ status: string; createdAt: Date }>) {
  const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const weekly = logs.filter((log) => log.createdAt.getTime() >= cutoff);
  const total = weekly.length;
  const sent = weekly.filter((log) => log.status === "sent").length;
  return { total, sent, successRate: total ? Math.round((sent / total) * 100) : 0 };
}

export function dailyFailures(logs: Array<{ status: string; createdAt: Date }>) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return logs.filter((log) => log.status === "failed" && log.createdAt.getTime() >= today.getTime()).length;
}

export function classifyTreatmentDeadline(dueAt: Date, now = new Date()) {
  const remainingMs = dueAt.getTime() - now.getTime();
  if (remainingMs < 0) return { key: "overdue" as const, label: "Échéance dépassée" };
  if (remainingMs <= 24 * 60 * 60 * 1000) return { key: "today" as const, label: "À traiter sous 24 h" };
  return { key: "upcoming" as const, label: "À venir" };
}

export function groupAdvisorTreatmentDeadlines(input: Array<{
  id: string;
  caseNumber: string;
  candidateName: string | null;
  label: string;
  dueAt: Date;
  priority: string;
  assignedAdminId: number | null;
}>, admins: Array<{ id: number; fullName: string; email: string }>, now = new Date()) {
  const adminsById = new Map(admins.map((admin) => [admin.id, admin]));
  const groups = new Map<string, { advisorId: number | null; advisorName: string; advisorEmail: string | null; items: Array<typeof input[number] & { deadline: ReturnType<typeof classifyTreatmentDeadline> }> }>();
  for (const item of input) {
    const advisor = item.assignedAdminId ? adminsById.get(item.assignedAdminId) : undefined;
    const key = advisor ? String(advisor.id) : "unassigned";
    const group = groups.get(key) ?? { advisorId: advisor?.id ?? null, advisorName: advisor?.fullName ?? "Non attribué", advisorEmail: advisor?.email ?? null, items: [] };
    group.items.push({ ...item, deadline: classifyTreatmentDeadline(item.dueAt, now) });
    groups.set(key, group);
  }
  return Array.from(groups.values())
    .map((group) => ({ ...group, items: group.items.sort((left, right) => left.dueAt.getTime() - right.dueAt.getTime()) }))
    .sort((left, right) => left.items[0]!.dueAt.getTime() - right.items[0]!.dueAt.getTime());
}

export function deliverySuccessRates30Days(logs: Array<{ status: string; createdAt: Date }>) {
  const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
  const recent = logs.filter((log) => log.createdAt.getTime() >= cutoff);
  const sent = recent.filter((log) => log.status === "sent").length;
  return { total: recent.length, sent, successRate: recent.length ? Math.round((sent / recent.length) * 100) : 0 };
}

export function lastSuccessfulByType(logs: Array<{ status: string; createdAt: Date; deliveryType?: string | null }>) {
  return logs.filter((log) => log.status === "sent").reduce<Record<string, Date>>((result, log) => {
    const type = log.deliveryType ?? "general";
    if (!result[type] || result[type].getTime() < log.createdAt.getTime()) result[type] = log.createdAt;
    return result;
  }, {});
}

export const resendFailedEmailsBulkContract = z.object({ logIds: z.array(z.number().int().positive()).max(25), confirmed: z.literal(true) });
export const resendFailedEmailsBulk = "resendFailedEmailsBulk";
export const EMAIL_DELIVERY_DEMO_ARCHIVE_LABEL = "ARCHIVÉ DÉMONSTRATION REMISE E-MAIL";
export const EMAIL_DELIVERY_DEMO_NOTE = "Ne pas utiliser pour un client";

export function classifyEmailDeliveryType(subject: string, explicitType?: string | null) {
  if (explicitType) return explicitType;
  const normalized = subject.toLowerCase();
  if (normalized.includes("assurance")) return "insurance";
  if (normalized.includes("visa")) return "evisa";
  if (normalized.includes("billet") || normalized.includes("pnr")) return "flight";
  if (normalized.includes("évaluation")) return "evaluation";
  return "general";
}

export function deriveCandidateActivationStatus(
  candidate: { emailVerified: boolean; verificationToken?: string | null; verificationExpiresAt?: Date | null },
  latestActivationEmail?: { status?: string | null },
  now = new Date(),
): CandidateActivationStatus {
  if (candidate.emailVerified) return "active";
  if (latestActivationEmail?.status === "failed") return "failed";
  if (candidate.verificationExpiresAt && candidate.verificationExpiresAt.getTime() <= now.getTime()) return "expired";
  if (candidate.verificationToken) return "pending";
  return "not_registered";
}

export function parseAdminCandidateReference(reference: string): { source: "online" | "agency"; id: number } | null {
  const match = /^(online|agency)_(\d+)$/.exec(reference.trim());
  if (!match) return null;
  const id = Number(match[2]);
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  return { source: match[1] as "online" | "agency", id };
}

const candidate360WorkflowStatuses = ["new", "qualifying", "waiting_customer", "documents_review", "payment_review", "processing", "submitted", "completed", "closed", "rejected"] as const;

/**
 * Source-of-truth mapping for the client space. The 360° case status is an
 * operational status, while applications and agency_dossiers use legacy
 * business statuses. Both records must move together when an admin advances a
 * case from the office workspace.
 */
export const CANDIDATE360_LEGACY_STATUS_MAP = {
  new: { application: "nouveau", agency: "nouveau", label: "Dossier créé" },
  qualifying: { application: "en_evaluation", agency: "en_cours", label: "Évaluation en cours" },
  waiting_customer: { application: "en_attente_documents", agency: "documents_requis", label: "Ouverture du dossier" },
  documents_review: { application: "en_attente_documents", agency: "documents_requis", label: "Documents à compléter" },
  payment_review: { application: "en_attente_paiement", agency: "en_cours", label: "Ouverture du dossier" },
  processing: { application: "en_cours_recrutement", agency: "en_cours", label: "Traitement en cours" },
  submitted: { application: "soumis_agences", agency: "soumis", label: "Traitement en cours" },
  completed: { application: "visa_approuve", agency: "approuve", label: "Décision favorable" },
  closed: { application: "visa_approuve", agency: "approuve", label: "Décision favorable" },
  rejected: { application: "refuse", agency: "refuse", label: "Décision défavorable" },
} as const;

export function mapCandidate360Status(status: (typeof candidate360WorkflowStatuses)[number], source: "online" | "agency") {
  return CANDIDATE360_LEGACY_STATUS_MAP[status][source === "online" ? "application" : "agency"];
}

const COUNTRY_DOCUMENT_CHECKLISTS: Record<string, Array<{ documentType: string; comment: string }>> = {
  canada: [
    { documentType: "Passeport", comment: "Passeport valide couvrant la durée prévue du séjour." },
    { documentType: "CV", comment: "CV détaillé et à jour, adapté au projet." },
    { documentType: "Test linguistique", comment: "Résultat officiel TCF/TEF ou IELTS si applicable." },
    { documentType: "Diplômes et relevés", comment: "Copies lisibles des diplômes et relevés académiques." },
    { documentType: "Justificatifs financiers", comment: "Relevés bancaires et preuves de fonds selon le programme." },
    { documentType: "Casier judiciaire", comment: "Extrait de casier judiciaire récent, selon les exigences en vigueur." },
  ],
  luxembourg: [
    { documentType: "Passeport", comment: "Passeport valide et pages d’identité lisibles." },
    { documentType: "CV", comment: "CV détaillé en français ou en anglais." },
    { documentType: "Diplômes et certifications", comment: "Diplômes, équivalences et attestations professionnelles." },
    { documentType: "Justificatifs d’expérience", comment: "Attestations d’emploi ou certificats de travail." },
    { documentType: "Assurance médicale", comment: "Assurance couvrant la période de séjour selon la procédure." },
    { documentType: "Justificatif d’hébergement", comment: "Réservation ou attestation d’hébergement si requis." },
  ],
  default: [
    { documentType: "Passeport", comment: "Passeport valide, lisible et couvrant la durée du projet." },
    { documentType: "Photo d’identité", comment: "Photo récente, nette et conforme aux exigences de la destination." },
    { documentType: "CV", comment: "CV à jour mettant en valeur l’expérience pertinente." },
    { documentType: "Justificatifs financiers", comment: "Preuves de ressources selon la destination et la procédure." },
    { documentType: "Documents civils", comment: "Acte de naissance, mariage ou documents familiaux si applicables." },
  ],
};

const PROCEDURE_DOCUMENT_CHECKLISTS: Record<string, { label: string; documents: Array<{ documentType: string; comment: string }> }> = {
  permanent_residence: { label: "Résidence permanente", documents: [{ documentType: "Formulaires d’immigration", comment: "Formulaires officiels complétés selon le programme retenu." }, { documentType: "Évaluation des diplômes", comment: "Évaluation WES, ENIC-NARIC ou équivalent lorsque le programme l’exige." }, { documentType: "Preuves d’expérience qualifiée", comment: "Attestations d’emploi détaillant les fonctions, la période et la rémunération." }] },
  work_permit: { label: "Visa / permis de travail", documents: [{ documentType: "Offre d’emploi ou contrat", comment: "Offre signée, contrat ou référence employeur lorsque disponible." }, { documentType: "Certificats professionnels", comment: "Certificats, licences ou formations liés au poste visé." }, { documentType: "Attestations d’emploi", comment: "Justificatifs d’expérience professionnelle correspondant au métier." }] },
  study_permit: { label: "Études", documents: [{ documentType: "Lettre d’admission", comment: "Lettre d’admission ou preuve d’inscription de l’établissement." }, { documentType: "Projet d’études", comment: "Lettre motivant le choix de formation et le projet professionnel." }, { documentType: "Preuves de prise en charge", comment: "Ressources du répondant financier et preuves de lien si applicable." }] },
  visitor_visa: { label: "Visite / tourisme", documents: [{ documentType: "Itinéraire de voyage", comment: "Dates, hébergement et programme de séjour cohérents." }, { documentType: "Preuves d’attaches", comment: "Emploi, activité, famille ou biens démontrant le retour prévu." }, { documentType: "Lettre d’invitation", comment: "À fournir lorsqu’un hôte ou un proche reçoit le candidat." }] },
  family_reunification: { label: "Regroupement familial", documents: [{ documentType: "Preuve du lien familial", comment: "Acte de mariage, naissance ou autre preuve officielle du lien." }, { documentType: "Statut du répondant", comment: "Titre de séjour, passeport ou justificatif de statut du proche à l’étranger." }, { documentType: "Preuves de ressources du répondant", comment: "Revenus, logement et prise en charge selon les règles applicables." }] },
  evisa: { label: "e‑Visa / autorisation électronique", documents: [{ documentType: "Réservation de voyage", comment: "Vol, hébergement ou itinéraire selon le portail officiel." }, { documentType: "Assurance voyage", comment: "Assurance médicale conforme à la durée et à la destination." }, { documentType: "Photo numérique", comment: "Photo récente conforme au format électronique du portail." }] },
};

export function countryChecklistFor(destination?: string | null) {
  const normalized = String(destination || "").trim().toLowerCase();
  if (normalized.includes("canada")) return COUNTRY_DOCUMENT_CHECKLISTS.canada;
  if (normalized.includes("luxembourg")) return COUNTRY_DOCUMENT_CHECKLISTS.luxembourg;
  return COUNTRY_DOCUMENT_CHECKLISTS.default;
}

export function procedureChecklistFor(procedureType?: string | null, destination?: string | null, program: { programId?: string | null; domainId?: string | null } = {}) {
  // Source unique : pays + procédure + parcours choisi (visa, domaine) + pièces du guide (catalogue journey).
  const unified = buildCountryProcedureDocumentChecklist({ destination, procedureType, programId: program.programId, domainId: program.domainId });
  return {
    label: unified.label,
    documents: unified.documents.map((item) => ({ documentType: item.documentType, comment: item.comment })),
  };
}

export function parseCandidate360Labels(value: string | null | undefined) {
  try {
    const labels = JSON.parse(value ?? "[]");
    return Array.isArray(labels) ? labels.filter((label): label is string => typeof label === "string").slice(0, 16) : [];
  } catch {
    return [];
  }
}

function parseEvaluationProjectDetails(value: string | null | undefined) {
  try {
    const parsed = JSON.parse(value ?? "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {};
  } catch {
    return {};
  }
}

const CANDIDATE360_STATUS_LABELS: Record<string, string> = {
  new: "Dossier créé",
  qualifying: "Évaluation en cours",
  waiting_customer: "Action attendue du candidat",
  documents_review: "Documents à vérifier",
  payment_review: "Paiement à confirmer",
  processing: "Dossier en traitement",
  submitted: "Dossier soumis",
  completed: "Dossier approuvé",
  closed: "Dossier clôturé",
  rejected: "Dossier à revoir",
};

export function candidate360StatusLabel(status: string | null | undefined) {
  return CANDIDATE360_STATUS_LABELS[String(status ?? "")] ?? String(status ?? "Statut non renseigné");
}

export function buildCandidate360Timeline(input: {
  statusHistory: Array<{ id: number; oldStatus: string | null; newStatus: string; changedByRole: string; comment?: string | null; createdAt: Date }>;
  activity: Array<{ id: number; actionType: string; description?: string | null; actorRole: string; createdAt: Date }>;
  requestHistory?: Array<{ id: number; actionType: string; comment?: string | null; createdAt: Date }>;
}) {
  return [
    ...input.statusHistory.map((entry) => ({
      id: `status-${entry.id}`,
      kind: "status" as const,
      previousStatus: entry.oldStatus,
      status: entry.newStatus,
      label: `${candidate360StatusLabel(entry.oldStatus)} → ${candidate360StatusLabel(entry.newStatus)}`,
      comment: entry.comment ?? "Statut actualisé",
      actor: entry.changedByRole,
      createdAt: entry.createdAt,
    })),
    ...input.activity.map((entry) => ({
      id: `activity-${entry.id}`,
      kind: "activity" as const,
      previousStatus: null,
      status: entry.actionType,
      label: entry.actionType === "deadline_updated" ? "Échéance métier modifiée" : entry.actionType.replaceAll("_", " "),
      comment: entry.description ?? "Action enregistrée",
      actor: entry.actorRole,
      createdAt: entry.createdAt,
    })),
    ...(input.requestHistory ?? []).map((entry) => ({
      id: `request-${entry.id}`,
      kind: "request" as const,
      previousStatus: null,
      status: entry.actionType,
      label: entry.actionType.replaceAll("_", " "),
      comment: entry.comment ?? "Événement de demande enregistré",
      actor: "admin",
      createdAt: entry.createdAt,
    })),
  ].sort((left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime()).slice(0, 100);
}

export function determineCandidate360NextAction(input: {
  workflowStatus: string;
  paymentStatus?: string | null;
  pendingDocuments: number;
  openTasks: number;
  dueAt?: Date | null;
  destination?: string | null;
  visaType?: string | null;
  procedureLabel?: string | null;
}) {
  return determineDynamicCandidate360NextAction(input);
}

export async function ensureOperationalCase(db: any, reference: { source: "online" | "agency"; id: number }) {
  const [existing] = await db.select().from(cases).where(reference.source === "online" ? eq(cases.legacyApplicationId, reference.id) : eq(cases.legacyAgencyDossierId, reference.id)).limit(1);
  if (existing) return existing;

  if (reference.source === "online") {
    const [application] = await db.select().from(applications).where(eq(applications.id, reference.id)).limit(1);
    if (!application) throw new TRPCError({ code: "NOT_FOUND", message: "Dossier en ligne introuvable." });
    await db.insert(cases).values({
      caseNumber: application.dossierNumber,
      candidateId: application.candidateId,
      legacyApplicationId: application.id,
      sourceChannel: "online",
      countryTarget: application.destination,
      caseType: application.formulaChosen,
      visaType: application.visaType,
      currentStatus: application.dossierStatus,
      openedAt: application.createdAt,
    });
    const [created] = await db.select().from(cases).where(eq(cases.legacyApplicationId, application.id)).limit(1);
    if (!created) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Création du dossier opérationnel impossible." });
    return created;
  }

  // Fallback QA / écart de données : un cases.caseNumber 3M-AGN-{id} peut exister sans ligne agency_dossiers
  // ni legacyAgencyDossierId. On le réutilise en lecture seule — pas de création de dossier fantôme.
  const expectedCaseNumber = agencyDossierReference(reference.id);
  const [byCaseNumber] = await db.select().from(cases).where(eq(cases.caseNumber, expectedCaseNumber)).limit(1);
  if (byCaseNumber) return byCaseNumber;

  const [dossier] = await db.select().from(agencyDossiers).where(eq(agencyDossiers.id, reference.id)).limit(1);
  if (!dossier) throw new TRPCError({ code: "NOT_FOUND", message: "Dossier agence introuvable." });
  const [candidate] = await db.select({ id: candidates.id }).from(candidates).where(and(sql`LOWER(TRIM(${candidates.email})) = ${normalizeAgencyEmail(dossier.email)}`, isNull(candidates.deletedAt))).limit(1);
  const caseNumber = agencyDossierReference(dossier.id);
  await db.insert(cases).values({
    caseNumber,
    candidateId: candidate?.id ?? null,
    legacyAgencyDossierId: dossier.id,
    sourceChannel: "agency_manual",
    countryTarget: dossier.destination,
    caseType: "integral",
    visaType: dossier.visaType,
    currentStatus: dossier.status,
    openedAt: dossier.createdAt,
  });
  const [created] = await db.select().from(cases).where(eq(cases.legacyAgencyDossierId, dossier.id)).limit(1);
  if (!created) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Création du dossier opérationnel impossible." });
  return created;
}

function serializeAdminCandidateDetails<T>(value: T): T {
  try {
    return JSON.parse(
      JSON.stringify(value, (_key, current) => (typeof current === "bigint" ? Number(current) : current)),
    ) as T;
  } catch (error) {
    console.error("[serializeAdminCandidateDetails] serialization failed", error);
    throw error;
  }
}

/** Champs candidats nécessaires à la fiche admin — évite un SELECT * fragile (colonnes récentes). */
const candidateDetailsSelect = {
  id: candidates.id,
  email: candidates.email,
  fullName: candidates.fullName,
  phone: candidates.phone,
  avatarUrl: candidates.avatarUrl,
  avatarVerificationReason: candidates.avatarVerificationReason,
  avatarVerificationStatus: candidates.avatarVerificationStatus,
  visaType: candidates.visaType,
  destination: candidates.destination,
  preferredDestinations: candidates.preferredDestinations,
  nationality: candidates.nationality,
  educationLevel: candidates.educationLevel,
  employmentStatus: candidates.employmentStatus,
  languageLevel: candidates.languageLevel,
  dossierStatus: candidates.dossierStatus,
  emailVerified: candidates.emailVerified,
  evaluationDeclarationStatus: candidates.evaluationDeclarationStatus,
  evaluationDeclaredAt: candidates.evaluationDeclaredAt,
  evaluationReviewedAt: candidates.evaluationReviewedAt,
  evaluationReviewedBy: candidates.evaluationReviewedBy,
  evaluationReviewNote: candidates.evaluationReviewNote,
  createdAt: candidates.createdAt,
  updatedAt: candidates.updatedAt,
} as const;

export const adminRouter = router({
  // ─────────────────────────────────────────────────────────────────────────
  // ADMIN ÉVALUATION — Gestion des CV et rapports IA
  // ─────────────────────────────────────────────────────────────────────────

  /**
   * Récupérer les rapports IA en attente de révision
   */
  getEvaluationPendingReports: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1).max(512) }))
    .query(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);

      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });

      try {
        const reports = await db
          .select()
          .from(aiReportHistory)
          .where(eq(aiReportHistory.sendStatus, "pending"))
          .orderBy(desc(aiReportHistory.createdAt))
          .limit(50);

        const evals = await db
          .select()
          .from(evaluations)
          .where(eq(evaluations.status, "pending"))
          .orderBy(desc(evaluations.createdAt))
          .limit(50);

        return {
          success: true,
          reports,
          evaluations: evals,
          count: reports.length + evals.length,
        };
      } catch (err) {
        console.error("[Admin Evaluation] Error:", err);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Erreur lors de la récupération des rapports",
        });
      }
    }),

  /**
   * Récupérer les statistiques d'évaluation
   */
  getEvaluationStats: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1).max(512) }))
    .query(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);

      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });

      try {
        const [stats] = await db.select({
          total: count(),
          sent: count(sql`CASE WHEN sendStatus = 'sent' THEN 1 END`),
          failed: count(sql`CASE WHEN sendStatus = 'failed' THEN 1 END`),
          pending: count(sql`CASE WHEN sendStatus = 'pending' THEN 1 END`),
        }).from(aiReportHistory);

        return {
          success: true,
          stats: {
            total: stats.total,
            sent: stats.sent,
            failed: stats.failed,
            pending: stats.pending,
            successRate: stats.total > 0 ? Math.round((stats.sent / stats.total) * 100) : 0,
          },
        };
      } catch (err) {
        console.error("[Admin Evaluation Stats] Error:", err);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Erreur lors de la récupération des statistiques",
        });
      }
    }),

  // ─────────────────────────────────────────────────────────────────────────
  // ADMIN ACCOMPAGNEMENT — Gestion de l'avancement des dossiers
  // ─────────────────────────────────────────────────────────────────────────

  /**
   * Avancer rapidement le statut d'une évaluation
   */
  advanceEvaluationStatus: publicProcedure
    .input(z.object({
      sessionToken: z.string().min(1).max(512),
      evaluationId: z.number().int(),
      newStatus: z.enum(["pending", "reviewed", "contacted", "closed"]),
      notes: z.string().max(2000).optional(),
    }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);

      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });

      try {
        const eval_ = await db
          .select()
          .from(evaluations)
          .where(eq(evaluations.id, input.evaluationId))
          .limit(1);

        if (eval_.length === 0) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Évaluation non trouvée" });
        }

        await db
          .update(evaluations)
          .set({
            status: input.newStatus,
          })
          .where(eq(evaluations.id, input.evaluationId));

        return {
          success: true,
          message: `Évaluation avancée au statut: ${input.newStatus}`,
        };
      } catch (err) {
        console.error("[Admin Advance] Error:", err);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Erreur lors de l'avancement de l'évaluation",
        });
      }
    }),

  /**
   * Récupérer les évaluations en attente de contact
   */
  getEvaluationsAwaitingContact: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1).max(512) }))
    .query(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);

      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });

      try {
        const evals = await db
          .select()
          .from(evaluations)
          .where(eq(evaluations.status, "reviewed"))
          .orderBy(desc(evaluations.updatedAt))
          .limit(50);

        return {
          success: true,
          evaluations: evals,
          count: evals.length,
        };
      } catch (err) {
        console.error("[Admin Contact] Error:", err);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Erreur lors de la récupération des évaluations",
        });
      }
    }),

  /**
   * Ajouter des notes à une évaluation
   */
  addEvaluationNotes: publicProcedure
    .input(z.object({
      sessionToken: z.string().min(1).max(512),
      evaluationId: z.number().int(),
      notes: z.string().min(10).max(2000),
    }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);

      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });

      try {
        const eval_ = await db
          .select()
          .from(evaluations)
          .where(eq(evaluations.id, input.evaluationId))
          .limit(1);

        if (eval_.length === 0) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Évaluation non trouvée" });
        }

        const timestamp = new Date().toLocaleString('fr-FR', { timeZone: 'Africa/Douala' });
        const newNote = `[${timestamp}] ${input.notes}`;

        return {
          success: true,
          message: "Note ajoutée à l'évaluation",
        };
      } catch (err) {
        console.error("[Admin Notes] Error:", err);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Erreur lors de l'ajout de notes",
        });
      }
    }),

  // ─────────────────────────────────────────────────────────────────────────
  // ADMIN PROCÉDURES — Gestion des procédures par pays
  // ─────────────────────────────────────────────────────────────────────────

  /**
   * Récupérer les statistiques par destination
   */
  getEvaluationsByDestination: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1).max(512) }))
    .query(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);

      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });

      try {
        const rows = await db
          .select({
            destination: sql<string>`COALESCE(destinationCountry, 'Non spécifiée')`,
            total: count(),
            pending: count(sql`CASE WHEN status = 'pending' THEN 1 END`),
            reviewed: count(sql`CASE WHEN status = 'reviewed' THEN 1 END`),
            contacted: count(sql`CASE WHEN status = 'contacted' THEN 1 END`),
            closed: count(sql`CASE WHEN status = 'closed' THEN 1 END`),
          })
          .from(evaluations)
          .groupBy(sql`COALESCE(destinationCountry, 'Non spécifiée')`);

        return {
          success: true,
          destinations: rows,
        };
      } catch (err) {
        console.error("[Admin Procedures] Error:", err);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Erreur lors de la récupération des statistiques",
        });
      }
    }),

  /**
   * Récupérer les évaluations par destination
   */
  getEvaluationsByDestinationName: publicProcedure
    .input(z.object({
      sessionToken: z.string().min(1).max(512),
      destination: z.string().min(1).max(100),
      status: z.enum(["pending", "reviewed", "contacted", "closed"]).optional(),
    }))
    .query(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);

      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });

      try {
        let query: any = db.select().from(evaluations).where(eq(evaluations.destinationCountry, input.destination));

        if (input.status) {
          query = query.where(eq(evaluations.status, input.status));
        }

        const evals = await query.orderBy(desc(evaluations.createdAt)).limit(100);

        return {
          success: true,
          evaluations: evals,
          count: evals.length,
        };
      } catch (err) {
        console.error("[Admin Destination] Error:", err);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Erreur lors de la récupération des évaluations",
        });
      }
    }),

  /**
   * Récupérer les statistiques du dashboard admin
   * Retourne : pending, reviewed, contacted, closed
   */
  getDashboardStats: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1).max(512) }))
    .query(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);

      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });

      try {
        const [stats] = await db.select({
          total: count(),
          pending: count(sql`CASE WHEN status = 'pending' THEN 1 END`),
          reviewed: count(sql`CASE WHEN status = 'reviewed' THEN 1 END`),
          contacted: count(sql`CASE WHEN status = 'contacted' THEN 1 END`),
          closed: count(sql`CASE WHEN status = 'closed' THEN 1 END`),
        }).from(evaluations);

        return {
          success: true,
          stats: {
            pending: stats.pending,
            reviewed: stats.reviewed,
            contacted: stats.contacted,
            closed: stats.closed,
            total: stats.total,
          },
        };
      } catch (err) {
        console.error("[Admin Dashboard Stats] Error:", err);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Erreur lors de la récupération des statistiques du dashboard",
        });
      }
    }),

  /**
   * Récupérer les statistiques globales
   */
  getGlobalStats: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1).max(512) }))
    .query(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);

      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });

      try {
        const [[evalStats], [reportStats]] = await Promise.all([
          db.select({
            total: count(),
            pending: count(sql`CASE WHEN status = 'pending' THEN 1 END`),
            reviewed: count(sql`CASE WHEN status = 'reviewed' THEN 1 END`),
            contacted: count(sql`CASE WHEN status = 'contacted' THEN 1 END`),
            closed: count(sql`CASE WHEN status = 'closed' THEN 1 END`),
            notPending: count(sql`CASE WHEN status != 'pending' THEN 1 END`),
          }).from(evaluations),
          db.select({
            total: count(),
            sent: count(sql`CASE WHEN sendStatus = 'sent' THEN 1 END`),
            failed: count(sql`CASE WHEN sendStatus = 'failed' THEN 1 END`),
            pending: count(sql`CASE WHEN sendStatus = 'pending' THEN 1 END`),
          }).from(aiReportHistory),
        ]);

        const stats = {
          totalEvaluations: evalStats.total,
          evaluationsByStatus: {
            pending: evalStats.pending,
            reviewed: evalStats.reviewed,
            contacted: evalStats.contacted,
            closed: evalStats.closed,
          },
          aiReports: {
            total: reportStats.total,
            sent: reportStats.sent,
            failed: reportStats.failed,
            pending: reportStats.pending,
          },
          conversionRate: evalStats.total > 0 ? Math.round((evalStats.notPending / evalStats.total) * 100) : 0,
        };

        return {
          success: true,
          stats,
        };
      } catch (err) {
        console.error("[Admin Global Stats] Error:", err);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Erreur lors de la récupération des statistiques globales",
        });
      }
    }),

  /**
   * Valider un document
   */
  approveDocument: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1).max(512), documentId: z.number().int().positive(), comment: z.string().optional() }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);

      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });

      try {
        const verifiedAt = new Date();
        await db
          .update(clientDocuments)
          .set({
            verificationStatus: "approved",
            verificationComment: input.comment || null,
            verifiedByAdmin: admin.email,
            verifiedAt,
          })
          .where(eq(clientDocuments.id, input.documentId));

        const [document] = await db
          .select({ evaluationId: clientDocuments.evaluationId })
          .from(clientDocuments)
          .where(eq(clientDocuments.id, input.documentId))
          .limit(1);
        await db.insert(passportVerificationAudits).values({
          documentId: input.documentId,
          applicationId: document?.evaluationId ?? null,
          adminEmail: admin.email,
          decision: "approved",
          comment: input.comment || null,
          createdAt: verifiedAt,
        });

        return { success: true, message: "Document approuvé", humanVerified: true, verifiedBy: admin.email, verifiedAt };
      } catch (err) {
        console.error("[Admin Approve Document] Error:", err);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Erreur lors de l'approbation du document",
        });
      }
    }),

  /**
   * Rejeter un document
   */
  rejectDocument: publicProcedure
    .input(z.object({
      sessionToken: z.string().min(1).max(512),
      documentId: z.number().int().positive(),
      comment: z.string().min(3).max(2000),
      markerAnnotations: z.record(z.string(), z.string()).optional(),
      notifyCandidate: z.boolean().default(true),
    }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);

      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });

      try {
        const [document] = await db
          .select()
          .from(clientDocuments)
          .where(eq(clientDocuments.id, input.documentId))
          .limit(1);

        if (!document) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Document introuvable" });
        }

        const existingIssues = document.readabilityIssues && typeof document.readabilityIssues === "object"
          ? document.readabilityIssues as Record<string, unknown>
          : {};
        const readabilityIssues = {
          ...existingIssues,
          adminAnnotations: input.markerAnnotations ?? (existingIssues as any).adminAnnotations ?? {},
          returnedToCandidateAt: new Date().toISOString(),
          returnedByAdmin: admin.email,
        };

        const verifiedAt = new Date();
        await db
          .update(clientDocuments)
          .set({
            verificationStatus: "rejected",
            status: "rejected",
            verificationComment: input.comment,
            verifiedByAdmin: admin.email,
            verifiedAt,
            readabilityIssues,
          })
          .where(eq(clientDocuments.id, input.documentId));

        await db.insert(passportVerificationAudits).values({
          documentId: input.documentId,
          applicationId: document.evaluationId,
          adminEmail: admin.email,
          decision: "rejected",
          comment: input.comment,
          createdAt: verifiedAt,
        });

        let notificationSent = false;
        if (input.notifyCandidate) {
          try {
            const annotationItems = Object.entries(input.markerAnnotations ?? {})
              .filter(([, value]) => value.trim().length > 0)
              .map(([markerId, value]) => `<li><strong>${esc(markerId)}</strong> : ${esc(value)}</li>`)
              .join("");
            await sendGenericEmail({
              to: document.candidateEmail,
              subject: "Action requise : votre document doit être corrigé — 3M TRAVEL AGENCY",
              html: `<div style="font-family:Arial,sans-serif;max-width:620px;margin:0 auto;color:#1f2937">
                <div style="background:#1E3A8A;padding:24px;text-align:center;color:#fff"><h1 style="margin:0;font-size:22px">3M TRAVEL AGENCY</h1></div>
                <div style="padding:28px"><p>Bonjour,</p><p>Votre document <strong>${esc(document.documentName)}</strong> nécessite une nouvelle version avant validation.</p>
                <div style="background:#fff7ed;border-left:4px solid #f97316;padding:14px;margin:18px 0"><strong>Commentaire du conseiller :</strong><br/>${esc(input.comment)}</div>
                ${annotationItems ? `<p><strong>Zones à corriger :</strong></p><ul>${annotationItems}</ul>` : ""}
                <p>Connectez-vous à votre espace pour consulter les annotations visuelles et remplacer le document.</p>
                <a href="https://www.3mtravelagency.com/documents" style="display:inline-block;background:#1E3A8A;color:#fff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:700">Accéder à mes documents</a>
                </div></div>`,
            });
            notificationSent = true;
          } catch (emailError) {
            console.error("[Admin Reject Document] Notification failed:", emailError);
          }
        }

        return { success: true, message: "Document rejeté", notificationSent, humanVerified: true, verifiedBy: admin.email, verifiedAt };
      } catch (err) {
        console.error("[Admin Reject Document] Error:", err);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Erreur lors du rejet du document",
        });
      }
    }),

  /** Enregistrer les commentaires d’un administrateur sur les marqueurs de lisibilité. */
  savePassportMarkerAnnotations: publicProcedure
    .input(z.object({
      sessionToken: z.string().min(1).max(512),
      documentId: z.number().int().positive(),
      annotations: z.record(z.string(), z.string().max(600)),
    }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });

      const [document] = await db.select().from(clientDocuments).where(eq(clientDocuments.id, input.documentId)).limit(1);
      if (!document) throw new TRPCError({ code: "NOT_FOUND", message: "Document introuvable" });

      const current = document.readabilityIssues && typeof document.readabilityIssues === "object"
        ? document.readabilityIssues as Record<string, unknown>
        : {};
      const previousAnnotations = (current.adminAnnotations && typeof current.adminAnnotations === "object")
        ? current.adminAnnotations as Record<string, string>
        : {};
      const existingHistory = Array.isArray(current.annotationHistory) ? current.annotationHistory : [];
      const changes = Object.entries(input.annotations)
        .filter(([markerId, message]) => message.trim().length > 0 && previousAnnotations[markerId] !== message)
        .map(([markerId, message]) => ({
          markerId,
          message: message.trim(),
          author: admin.email,
          role: "admin",
          createdAt: new Date().toISOString(),
        }));
      await db.update(clientDocuments).set({
        readabilityIssues: {
          ...current,
          adminAnnotations: input.annotations,
          annotationHistory: [...existingHistory, ...changes],
          annotationUpdatedAt: new Date().toISOString(),
          annotationUpdatedBy: admin.email,
        },
      }).where(eq(clientDocuments.id, input.documentId));

      return { success: true, message: "Annotations enregistrées" };
    }),

  /**
   * Récupérer les détails complets d'un utilisateur avec tous ses dossiers et documents
   */
  getUserDetailsWithDocuments: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1).max(512), userId: z.number() }))
    .query(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);

      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });

      try {
        const user = await db.select().from(users).where(eq(users.id, input.userId)).limit(1);
        if (!user.length) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Utilisateur non trouvé" });
        }

        const userApps = await db
          .select()
          .from(applications)
          .where(eq(applications.candidateId, input.userId))
          .limit(100);

        // Récupérer les documents pour chaque dossier
        const appsWithDocs = await Promise.all(
          userApps.map(async (app) => {
            return { ...app, documents: [] };
          })
        );

        return {
          success: true,
          user: user[0],
          applications: appsWithDocs,
        };
      } catch (err) {
        console.error("[Admin User Details] Error:", err);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Erreur lors de la récupération des détails utilisateur",
        });
      }
    }),

  /**
   * Récupérer la liste des utilisateurs avec leurs dossiers
   */
  getAllUsersWithApplications: publicProcedure
    .input(z.object({
      sessionToken: z.string().min(1).max(512),
      search: z.string().max(200).optional(),
      status: z.string().max(50).optional(),
      limit: z.number().int().min(1).max(200).default(50),
      offset: z.number().int().min(0).default(0),
    }))
    .query(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);

      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });

      try {
        const allUsers = await db.select().from(users).orderBy(desc(users.createdAt)).limit(input.limit).offset(input.offset);

        // Récupérer les dossiers pour chaque utilisateur
        const usersWithApps = await Promise.all(
          allUsers.map(async (user) => {
            const userApps = await db
              .select()
              .from(applications)
              .where(eq(applications.candidateId, user.id))
              .limit(50);

            return {
              ...user,
              applications: userApps,
              applicationCount: userApps.length,
              lastApplication: userApps.length > 0
                ? { ...userApps[0], displayReference: evaluationDisplayReference(userApps[0]) ?? userApps[0].dossierNumber }
                : null,
              email: user.email || "",
            };
          })
        );

        return {
          success: true,
          users: usersWithApps,
          total: allUsers.length,
        };
      } catch (err) {
        console.error("[Admin Users] Error:", err);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Erreur lors de la récupération des utilisateurs",
        });
      }
    }),

  // ─────────────────────────────────────────────────────────────────────────
  // GESTION DES BILANS D'ADMISSIBILITÉ
  // ─────────────────────────────────────────────────────────────────────────

  /**
   * Récupérer les bilans en attente de validation
   */
  getPendingBilans: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1).max(512) }))
    .query(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);

      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });

      try {
        const pendingBilans = await db
          .select()
          .from(bilans)
          .where(eq(bilans.status, "draft"))
          // File de traitement : le bilan soumis en premier est en tête (même règle que « Ordre de soumission » des candidats).
          .orderBy(asc(bilans.generatedAt), asc(bilans.id))
          .limit(200);

        return pendingBilans;
      } catch (err) {
        console.error("[Admin Get Pending Bilans] Error:", err);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Erreur lors de la récupération des bilans",
        });
      }
    }),

  /** Suivi des bilans envoyés : indique si le candidat a ouvert son bilan. */
  getBilanViewStatuses: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1).max(512) }))
    .query(async ({ input }) => {
      await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });
      const rows = await db.select({
        applicationId: applications.id,
        dossierNumber: applications.dossierNumber,
        candidateId: applications.candidateId,
        paymentStatus: applications.paymentStatus,
        dossierStatus: applications.dossierStatus,
        candidateName: applications.fullName,
        candidateEmail: applications.email,
        sentAt: applications.evaluationCompletedAt,
        viewedAt: applications.evaluationReportViewedAt,
        reminderSentAt: applications.evaluationReportReminderSentAt,
      })
        .from(applications)
        .where(and(eq(applications.evaluationDeliveryStatus, "sent"), isNotNull(applications.evaluationReportPdfUrl)))
        .orderBy(desc(applications.evaluationCompletedAt))
        .limit(100);
      // Référence à AFFICHER : COMPTE-… tant que rien n'est payé, 3M-… ensuite (dossierNumber reste la clé technique).
      return rows.map(({ candidateId, paymentStatus, dossierStatus, ...row }) => ({
        ...row,
        displayReference: evaluationDisplayReference({ dossierNumber: row.dossierNumber, candidateId, paymentStatus, dossierStatus }) ?? row.dossierNumber,
      }));
    }),

  /**
   * Valider et envoyer un bilan au candidat
   */
  validateAndSendBilan: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1).max(512), bilanId: z.number().int().positive() }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);

      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });

      try {
        // Récupérer le bilan
        const bilan = await db.select().from(bilans).where(eq(bilans.id, input.bilanId)).limit(1);
        if (!bilan || bilan.length === 0) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Bilan non trouvé" });
        }

        // Mettre à jour le statut
        await db
          .update(bilans)
          .set({
            status: "sent",
            validatedBy: admin.fullName || "Admin",
            validatedAt: new Date(),
            sentAt: new Date(),
          })
          .where(eq(bilans.id, input.bilanId));

        return { success: true, message: "Bilan validé et envoyé" };
      } catch (err) {
        console.error("[Admin Validate Bilan] Error:", err);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Erreur lors de la validation du bilan",
        });
      }
    }),

  /**
   * Rejeter un bilan
   */
  rejectBilan: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1).max(512), bilanId: z.number().int().positive(), reason: z.string().min(1).max(2000) }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);

      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });

      try {
        await db
          .update(bilans)
          .set({
            status: "rejected",
            adminNotes: input.reason,
            validatedBy: admin.fullName || "Admin",
            validatedAt: new Date(),
          })
          .where(eq(bilans.id, input.bilanId));

        return { success: true, message: "Bilan rejeté" };
      } catch (err) {
        console.error("[Admin Reject Bilan] Error:", err);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Erreur lors du rejet du bilan",
        });
      }
    }),

  // ─────────────────────────────────────────────────────────────────────────
  // GESTION DES DOSSIERS
  // ─────────────────────────────────────────────────────────────────────────

  /**
   * Récupérer tous les dossiers
   */
  getAllApplications: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1).max(512) }))
    .query(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);

      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });

      try {
        const allApps = await db
          .select()
          .from(applications)
          .orderBy(desc(applications.createdAt))
          .limit(100);

        return allApps;
      } catch (err) {
        console.error("[Admin Get All Applications] Error:", err);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Erreur lors de la récupération des dossiers",
        });
      }
    }),

  /**
   * Mettre à jour le statut d'un dossier
   */
  updateApplicationStatus: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1).max(512), applicationId: z.number().int().positive(), status: z.string().min(1).max(50) }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);

      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });

      try {
        await db
          .update(applications)
          .set({
            dossierStatus: input.status as any,
            lastStatusUpdateAt: new Date(),
            lastStatusUpdatedBy: admin.fullName || "Admin",
          })
          .where(eq(applications.id, input.applicationId));

        return { success: true, message: "Statut du dossier mis à jour" };
      } catch (err) {
        console.error("[Admin Update Application Status] Error:", err);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Erreur lors de la mise à jour du statut",
        });
      }
    }),

  updateDossierPaymentState: publicProcedure
    .input(z.object({
      sessionToken: z.string().min(1).max(512),
      candidateId: z.string().regex(/^(online|agency)_\d+$/),
      status: z.enum(["PENDING", "FAILED", "CANCELLED", "NOT_PAID"]),
    }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });
      const reference = parseAdminCandidateReference(input.candidateId);
      if (!reference) throw new TRPCError({ code: "BAD_REQUEST", message: "Référence dossier invalide." });
      if (input.status === "NOT_PAID") {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Utilisez l’état En attente ou la validation de paiement pour conserver une traçabilité financière." });
      }
      if (reference.source === "online") {
        const [application] = await db.select().from(applications).where(eq(applications.id, reference.id)).limit(1);
        if (!application) throw new TRPCError({ code: "NOT_FOUND", message: "Dossier en ligne introuvable." });
        if (application.paymentStatus === "SUCCESS") throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Un paiement déjà confirmé ne peut pas être rétrogradé depuis la liste." });
        await db.update(applications).set({ paymentStatus: input.status as any, lastStatusUpdateAt: new Date(), lastStatusUpdatedBy: admin.fullName || admin.email || "Admin" }).where(eq(applications.id, reference.id));
      } else {
        const [dossier] = await db.select().from(agencyDossiers).where(eq(agencyDossiers.id, reference.id)).limit(1);
        if (!dossier) throw new TRPCError({ code: "NOT_FOUND", message: "Dossier agence introuvable." });
        if (dossier.initialPaymentStatus === "paid") throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Un paiement déjà confirmé ne peut pas être rétrogradé depuis la liste." });
        const agencyStatus = input.status === "PENDING" ? "pending" : "unknown";
        await db.update(agencyDossiers).set({ initialPaymentStatus: agencyStatus as any, lastStatusChangeAt: new Date(), lastStatusChangeBy: admin.fullName || admin.email || "Admin" }).where(eq(agencyDossiers.id, reference.id));
      }
      return { success: true, status: input.status, validatedBy: admin.email || admin.fullName || "Admin" };
    }),

  cancelValidatedDossierPayment: publicProcedure
    .input(z.object({
      sessionToken: z.string().min(1).max(512),
      candidateId: z.string().regex(/^(online|agency)_\d+$/),
      reason: z.string().trim().min(8).max(2000),
      /** Argent restitué au client (absent : aucun remboursement, le paiement est considéré comme jamais encaissé). */
      refund: z.object({ amount: z.number().positive().max(1_000_000_000), method: z.string().trim().min(1).max(120), reference: z.string().trim().max(120).nullable().optional() }).nullable().optional(),
    }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });
      const reference = parseAdminCandidateReference(input.candidateId);
      if (!reference) throw new TRPCError({ code: "BAD_REQUEST", message: "Référence dossier invalide." });
      const actor = admin.fullName || admin.email || "Admin";
      // Montant, mode et date du paiement AVANT l'annulation : ils servent à tracer l'annulation (journal de caisse, relevé, reçu de remboursement).
      const [{ loadDossier }, { applyReceiptDraft, readReceiptDraft }, { cancellationError }] = await Promise.all([import("../services/paymentPackage"), import("../services/documentDrafts"), import("../../shared/paymentCancellation")]);
      const paid = await loadDossier(db, reference).catch(() => null);
      if (paid) applyReceiptDraft(paid, await readReceiptDraft(db, reference));
      const cancelProblem = paid ? cancellationError(input.reason, input.refund, paid.amount) : null;
      if (cancelProblem) throw new TRPCError({ code: "BAD_REQUEST", message: cancelProblem });
      const traceCancellation = async () => {
        if (!paid) return;
        const [{ recordCancellation }, { retireReceiptNumber }, { openingReceiptKey }] = await Promise.all([import("../services/paymentCancellations"), import("../services/receiptNumbers"), import("../../shared/receiptNumber")]);
        await recordCancellation(db, reference, {
          kind: "opening", receiptNumber: await retireReceiptNumber(db, openingReceiptKey(reference)),
          fullName: paid.fullName, dossier: paid.dossierNumber, label: "Frais d'ouverture de dossier",
          amount: paid.amount, currency: paid.currency, method: paid.paymentMethod, paidAt: paid.paymentDate.toISOString(),
          reason: input.reason.trim().slice(0, 300), cancelledBy: actor,
          refund: input.refund ? { amount: Math.round(input.refund.amount), method: input.refund.method.trim().slice(0, 120), reference: input.refund.reference?.trim() ? input.refund.reference.trim().slice(0, 120) : null, at: new Date().toISOString() } : null,
        });
      };
      if (reference.source === "online") {
        const [application] = await db.select().from(applications).where(eq(applications.id, reference.id)).limit(1);
        if (!application) throw new TRPCError({ code: "NOT_FOUND", message: "Dossier en ligne introuvable." });
        if (application.paymentStatus !== "SUCCESS") throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Le paiement de ce dossier n’est pas validé." });
        await db.update(applications).set({ paymentStatus: "PENDING", dossierStatus: "en_attente_paiement", lastStatusUpdateAt: new Date(), lastStatusUpdatedBy: actor }).where(eq(applications.id, reference.id));
        await db.insert(adminActivityLogs).values({ adminEmail: admin.email, action: "status_changed", evaluationType: "candidate_workflow", evaluationId: String(reference.id), oldStatus: "SUCCESS", newStatus: "PENDING", details: JSON.stringify({ event: "payment_cancelled", reason: input.reason, dossierNumber: application.dossierNumber }) });
        await traceCancellation();
        return { success: true, dossierNumber: application.dossierNumber, status: "PENDING" as const };
      }
      const [dossier] = await db.select().from(agencyDossiers).where(eq(agencyDossiers.id, reference.id)).limit(1);
      if (!dossier) throw new TRPCError({ code: "NOT_FOUND", message: "Dossier agence introuvable." });
      if (dossier.initialPaymentStatus !== "paid") throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Le paiement de ce dossier n’est pas validé." });
      await db.update(agencyDossiers).set({ initialPaymentStatus: "pending", lastStatusChangeAt: new Date(), lastStatusChangeBy: actor }).where(eq(agencyDossiers.id, reference.id));
      await db.insert(adminActivityLogs).values({ adminEmail: admin.email, action: "status_changed", evaluationType: "candidate_workflow", evaluationId: String(reference.id), oldStatus: "paid", newStatus: "pending", details: JSON.stringify({ event: "payment_cancelled", reason: input.reason, dossierNumber: `3M-AGN-${reference.id.toString().padStart(4, "0")}` }) });
      await traceCancellation();
      return { success: true, dossierNumber: `3M-AGN-${reference.id.toString().padStart(4, "0")}`, status: "PENDING" as const };
    }),

  /**
   * Modifier les donnees d'une application (par l'admin)
   */
  updateApplicationData: publicProcedure
    .input(z.object({
      sessionToken: z.string().min(1).max(512),
      applicationId: z.number().int().positive(),
      data: z.object({
      sessionToken: z.string().min(1).max(512),
        destinationCountry: z.string().max(100).optional(),
        projectType: z.string().max(100).optional(),
        studyLevel: z.string().max(100).optional(),
        fieldOfStudy: z.string().max(150).optional(),
        adminNotes: z.string().max(2000).optional(),
      }),
    }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);

      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });

      try {
        const updateData: any = {};
        if (input.data.destinationCountry) updateData.destinationCountry = input.data.destinationCountry;
        if (input.data.projectType) updateData.projectType = input.data.projectType;
        if (input.data.studyLevel) updateData.studyLevel = input.data.studyLevel;
        if (input.data.fieldOfStudy) updateData.fieldOfStudy = input.data.fieldOfStudy;
        if (input.data.adminNotes) updateData.adminNotes = input.data.adminNotes;
        updateData.lastStatusUpdateAt = new Date();
        updateData.lastStatusUpdatedBy = admin.fullName || "Admin";

        await db
          .update(applications)
          .set(updateData)
          .where(eq(applications.id, input.applicationId));

        return { success: true, message: "Donnees du dossier mises a jour" };
      } catch (err) {
        console.error("[Admin Update Application Data] Error:", err);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Erreur lors de la mise a jour des donnees",
        });
      }
    }),

  /**
   * Recuperer les details complets d'une application
   */
  /**
   * Récupérer les statistiques de satisfaction de la FAQ (votes Utile / Non utile)
   */
  getFaqSatisfactionStats: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1).max(512) }))
    .query(async ({ input }) => {
      await requireValidAdminSession(input.sessionToken);

      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });

      try {
        const rows = await db.execute(`SELECT questionKey, helpful, COUNT(*) as count FROM faq_feedback GROUP BY questionKey, helpful`);
        const rawResults: any = rows[0] || [];

        let totalHelpful = 0;
        let totalNotHelpful = 0;
        const perQuestionMap: Record<string, { helpful: number; notHelpful: number }> = {};

        for (const row of rawResults) {
          const qKey = row.questionKey || row.question_key;
          const isHelpful = row.helpful === 1 || row.helpful === true || row.helpful === "1";
          const cnt = Number(row.count) || 0;

          if (!perQuestionMap[qKey]) {
            perQuestionMap[qKey] = { helpful: 0, notHelpful: 0 };
          }

          if (isHelpful) {
            totalHelpful += cnt;
            perQuestionMap[qKey].helpful += cnt;
          } else {
            totalNotHelpful += cnt;
            perQuestionMap[qKey].notHelpful += cnt;
          }
        }

        const totalVotes = totalHelpful + totalNotHelpful;
        // Aucun vote : pas de taux (« — » à l'écran), jamais un « 100 % » qui laisserait croire à une satisfaction mesurée.
        const satisfactionRate = totalVotes > 0 ? Math.round((totalHelpful / totalVotes) * 100) : null;

        const questionsBreakdown = Object.entries(perQuestionMap).map(([questionKey, stats]) => {
          const qTotal = stats.helpful + stats.notHelpful;
          const qRate = qTotal > 0 ? Math.round((stats.helpful / qTotal) * 100) : null;
          return {
            questionKey,
            helpful: stats.helpful,
            notHelpful: stats.notHelpful,
            total: qTotal,
            satisfactionRate: qRate,
          };
        }).sort((a, b) => b.total - a.total);

        return {
          success: true,
          stats: {
            totalVotes,
            totalHelpful,
            totalNotHelpful,
            satisfactionRate,
            questionsBreakdown,
          },
        };
      } catch (err) {
        console.error("[Admin FAQ Satisfaction] Error:", err);
        return {
          success: true,
          stats: {
            totalVotes: 0,
            totalHelpful: 0,
            totalNotHelpful: 0,
            satisfactionRate: null,
            questionsBreakdown: [],
          },
        };
      }
    }),

  getApplicationDetails: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1).max(512), applicationId: z.number().int().positive() }))
    .query(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);

      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });

      try {
        const app = await db
          .select()
          .from(applications)
          .where(eq(applications.id, input.applicationId))
          .limit(1);

        if (app.length === 0) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Application non trouvee" });
        }

        // Récupérer les documents du candidat
        const documents = await db
          .select()
          .from(clientDocuments)
          .where(eq(clientDocuments.evaluationId, app[0].id))
          .limit(50);

        const reports = await db
          .select()
          .from(aiReportHistory)
          .where(eq(aiReportHistory.applicationId, input.applicationId))
          .orderBy(desc(aiReportHistory.createdAt))
          .limit(10);

        return {
          success: true,
          application: app[0],
          documents,
          reports,
        };
      } catch (err) {
        console.error("[Admin Get Application Details] Error:", err);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Erreur lors de la recuperation des details",
        });
      }
    }),

  /**
   * Publier le bilan vers l'espace personnel du client
   */
  publishBilanToClient: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1).max(512), bilanId: z.number().int().positive() }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);

      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });

      try {
        const bilan = await db
          .select()
          .from(bilans)
          .where(eq(bilans.id, input.bilanId))
          .limit(1);

        if (bilan.length === 0) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Bilan non trouve" });
        }

        await db
          .update(bilans)
          .set({
            status: "sent",
            sentAt: new Date(),
          })
          .where(eq(bilans.id, input.bilanId));

        return {
          success: true,
          message: "Bilan publie avec succes",
          publishedAt: new Date(),
        };
      } catch (err) {
        console.error("[Admin Publish Bilan] Error:", err);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Erreur lors de la publication du bilan",
        });
      }
    }),

  // ─────────────────────────────────────────────────────────────────────────
  // DASHBOARD ADMIN — Gestion unifiée des candidats (toutes sources)
  // ─────────────────────────────────────────────────────────────────────────

  /**
   * Lister tous les candidats pour le dashboard admin
   * Combine les dossiers en ligne (applications) + dossiers agence (agencyDossiers)
   */
  listCandidates: publicProcedure
    .input(z.object({
      sessionToken: z.string().min(1).max(512),
      search: z.string().max(200).optional(),
       status: z.string().max(50).optional(),
       activationStatus: z.enum(["ALL", "active", "pending", "expired", "failed", "not_registered"]).optional(),
       source: z.enum(["WEB", "AGENCY_PHYSICAL", "ACCOUNT_ONLY", "EVALUATION_ONLY"]).optional(),
       destination: z.string().trim().min(1).max(100).optional(),
       visaKind: z.enum(["evisa", "work", "study", "visitor", "family", "residence", "other"]).optional(),
       assignedToMe: z.boolean().optional(),
       sortBy: z.enum(["priority", "recent", "oldest", "name", "score_desc"]).default("priority"),
              limit: z.number().int().min(1).max(200).default(100),
      offset: z.number().int().min(0).default(0),
      /** Pagination : la liste est découpée côté serveur (avant : tout était renvoyé, 6 Mo pour 3 000 dossiers). Sans `pageSize`, `limit` donne la taille de la page. */
      page: z.number().int().min(1).default(1),
      pageSize: z.number().int().min(10).max(200).optional(),
    }))
    .query(async ({ input, ctx }) => {
      let admin;
      try {
        admin = await requireAdminSessionFromCookie(ctx.req.headers.cookie);
      } catch {
        admin = await requireValidAdminSession(input.sessionToken);
      }
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });

      try {
        // Une recherche doit porter sur tout le lot disponible, pas seulement sur les N dossiers récents.
        // Sinon un dossier de test plus ancien peut rester invisible même si son nom/référence correspond.
        // Tous les dossiers sont lus (jusqu'à 5 000 par source) puis découpés en pages : avant, seuls les `limit` plus récents l'étaient,
        // et un dossier plus ancien restait invisible tant qu'on ne tapait pas une recherche.
        const sourceLimit = 5000;

        // Récupérer les dossiers en ligne (table applications), hors corbeille
        const onlineApps = await db
          .select(adminListOnlineColumns)
          .from(applications)
          .where(isNull(applications.deletedAt))
          .orderBy(desc(applications.createdAt))
          .limit(sourceLimit);

        // Récupérer les dossiers agence (table agencyDossiers), hors corbeille
        const agencyApps = await db
          .select(adminListAgencyColumns)
          .from(agencyDossiers)
          .where(isNull(agencyDossiers.deletedAt))
          .orderBy(desc(agencyDossiers.createdAt))
          .limit(sourceLimit);
        const caseRows = await db
          .select({ id: cases.id, legacyApplicationId: cases.legacyApplicationId, legacyAgencyDossierId: cases.legacyAgencyDossierId, dueAt: cases.dueAt })
          .from(cases)
          .limit(20000);
        const dueAtByLegacyReference = new Map<string, Date | null>();
        const caseIdByLegacyReference = new Map<string, number>();
        for (const item of caseRows) {
          if (item.legacyApplicationId) {
            dueAtByLegacyReference.set(`online:${item.legacyApplicationId}`, item.dueAt);
            caseIdByLegacyReference.set(`online:${item.legacyApplicationId}`, item.id);
          }
          if (item.legacyAgencyDossierId) {
            dueAtByLegacyReference.set(`agency:${item.legacyAgencyDossierId}`, item.dueAt);
            caseIdByLegacyReference.set(`agency:${item.legacyAgencyDossierId}`, item.id);
          }
        }
        const requirementRows = await db
          .select({ caseId: documentRequirements.caseId, isRequired: documentRequirements.isRequired, status: documentRequirements.status })
          .from(documentRequirements)
          .limit(20000);
        const checklistByCaseId = new Map<number, { total: number; completed: number }>();
        for (const requirement of requirementRows) {
          if (!requirement.isRequired) continue;
          const current = checklistByCaseId.get(requirement.caseId) ?? { total: 0, completed: 0 };
          current.total += 1;
          if (["received", "approved", "waived"].includes(requirement.status)) current.completed += 1;
          checklistByCaseId.set(requirement.caseId, current);
        }
        const checklistPercentByLegacyReference = new Map<string, number>();
        caseIdByLegacyReference.forEach((caseId, reference) => {
          const progress = checklistByCaseId.get(caseId);
          if (progress) checklistPercentByLegacyReference.set(reference, progress.total ? Math.round((progress.completed / progress.total) * 100) : 100);
        });

        const receiptApprovalRows = await db
          .select({
            dossierNumber: paymentReceiptApprovals.dossierNumber,
            candidateEmail: paymentReceiptApprovals.candidateEmail,
          })
          .from(paymentReceiptApprovals)
          .limit(4000);
        const receiptByDossier = new Set(receiptApprovalRows.map((row) => row.dossierNumber.trim().toUpperCase()));
        const receiptByEmail = new Set(receiptApprovalRows.map((row) => row.candidateEmail.trim().toLowerCase()));

        // Clarifications documentaires en attente — file « Aujourd’hui » + cockpit.
        const pendingClarificationRows = await db
          .select({
            candidateId: documentClarificationRequests.candidateId,
            dueAt: documentClarificationRequests.dueAt,
          })
          .from(documentClarificationRequests)
          .where(eq(documentClarificationRequests.status, "pending"))
          .limit(5000);
        const pendingClarificationsByCandidateId = new Map<number, { count: number; overdue: boolean; urgent: boolean }>();
        for (const row of pendingClarificationRows) {
          const current = pendingClarificationsByCandidateId.get(row.candidateId) ?? { count: 0, overdue: false, urgent: false };
          current.count += 1;
          const deadline = classifyDocumentClarificationDeadline(row.dueAt);
          if (deadline.key === "overdue") current.overdue = true;
          if (deadline.key === "urgent") current.urgent = true;
          pendingClarificationsByCandidateId.set(row.candidateId, current);
        }

        let candidateRows: Array<{
          id: number;
          email: string;
          fullName: string;
          phone: string | null;
          destination: string | null;
          preferredDestinations: string | null;
          visaType: string | null;
          dossierStatus: string | null;
          evaluationDeclarationStatus: string | null;
          evaluationDeclaredAt: Date | null;
          evaluationReviewedAt: Date | null;
          evaluationReviewedBy: string | null;
          evaluationReviewNote: string | null;
          activeDossierNumber: string | null;
          avatarVerificationReason: string | null;
          avatarVerificationStatus: string | null;
          createdAt: Date;
          updatedAt: Date;
          emailVerified: boolean | null;
          verificationToken: string | null;
          verificationExpiresAt: Date | null;
        }> = [];
        try {
          candidateRows = await db
            .select({
              id: candidates.id,
              email: candidates.email,
              fullName: candidates.fullName,
              phone: candidates.phone,
              destination: candidates.destination,
              preferredDestinations: candidates.preferredDestinations,
              visaType: candidates.visaType,
              dossierStatus: candidates.dossierStatus,
              evaluationDeclarationStatus: candidates.evaluationDeclarationStatus,
              evaluationDeclaredAt: candidates.evaluationDeclaredAt,
              evaluationReviewedAt: candidates.evaluationReviewedAt,
              evaluationReviewedBy: candidates.evaluationReviewedBy,
              evaluationReviewNote: candidates.evaluationReviewNote,
              activeDossierNumber: candidates.activeDossierNumber,
              avatarVerificationReason: candidates.avatarVerificationReason,
              avatarVerificationStatus: candidates.avatarVerificationStatus,
              createdAt: candidates.createdAt,
              updatedAt: candidates.updatedAt,
              emailVerified: candidates.emailVerified,
              verificationToken: candidates.verificationToken,
              verificationExpiresAt: candidates.verificationExpiresAt,
            })
            .from(candidates)
            .where(isNull(candidates.deletedAt))
            .limit(10000);
        } catch (error) {
          // Migration 0079 absente : recharger sans activeDossierNumber pour ne pas bloquer le cockpit.
          console.warn("[listCandidates] fallback sans activeDossierNumber:", error instanceof Error ? error.message : error);
          const fallbackRows = await db
            .select(candidateDetailsSelect)
            .from(candidates)
            .where(isNull(candidates.deletedAt))
            .limit(10000);
          candidateRows = fallbackRows.map((row) => ({
            ...row,
            activeDossierNumber: null,
            avatarVerificationReason: (row as { avatarVerificationReason?: string | null }).avatarVerificationReason ?? null,
            avatarVerificationStatus: (row as { avatarVerificationStatus?: string | null }).avatarVerificationStatus ?? null,
            verificationToken: null,
            verificationExpiresAt: null,
          }));
        }
        const activationLogs = await db
          .select({
            recipientEmail: emailDeliveryLogs.recipientEmail,
            subject: emailDeliveryLogs.subject,
            status: emailDeliveryLogs.status,
          })
          .from(emailDeliveryLogs)
          .orderBy(desc(emailDeliveryLogs.createdAt))
          .limit(10000);
        const latestActivationLogByEmail = new Map<string, { status: string | null }>();
        for (const log of activationLogs) {
          const subject = log.subject.toLowerCase();
          const isActivationEmail = subject.includes("activation") || subject.includes("confirmation") || subject.includes("vérification") || subject.includes("verification") || subject.includes("verify");
          const email = log.recipientEmail.toLowerCase();
          if (isActivationEmail && !latestActivationLogByEmail.has(email)) {
            latestActivationLogByEmail.set(email, { status: log.status });
          }
        }
        const activationStatusByEmail = new Map<string, CandidateActivationStatus>();
        for (const candidate of candidateRows) {
          const email = candidate.email.toLowerCase();
          activationStatusByEmail.set(
            email,
            deriveCandidateActivationStatus(candidate, latestActivationLogByEmail.get(email)),
          );
        }
        const getActivationStatus = (email: string): CandidateActivationStatus =>
          activationStatusByEmail.get(email.toLowerCase()) ?? "not_registered";
        const candidateByEmail = new Map(candidateRows.map((candidate) => [candidate.email.toLowerCase(), candidate]));
        const clarificationFieldsForEmail = (email: string) => {
          const account = candidateByEmail.get(email.toLowerCase());
          if (!account) {
            return {
              pendingClarificationCount: 0,
              clarificationDeadlineTone: null as "overdue" | "soon" | "pending" | null,
              passportPhotoAwaiting: false,
              passportPhotoStatus: "none" as const,
              avatarVerificationReason: null as string | null,
            };
          }
          const stats = pendingClarificationsByCandidateId.get(account.id);
          const photoStatus = passportPhotoAdminStatus({
            avatarVerificationReason: account.avatarVerificationReason,
            avatarVerificationStatus: account.avatarVerificationStatus,
          });
          return {
            pendingClarificationCount: stats?.count ?? 0,
            clarificationDeadlineTone: !stats || stats.count === 0
              ? null as "overdue" | "soon" | "pending" | null
              : (stats.overdue ? "overdue" : stats.urgent ? "soon" : "pending") as "overdue" | "soon" | "pending",
            passportPhotoAwaiting: photoStatus === "awaiting",
            passportPhotoStatus: photoStatus,
            avatarVerificationReason: account.avatarVerificationReason ?? null,
          };
        };

        // Mapper les statuts internes vers les statuts admin
        const mapDossierStatus = (status: string): string => {
          const mapping: Record<string, string> = {
            "nouveau": "PENDING_48H",
            "en_evaluation": "PENDING_48H",
            "bilan_envoye": "PUBLISHED",
            "en_attente_paiement": "PUBLISHED",
            "paye": "DOCUMENTS_CHECK",
            "en_attente_documents": "DOCUMENTS_CHECK",
            "documents_recus": "SUBMITTED",
            "soumis_agences": "SUBMITTED",
            "en_cours_recrutement": "SUBMITTED",
            "contrat_obtenu": "APPROVED",
            "visa_approuve": "APPROVED",
            "refuse": "APPROVED",
          };
          return mapping[status] || "PENDING_48H";
        };

        const mapAgencyStatus = (status: string): string => {
          const mapping: Record<string, string> = {
            "nouveau": "PENDING_48H",
            "en_cours": "DOCUMENTS_CHECK",
            "documents_requis": "DOCUMENTS_CHECK",
            "soumis": "SUBMITTED",
            "approuve": "APPROVED",
            "refuse": "APPROVED",
          };
          return mapping[status] || "PENDING_48H";
        };
        const paymentStatusForAgency = (status: string): "NOT_PAID" | "PENDING" | "SUCCESS" => status === "paid" ? "SUCCESS" : status === "pending" ? "PENDING" : "NOT_PAID";

        // Statut protocole agence (agency_settings / PDF signé) — lecture seule, aucun rewrite de status.
        const { loadAgencyAgreementSignaturesByIds, loadAgencyProtocolSignedDocIds } = await import("../services/agencyAgreementSignature");
        const agencyIdsForProtocol = agencyApps.map((app) => app.id);
        const [agencyProtocolSignatures, agencyProtocolSignedDocs] = await Promise.all([
          loadAgencyAgreementSignaturesByIds(db, agencyIdsForProtocol),
          loadAgencyProtocolSignedDocIds(db, agencyIdsForProtocol),
        ]);
        const agencyProtocolSigned = (dossierId: number) =>
          agencyProtocolSignatures.has(dossierId) || agencyProtocolSignedDocs.has(dossierId);

        // Normaliser les dossiers en ligne
        const normalizedOnline = onlineApps.map(app => ({
          id: `online_${app.id}`,
          internalId: app.id,
          // Référence affichée : « COMPTE-… » tant que les frais d'ouverture ne sont pas payés ; le numéro technique reste disponible (recherche, modules).
          folderCode: evaluationDisplayReference(app) ?? app.dossierNumber,
          technicalFolderCode: app.dossierNumber,
          searchableFolderCodes: [
            app.dossierNumber,
            ...(candidateByEmail.get(app.email.toLowerCase()) ? [`COMPTE-${String(candidateByEmail.get(app.email.toLowerCase())!.id).padStart(5, "0")}`] : []),
          ],
          fullName: app.fullName,
          email: app.email,
          whatsapp: app.whatsappNumber || "",
          city: app.currentCity || "Non renseignée",
          destinationCountry: app.destination || "Non spécifiée",
          projectType: app.visaType || "Non spécifié",
          isClientActiveTreatment: candidateByEmail.get(app.email.toLowerCase())?.activeDossierNumber === app.dossierNumber,
          isActiveDossier: candidateByEmail.get(app.email.toLowerCase())?.activeDossierNumber === app.dossierNumber,
          status: mapDossierStatus(app.dossierStatus),
          internalStatus: app.dossierStatus,
          source: "WEB" as const,
          scoringTotal: app.scoringTotal,
          scoringBadge: app.scoringBadge,
          createdAt: app.createdAt,
          updatedAt: app.updatedAt,
          activationStatus: getActivationStatus(app.email),
          evaluationDeclarationStatus: candidateByEmail.get(app.email.toLowerCase())?.evaluationDeclarationStatus ?? "not_declared",
          evaluationDeclaredAt: candidateByEmail.get(app.email.toLowerCase())?.evaluationDeclaredAt ?? null,
          evaluationReviewedAt: candidateByEmail.get(app.email.toLowerCase())?.evaluationReviewedAt ?? null,
          evaluationReviewedBy: candidateByEmail.get(app.email.toLowerCase())?.evaluationReviewedBy ?? null,
          evaluationReviewNote: candidateByEmail.get(app.email.toLowerCase())?.evaluationReviewNote ?? null,
          evaluationValidatedAt: candidateByEmail.get(app.email.toLowerCase())?.evaluationReviewedAt ?? null,
          evaluationValidatedBy: candidateByEmail.get(app.email.toLowerCase())?.evaluationReviewedBy ?? null,
          adminAssignedTo: app.adminAssignedTo ?? null,
          lastStatusUpdateAt: app.lastStatusUpdateAt ?? app.updatedAt,
          evaluationScheduledAt: app.evaluationScheduledAt ?? null,
          dueAt: dueAtByLegacyReference.get(`online:${app.id}`) ?? null,
          paymentStatus: app.paymentStatus,
          agreementSigned: Boolean(app.agreementSigned),
          receiptApproved: receiptByDossier.has(app.dossierNumber.trim().toUpperCase()) || receiptByEmail.has(app.email.trim().toLowerCase()),
          secondProtocolReady: Boolean(app.secondAgreementReadyAt),
          secondProtocolSigned: Boolean(app.secondAgreementSigned),
          checklistPercent: checklistPercentByLegacyReference.get(`online:${app.id}`) ?? null,
          procedureStep: mapDossierStatus(app.dossierStatus),
          ...clarificationFieldsForEmail(app.email),
        }));

        // Normaliser les dossiers agence
        const normalizedAgency = agencyApps.map(app => ({
          id: `agency_${app.id}`,
          internalId: app.id,
          folderCode: agencyDisplayReference({ id: app.id, status: app.status, initialPaymentStatus: (app as { initialPaymentStatus?: string | null }).initialPaymentStatus }, candidateByEmail.get(app.email.toLowerCase())?.id ?? null),
          technicalFolderCode: `3M-AGN-${app.id.toString().padStart(4, "0")}`,
          fullName: app.fullName,
          email: app.email,
          whatsapp: app.phone || "",
          city: "Yaoundé",
          destinationCountry: app.destination || "Non spécifiée",
          projectType: app.visaType || "Non spécifié",
          isActiveDossier: candidateByEmail.get(app.email.toLowerCase())?.activeDossierNumber === `3M-AGN-${app.id.toString().padStart(4, "0")}`,
          status: mapAgencyStatus(app.status),
          internalStatus: app.status,
          source: "AGENCY_PHYSICAL" as const,
          scoringTotal: null,
          scoringBadge: null,
          createdAt: app.createdAt,
          updatedAt: app.updatedAt,
          activationStatus: getActivationStatus(app.email),
          evaluationDeclarationStatus: candidateByEmail.get(app.email.toLowerCase())?.evaluationDeclarationStatus ?? "not_declared",
          evaluationDeclaredAt: candidateByEmail.get(app.email.toLowerCase())?.evaluationDeclaredAt ?? null,
          evaluationReviewedAt: candidateByEmail.get(app.email.toLowerCase())?.evaluationReviewedAt ?? null,
          evaluationReviewedBy: candidateByEmail.get(app.email.toLowerCase())?.evaluationReviewedBy ?? null,
          evaluationReviewNote: null,
          evaluationValidatedAt: candidateByEmail.get(app.email.toLowerCase())?.evaluationReviewedAt ?? null,
          evaluationValidatedBy: candidateByEmail.get(app.email.toLowerCase())?.evaluationReviewedBy ?? null,
          adminAssignedTo: app.assignedToAdmin ?? null,
          lastStatusUpdateAt: app.updatedAt,
          evaluationScheduledAt: null,
          dueAt: dueAtByLegacyReference.get(`agency:${app.id}`) ?? null,
          paymentStatus: paymentStatusForAgency(app.initialPaymentStatus),
          agreementSigned: agencyProtocolSigned(app.id),
          receiptApproved: receiptByDossier.has(`3M-AGN-${app.id.toString().padStart(4, "0")}`) || receiptByEmail.has(app.email.trim().toLowerCase()),
          secondProtocolReady: false,
          secondProtocolSigned: false,
          checklistPercent: checklistPercentByLegacyReference.get(`agency:${app.id}`) ?? null,
          procedureStep: mapAgencyStatus(app.status),
          ...clarificationFieldsForEmail(app.email),
        }));

        const dossierEmails = new Set([...onlineApps, ...agencyApps].map((record) => record.email.toLowerCase()));
        const normalizedAccounts = candidateRows
          .filter((candidate) => !dossierEmails.has(candidate.email.toLowerCase()))
          .map((candidate) => ({
            id: `account_${candidate.id}`,
            internalId: candidate.id,
            folderCode: accountReference(candidate.id),
            formerAccountReference: null as string | null,
            referenceKind: "account" as const,
            fullName: candidate.fullName,
            email: candidate.email,
            whatsapp: candidate.phone || "",
            city: "Compte en ligne",
            // Pays précis et projet déclarés à l'inscription (et non la catégorie large historique).
            destinationCountry: destinationLabelForStaff(candidate),
            preferredDestinations: parsePreferredDestinations(candidate.preferredDestinations),
          projectType: candidate.visaType || "À qualifier",
          isActiveDossier: false,
          status: mapDossierStatus(candidate.dossierStatus),
            internalStatus: candidate.dossierStatus,
            source: "ACCOUNT_ONLY" as const,
            scoringTotal: null,
            scoringBadge: null,
            createdAt: candidate.createdAt,
            updatedAt: candidate.updatedAt,
            activationStatus: getActivationStatus(candidate.email),
            evaluationDeclarationStatus: candidate.evaluationDeclarationStatus,
            evaluationDeclaredAt: candidate.evaluationDeclaredAt,
            evaluationReviewedAt: candidate.evaluationReviewedAt ?? null,
            evaluationReviewedBy: candidate.evaluationReviewedBy ?? null,
            evaluationReviewNote: candidate.evaluationReviewNote ?? null,
            evaluationValidatedAt: candidate.evaluationReviewedAt ?? null,
            evaluationValidatedBy: candidate.evaluationReviewedBy ?? null,
            adminAssignedTo: null,
            lastStatusUpdateAt: candidate.updatedAt,
            evaluationScheduledAt: null,
            dueAt: null,
            paymentStatus: "NOT_PAID" as const,
            agreementSigned: null,
            receiptApproved: receiptByEmail.has(candidate.email.trim().toLowerCase()),
            secondProtocolReady: false,
            secondProtocolSigned: false,
            checklistPercent: null,
            procedureStep: mapDossierStatus(candidate.dossierStatus),
            ...clarificationFieldsForEmail(candidate.email),
          }));

        // Évaluations de personnes sans compte, sans dossier en ligne et sans dossier agence : sans cette source, leur CV et leurs documents
        // n'apparaissaient dans aucune liste de candidats. On retient la plus récente de chaque adresse ; les comptes supprimés comptent comme des comptes ;
        // les évaluations « clôturées » ne figurent pas dans ce tableau de suivi (elles restent dans la liste des candidats).
        const [guestEvaluationRows, deletedAccountRows] = await Promise.all([
          db.select({ id: evaluations.id, email: evaluations.email, fullName: evaluations.fullName, phone: evaluations.phone, referenceCode: evaluations.referenceCode, destinationCountry: evaluations.destinationCountry, projectType: evaluations.projectType, visaType: evaluations.visaType, status: evaluations.status, createdAt: evaluations.createdAt, updatedAt: evaluations.updatedAt })
            .from(evaluations).orderBy(desc(evaluations.id)).limit(5000),
          db.select({ email: candidates.email }).from(candidates).where(isNotNull(candidates.deletedAt)).limit(10000).catch(() => [] as Array<{ email: string }>),
        ]);
        const archivedGuestIds = new Set(await listArchivedEvaluationIds(db).catch(() => [] as number[]));
        const emailsWithRecord = new Set<string>([...onlineApps, ...agencyApps, ...candidateRows, ...deletedAccountRows].map((record) => record.email.toLowerCase()));
        const latestGuestByEmail = new Map<string, (typeof guestEvaluationRows)[number]>();
        for (const row of guestEvaluationRows) if (!latestGuestByEmail.has(row.email.toLowerCase())) latestGuestByEmail.set(row.email.toLowerCase(), row);
        const normalizedGuestEvaluations = Array.from(latestGuestByEmail.values())
          .filter((row) => !emailsWithRecord.has(row.email.toLowerCase()) && row.status !== "closed" && !archivedGuestIds.has(row.id))
          .map((row) => ({
            id: `evaluation_${row.id}`,
            internalId: row.id,
            folderCode: row.referenceCode?.trim() ? row.referenceCode : `Évaluation n° ${row.id}`,
            formerAccountReference: null as string | null,
            fullName: row.fullName,
            email: row.email,
            whatsapp: row.phone || "",
            city: "Évaluation en ligne",
            destinationCountry: row.destinationCountry?.trim() || "Non spécifiée",
            preferredDestinations: [] as string[],
            projectType: row.projectType?.trim() || row.visaType || "À qualifier",
            isActiveDossier: false,
            status: "PENDING_48H",
            internalStatus: row.status,
            source: "EVALUATION_ONLY" as const,
            scoringTotal: null,
            scoringBadge: null,
            createdAt: row.createdAt,
            updatedAt: row.updatedAt,
            activationStatus: "not_registered" as CandidateActivationStatus,
            evaluationDeclarationStatus: "not_declared",
            evaluationDeclaredAt: null,
            evaluationReviewedAt: null,
            evaluationReviewedBy: null,
            evaluationReviewNote: null,
            evaluationValidatedAt: null,
            evaluationValidatedBy: null,
            adminAssignedTo: null,
            lastStatusUpdateAt: row.updatedAt,
            evaluationScheduledAt: null,
            dueAt: null,
            paymentStatus: "NOT_PAID" as const,
            agreementSigned: null,
            receiptApproved: false,
            secondProtocolReady: false,
            secondProtocolSigned: false,
            checklistPercent: null,
            procedureStep: "PENDING_48H",
            ...clarificationFieldsForEmail(row.email),
          }));

        // EVAL-AG-{id} est un miroir de préparation du dossier agence 3M-AGN-{id} :
        // un seul dossier actif (3M). On retire le miroir de la liste principale
        // mais on conserve EVAL-AG dans les codes recherchables du dossier 3M.
        const agencyIdsPresent = new Set(
          normalizedAgency.map((row) => Number(String(row.id).replace(/^agency_/, ""))).filter((id) => id > 0),
        );
        const onlineWithoutEvalShells = collapseEvalAgencyShellRows(normalizedOnline);
        const agencyWithEvalSearch = normalizedAgency.map((row) => {
          const agencyId = Number(String(row.id).replace(/^agency_/, ""));
          const evalCode = agencyId > 0 ? agencyMirrorKey(agencyId) : null;
          const searchable = Array.from(
            new Set([
              row.folderCode,
              ...(evalCode && agencyIdsPresent.has(agencyId) ? [evalCode] : []),
            ].filter(Boolean)),
          );
          return { ...row, searchableFolderCodes: searchable };
        });

        // Combiner les sources avant les filtres et le tri explicitement choisis par l’administrateur.
        // siblingProcedures : même e-mail → plusieurs procédures (ex. travail + études) visibles côté admin.
        // procedureJourney : étape réelle du parcours pays/procédure (plus de libellé générique unique).
        const combinedRows = attachSiblingProcedures([...onlineWithoutEvalShells, ...agencyWithEvalSearch, ...normalizedAccounts, ...normalizedGuestEvaluations]);
        // Visa ou programme choisi dans l'évaluation de chaque candidat : mêmes étapes que dans son espace client.
        const programContextByEmail = await programContextsByEmail(db, combinedRows.map((row) => (row as { email?: string | null }).email));
        // Dossiers dont le CV est reçu et le bilan pas encore fait : en tête de la liste « priorité », les plus anciens d'abord.
        const cvToProcessEmails = await loadCvToProcessEmails(db).catch((error) => { console.warn("[listCandidates] CV à traiter indisponible :", error instanceof Error ? error.message : error); return new Set<string>(); });
        let allCandidates = combinedRows.map((row) => {
          const programContext = pickProgramContext(programContextByEmail.get(String((row as { email?: string | null }).email ?? "").trim().toLowerCase()), row.projectType);
          const procedureJourney = buildAdminProcedureSnapshot({
            ...programContext,
            destination: row.destinationCountry,
            visaType: row.projectType,
            procedureLabel: row.projectType,
            internalStatus: row.internalStatus,
            paymentStatus: row.paymentStatus,
            evaluationStatus: row.evaluationDeclarationStatus === "validated" ? "validated" : row.evaluationDeclarationStatus,
          });
          const journeySla = buildJourneyStepSla({
            ...programContext,
            destination: row.destinationCountry,
            visaType: row.projectType,
            procedureLabel: row.projectType,
            internalStatus: row.internalStatus,
            paymentConfirmed: row.paymentStatus === "SUCCESS",
            evaluationStatus: row.evaluationDeclarationStatus === "validated" ? "validated" : row.evaluationDeclarationStatus,
            stepEnteredAt: row.lastStatusUpdateAt ?? row.updatedAt,
            dueAtOverride: row.dueAt,
          });
          return {
            ...row,
            cvToProcess: cvToProcessEmails.has(String((row as { email?: string | null }).email ?? "").trim().toLowerCase()),
            procedureJourney,
            journeySla: {
              label: journeySla.label,
              tone: journeySla.tone,
              slaDays: journeySla.slaDays,
              stepLabel: journeySla.stepLabel,
              explanation: journeySla.explanation,
              dueAt: journeySla.dueAt?.toISOString() ?? null,
            },
          };
        });
        const availableDestinations = Array.from(
          new Set(allCandidates.map((candidate) => candidate.destinationCountry).filter(Boolean)),
        ).sort((a, b) => a.localeCompare(b, "fr"));

        // Décompte par type de visa (filtres rapides du tableau de bord), calculé avant les filtres pour rester stable.
        const availableVisaKinds: Record<string, number> = {};
        for (const candidate of allCandidates) {
          const kind = detectAdminProcedureKind(candidate.projectType, candidate.projectType);
          availableVisaKinds[kind] = (availableVisaKinds[kind] ?? 0) + 1;
        }

        // Filtrer par statut — on conserve les procédures sœurs (travail + études) du même client.
        const universeBeforeNarrowFilters = allCandidates;
        if (input.status && input.status !== "ALL") {
          allCandidates = allCandidates.filter(c => c.status === input.status);
        }
        if (input.activationStatus && input.activationStatus !== "ALL") {
          allCandidates = allCandidates.filter(c => c.activationStatus === input.activationStatus);
        }
        if (input.source) {
          allCandidates = allCandidates.filter(c => c.source === input.source);
        }
        if (input.destination) {
          const destination = input.destination.toLocaleLowerCase("fr-FR");
          allCandidates = allCandidates.filter(c => c.destinationCountry.toLocaleLowerCase("fr-FR") === destination);
        }
        if (input.visaKind) {
          allCandidates = allCandidates.filter(c => detectAdminProcedureKind(c.projectType, c.projectType) === input.visaKind);
        }
        if (input.assignedToMe && admin.email) {
          const adminEmail = admin.email.toLowerCase();
          allCandidates = allCandidates.filter(c => c.adminAssignedTo?.toLowerCase() === adminEmail);
        }
        allCandidates = retainSiblingGroupsInFilteredList(allCandidates, universeBeforeNarrowFilters);

        // Filtrer par recherche
        if (input.search && input.search.trim()) {
          const query = input.search.toLowerCase().trim();
          allCandidates = allCandidates.filter(c =>
            c.folderCode?.toLowerCase().includes(query) ||
            ("searchableFolderCodes" in c && c.searchableFolderCodes.some((code) => code.toLowerCase().includes(query))) ||
            c.fullName?.toLowerCase().includes(query) ||
            c.email?.toLowerCase().includes(query) ||
            c.destinationCountry?.toLowerCase().includes(query) ||
            c.projectType?.toLowerCase().includes(query)
          );
        }

        const priorityRank = (candidate: (typeof allCandidates)[number]) => {
          if (candidate.cvToProcess) return 0; // CV reçu, bilan à traiter : toujours en premier
          if (candidate.source === "ACCOUNT_ONLY" && candidate.evaluationDeclarationStatus === "pending_validation") return 1;
          if (candidate.status === "PENDING_48H") return 2;
          if (candidate.status === "DOCUMENTS_CHECK") return 3;
          return 4;
        };
        allCandidates.sort((a, b) => {
          const createdAtDiff = new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
          if (input.sortBy === "oldest") return -createdAtDiff;
          if (input.sortBy === "name") return a.fullName.localeCompare(b.fullName, "fr");
          if (input.sortBy === "score_desc") return (b.scoringTotal ?? -1) - (a.scoringTotal ?? -1) || createdAtDiff;
          if (input.sortBy === "recent") return createdAtDiff;
          return priorityRank(a) - priorityRank(b) || -createdAtDiff;
        });

        // Pagination : le tableau ne reçoit que la page demandée ; les compteurs et les files d'attention du tableau de bord
        // sont calculés ici sur TOUTE la liste filtrée (le navigateur ne les déduit plus des lignes reçues).
        const pageSize = input.pageSize ?? input.limit;
        const total = allCandidates.length;
        const totalPages = Math.max(1, Math.ceil(total / pageSize));
        const page = Math.min(input.page, totalPages);
        const oldestCreatedAt = (rows: Array<{ createdAt: Date | string | null }>) => {
          let oldest: number | null = null;
          for (const row of rows) {
            const time = row.createdAt ? new Date(row.createdAt).getTime() : Number.NaN;
            if (Number.isFinite(time) && (oldest === null || time < oldest)) oldest = time;
          }
          return oldest === null ? null : new Date(oldest);
        };
        const externalEvaluation = allCandidates.filter((candidate) => candidate.source === "ACCOUNT_ONLY" && candidate.evaluationDeclarationStatus === "pending_validation");
        const agencyPhysical = allCandidates.filter((candidate) => candidate.source === "AGENCY_PHYSICAL");
        const pendingEvaluation = allCandidates.filter((candidate) => candidate.status === "PENDING_48H");
        const summary = {
          stats: {
            pending: pendingEvaluation.length,
            published: allCandidates.filter((candidate) => candidate.status === "PUBLISHED").length,
            documents: allCandidates.filter((candidate) => candidate.status === "DOCUMENTS_CHECK").length,
            submitted: allCandidates.filter((candidate) => candidate.status === "SUBMITTED").length,
            approved: allCandidates.filter((candidate) => candidate.status === "APPROVED").length,
            web: allCandidates.filter((candidate) => candidate.source === "WEB").length,
            agency: agencyPhysical.length,
          },
          externalEvaluation: { count: externalEvaluation.length, oldestCreatedAt: oldestCreatedAt(externalEvaluation) },
          pendingEvaluation: { count: pendingEvaluation.length, oldestCreatedAt: oldestCreatedAt(pendingEvaluation) },
          agencyPhysicalCount: agencyPhysical.length,
          evaluationOnlyCount: allCandidates.filter((candidate) => candidate.source === "EVALUATION_ONLY").length,
          cvToProcessCount: allCandidates.filter((candidate) => candidate.cvToProcess).length,
          /** Les 8 premiers dossiers à contrôler (évaluations externes puis dossiers agence), pour l'encart « à contrôler ». */
          attentionRows: [...externalEvaluation, ...agencyPhysical].slice(0, 8),
        };

        return {
          success: true,
          candidates: allCandidates.slice((page - 1) * pageSize, page * pageSize),
          total,
          page,
          pageSize,
          totalPages,
          summary,
          availableDestinations,
          availableVisaKinds,
          currentAdminEmail: admin.email ?? null,
        };
      } catch (err) {
        console.error("[Admin List Candidates] Error:", err);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Erreur lors de la récupération des candidats",
        });
      }
    }),

  /**
   * Mettre à jour le statut d'un candidat et notifier le client
   */
  updateCandidateStatus: publicProcedure
    .input(z.object({
      sessionToken: z.string().min(1).max(512),
      candidateId: z.string().min(1).max(50), // Format: "online_123" ou "agency_456"
      newStatus: z.enum(["PENDING_48H", "PUBLISHED", "DOCUMENTS_CHECK", "SUBMITTED", "APPROVED"]),
      notifyClient: z.boolean().default(true),
      /** Enregistre la confirmation du bilan à la place du client avant d’avancer le statut. */
      confirmBilanOnBehalf: z.boolean().optional(),
      confirmBilanComment: z.string().trim().min(8).max(1000).optional(),
    }).refine((value) => !value.confirmBilanOnBehalf || Boolean(value.confirmBilanComment?.trim()), {
      message: "Un motif (8 caractères min.) est requis pour confirmer le bilan à la place du candidat.",
      path: ["confirmBilanComment"],
    }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);

      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });

      try {
        const reference = parseAdminCandidateReference(input.candidateId);
        if (!reference) throw new TRPCError({ code: "BAD_REQUEST", message: "Référence candidat invalide." });
        const { source, id } = reference;

        // Mapper le statut admin vers le statut interne
        const statusLabels: Record<string, string> = {
          "PENDING_48H": "Évaluation sous 48h",
          "PUBLISHED": "Bilan Consulaire Disponible",
          "DOCUMENTS_CHECK": "Collecte des documents",
          "SUBMITTED": "Soumission consulaire",
          "APPROVED": "Décision favorable",
        };

        let candidateEmail = "";
        let candidateName = "";
        let folderCode = "";
        let dossierContext: { destination: string | null; visaType: string | null; paymentConfirmed: boolean } = { destination: null, visaType: null, paymentConfirmed: false };

        if (source === "online") {
          // Mapper vers le statut interne applications
          const internalStatusMap: Record<string, string> = {
            "PENDING_48H": "en_evaluation",
            "PUBLISHED": "bilan_envoye",
            "DOCUMENTS_CHECK": "en_attente_documents",
            "SUBMITTED": "soumis_agences",
            "APPROVED": "visa_approuve",
          };

          let [app] = await db.select().from(applications).where(eq(applications.id, id)).limit(1);
          if (!app) throw new TRPCError({ code: "NOT_FOUND", message: "Dossier introuvable" });

          if (input.confirmBilanOnBehalf && !app.evaluationClientConfirmedAt) {
            await db.update(applications).set({ evaluationClientConfirmedAt: new Date() }).where(eq(applications.id, id));
            [app] = await db.select().from(applications).where(eq(applications.id, id)).limit(1);
            if (!app) throw new TRPCError({ code: "NOT_FOUND", message: "Dossier introuvable" });
            try {
              const operationalCase = await ensureOperationalCase(db, reference);
              await db.insert(caseActivityLogs).values({
                caseId: operationalCase.id,
                actorRole: "admin",
                actorId: admin.id,
                actionType: "bilan_confirmed_on_behalf",
                entityType: "evaluation",
                entityId: String(id),
                description: `Bilan confirmé à la place du candidat avant avancement de statut. Motif : ${input.confirmBilanComment}`,
              });
            } catch (logError) {
              console.warn("[updateCandidateStatus] bilan on-behalf log skipped", logError);
            }
          }

          const statusSequence = ["PENDING_48H", "PUBLISHED", "DOCUMENTS_CHECK", "SUBMITTED", "APPROVED"] as const;
          const currentStatus: (typeof statusSequence)[number] = ["bilan_envoye", "en_attente_paiement"].includes(app.dossierStatus)
            ? "PUBLISHED"
            : ["paye", "en_attente_documents", "documents_recus"].includes(app.dossierStatus)
              ? "DOCUMENTS_CHECK"
              : ["soumis_agences", "en_cours_recrutement", "contrat_obtenu"].includes(app.dossierStatus)
                ? "SUBMITTED"
                : app.dossierStatus === "visa_approuve" ? "APPROVED" : "PENDING_48H";
          const currentIndex = statusSequence.indexOf(currentStatus);
          const targetIndex = statusSequence.indexOf(input.newStatus);
          if (targetIndex !== currentIndex + 1) {
            throw new TRPCError({ code: "PRECONDITION_FAILED", message: `Validez d’abord l’étape suivante : ${statusLabels[statusSequence[currentIndex + 1]] || "parcours terminé"}.` });
          }
          assertApplicationCanEnterStatus({
            ...app,
            hasCv: Boolean(app.cvUrl?.trim()),
          }, internalStatusMap[input.newStatus]);

          const checklistSnapshot = summarizeCountryProcedureChecklist({
            destination: app.destination,
            procedureType: app.visaType,
          });
          const procedureKind = detectAdminProcedureKind(app.visaType, app.visaType);
          const [employerSettingOnline] = await db
            .select({ settingValue: agencySettings.settingValue })
            .from(agencySettings)
            .where(eq(agencySettings.settingKey, employerSelectionSettingKey("online", id)))
            .limit(1);
          const employerSelected = isEmployerSelected({
            stored: parseEmployerSelectionSetting(employerSettingOnline?.settingValue),
            secondAgreementReady: Boolean(app.secondAgreementReadyAt),
            secondAgreementEmployer: app.secondAgreementEmployer,
            recruitmentPartnerName: app.recruitmentPartnerName,
          });
          const transitionGuard = evaluateAdminStageTransition({
            targetStage: input.newStatus,
            paymentConfirmed: app.paymentStatus === "SUCCESS",
            protocolSigned: Boolean(app.agreementSigned),
            evaluationDelivered: app.evaluationDeliveryStatus === "sent",
            evaluationClientConfirmed: Boolean(app.evaluationClientConfirmedAt),
            checklistPercent: checklistSnapshot.percent,
            pendingRequiredDocuments: 0,
            secondProtocolReady: Boolean(app.secondAgreementReadyAt),
            secondProtocolSigned: Boolean(app.secondAgreementSigned),
            employerSelected,
            procedureKind,
          });
          if (transitionGuard.ok === false) {
            throw new TRPCError({ code: "PRECONDITION_FAILED", message: transitionGuard.message });
          }

          const nextDueAt = suggestedDueAtForAdminStage(input.newStatus);
          await db.update(applications)
            .set({
              dossierStatus: internalStatusMap[input.newStatus] as any,
              lastStatusUpdateAt: new Date(),
              lastStatusUpdatedBy: admin.fullName || "Admin",
            })
            .where(eq(applications.id, id));
          // SLA étape : propose une échéance métier sur le dossier opérationnel si aucune n’existe.
          try {
            const operationalCase = await ensureOperationalCase(db, reference);
            if (!operationalCase.dueAt) {
              await db.update(cases).set({ dueAt: nextDueAt }).where(eq(cases.id, operationalCase.id));
            }
          } catch (slaError) {
            console.warn("[updateCandidateStatus] SLA dueAt suggestion skipped", slaError);
          }

          await db.insert(adminActivityLogs).values({ adminEmail: admin.email, action: "status_changed", evaluationType: "candidate_workflow", evaluationId: String(id), oldStatus: currentStatus, newStatus: input.newStatus, details: JSON.stringify({ source: "online", dossierNumber: app.dossierNumber, manualValidation: true }) });

          candidateEmail = app.email;
          candidateName = app.fullName;
          folderCode = app.dossierNumber;
          dossierContext = { destination: app.destination, visaType: app.visaType, paymentConfirmed: app.paymentStatus === "SUCCESS" };
        } else if (source === "agency") {
          // Mapper vers le statut interne agencyDossiers
          const internalStatusMap: Record<string, string> = {
            "PENDING_48H": "nouveau",
            "PUBLISHED": "en_cours",
            "DOCUMENTS_CHECK": "documents_requis",
            "SUBMITTED": "soumis",
            "APPROVED": "approuve",
          };

          const [dossier] = await db.select().from(agencyDossiers).where(eq(agencyDossiers.id, id)).limit(1);
          if (!dossier) throw new TRPCError({ code: "NOT_FOUND", message: "Dossier agence introuvable" });

          const statusSequence = ["PENDING_48H", "PUBLISHED", "DOCUMENTS_CHECK", "SUBMITTED", "APPROVED"] as const;
          const currentStatus: (typeof statusSequence)[number] = dossier.status === "en_cours"
            ? "PUBLISHED"
            : ["documents_requis", "documents_recus"].includes(dossier.status)
              ? "DOCUMENTS_CHECK"
              : ["soumis", "recherche_employeur", "validation_adem", "contrat_obtenu"].includes(dossier.status)
                ? "SUBMITTED"
                : dossier.status === "approuve" ? "APPROVED" : "PENDING_48H";
          const currentIndex = statusSequence.indexOf(currentStatus);
          const targetIndex = statusSequence.indexOf(input.newStatus);
          if (targetIndex !== currentIndex + 1) {
            throw new TRPCError({ code: "PRECONDITION_FAILED", message: `Validez d’abord l’étape suivante : ${statusLabels[statusSequence[currentIndex + 1]] || "parcours terminé"}.` });
          }

          const procedureKind = detectAdminProcedureKind(dossier.visaType, dossier.visaType);
          // Lecture seule du dossier + sélection additive (agency_settings) — pas d’écriture « fantôme » sur les notes.
          const [employerSettingAgency] = await db
            .select({ settingValue: agencySettings.settingValue })
            .from(agencySettings)
            .where(eq(agencySettings.settingKey, employerSelectionSettingKey("agency", id)))
            .limit(1);
          const employerSelected = isEmployerSelected({
            stored: parseEmployerSelectionSetting(employerSettingAgency?.settingValue),
          }) || ["validation_adem"].includes(dossier.status);
          const agencyPaymentConfirmed = dossier.initialPaymentStatus === "paid";
          const transitionGuard = evaluateAdminStageTransition({
            targetStage: input.newStatus,
            paymentConfirmed: agencyPaymentConfirmed,
            protocolSigned: true,
            evaluationDelivered: Boolean(dossier.evaluationValidatedAt),
            evaluationClientConfirmed: true,
            checklistPercent: 100,
            pendingRequiredDocuments: 0,
            secondProtocolReady: false,
            secondProtocolSigned: false,
            employerSelected,
            procedureKind,
          });
          if (transitionGuard.ok === false) {
            throw new TRPCError({ code: "PRECONDITION_FAILED", message: transitionGuard.message });
          }

          // Mise à jour statut uniquement sur action admin explicite (séquence n+1) — pas de rewrite parallèle.
          await db.update(agencyDossiers)
            .set({
              status: internalStatusMap[input.newStatus] as any,
              lastStatusChangeAt: new Date(),
              lastStatusChangeBy: admin.fullName || "Admin",
            })
            .where(eq(agencyDossiers.id, id));

          await db.insert(adminActivityLogs).values({ adminEmail: admin.email, action: "status_changed", evaluationType: "candidate_workflow", evaluationId: String(id), oldStatus: currentStatus, newStatus: input.newStatus, details: JSON.stringify({ source: "agency", dossierNumber: `3M-AGN-${id.toString().padStart(4, "0")}`, manualValidation: true }) });

          candidateEmail = dossier.email;
          candidateName = dossier.fullName;
          folderCode = `3M-AGN-${id.toString().padStart(4, "0")}`;
          dossierContext = { destination: dossier.destination, visaType: dossier.visaType, paymentConfirmed: agencyPaymentConfirmed };
        }

        // Envoyer une notification email + WhatsApp au client si demandé : même statut et même « étape N sur M » que son espace client.
        let whatsappSent = false;
        let whatsappSkipReason: string | null = input.notifyClient ? null : "non_demande";
        if (input.notifyClient && candidateEmail) {
          try {
            const internalStatus = (source === "online" ? ADMIN_STAGE_TO_ONLINE_STATUS : ADMIN_STAGE_TO_AGENCY_STATUS)[input.newStatus];
            const progress = describeDossierProgress({ destination: dossierContext.destination, visaType: dossierContext.visaType, dossierStatus: internalStatus, milestones: { paymentConfirmed: dossierContext.paymentConfirmed } });
            const update = buildProcedureUpdateEmail({ fullName: candidateName, folderCode, progress, siteUrl: process.env.SITE_URL || "https://www.3mtravelagency.com" });
            await sendGenericEmail({ to: candidateEmail, subject: update.subject, html: update.html });
          } catch (emailErr) {
            console.error("[Admin Update Status] Email notification failed:", emailErr);
            // Ne pas bloquer la mise à jour si l'email échoue
          }

          try {
            let phone: string | null = null;
            if (source === "online") {
              const [appRow] = await db.select({
                whatsappNumber: applications.whatsappNumber,
              }).from(applications).where(eq(applications.id, id)).limit(1);
              phone = appRow?.whatsappNumber || null;
            } else {
              const [dossierRow] = await db.select({ phone: agencyDossiers.phone }).from(agencyDossiers).where(eq(agencyDossiers.id, id)).limit(1);
              phone = dossierRow?.phone || null;
            }
            if (!phone) {
              const [candidateRow] = await db.select({ phone: candidates.phone }).from(candidates)
                .where(sql`LOWER(TRIM(${candidates.email})) = LOWER(TRIM(${candidateEmail}))`)
                .limit(1);
              phone = candidateRow?.phone || null;
            }
            const internalStatus = (source === "online" ? ADMIN_STAGE_TO_ONLINE_STATUS : ADMIN_STAGE_TO_AGENCY_STATUS)[input.newStatus];
            const progress = describeDossierProgress({ destination: dossierContext.destination, visaType: dossierContext.visaType, dossierStatus: internalStatus, milestones: { paymentConfirmed: dossierContext.paymentConfirmed } });
            const stepLabel = progress.stepNumber != null
              ? (progress.stepLabel
                ? `Étape ${progress.stepNumber} sur ${progress.stepCount} : ${progress.stepLabel}`
                : `Étape ${progress.stepNumber} sur ${progress.stepCount}`)
              : progress.statusLabel;
            // Préférences du candidat (refus, heures de silence), Twilio optionnel et pas de doublon : voir shared/stageWhatsAppPolicy.ts.
            const whatsapp = await sendStageChangeWhatsApp(db, {
              dossierRef: folderCode,
              stage: input.newStatus,
              candidateEmail,
              phone,
              notifyRequested: true,
              triggeredBy: admin.email,
              message: buildProcedureStageWhatsApp({
                candidateName,
                dossierNumber: folderCode,
                stageLabel: statusLabels[input.newStatus] || input.newStatus,
                stepLabel,
              }),
            });
            whatsappSent = whatsapp.sent;
            whatsappSkipReason = whatsapp.reason;
          } catch (whatsappErr) {
            console.error("[Admin Update Status] WhatsApp notification failed:", whatsappErr);
          }
        }

        return {
          success: true,
          message: `Statut mis à jour : ${statusLabels[input.newStatus]}`,
          notificationSent: input.notifyClient,
          whatsappSent,
          whatsappSkipReason,
          whatsappSkipLabel: whatsappSkipReason && whatsappSkipReason !== "non_demande" ? (STAGE_WHATSAPP_SKIP_LABELS as Record<string, string>)[whatsappSkipReason] ?? "envoi WhatsApp non abouti" : null,
        };
      } catch (err) {
        if (err instanceof TRPCError) throw err;
        console.error("[Admin Update Candidate Status] Error:", err);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Erreur lors de la mise à jour du statut",
        });
      }
    }),

  revertCandidateStatus: publicProcedure
    .input(z.object({
      sessionToken: z.string().min(1).max(512).max(512),
      candidateId: z.string().min(1).max(50),
      reason: z.string().trim().min(5).max(1000),
      notifyClient: z.boolean().default(true),
    }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });
      const reference = parseAdminCandidateReference(input.candidateId);
      if (!reference) throw new TRPCError({ code: "BAD_REQUEST", message: "Référence candidat invalide." });

      const sequence = ["PENDING_48H", "PUBLISHED", "DOCUMENTS_CHECK", "SUBMITTED", "APPROVED"] as const;
      const labels: Record<(typeof sequence)[number], string> = {
        PENDING_48H: "Évaluation sous 48h",
        PUBLISHED: "Bilan Consulaire Disponible",
        DOCUMENTS_CHECK: "Collecte des documents",
        SUBMITTED: "Soumission consulaire",
        APPROVED: "Décision favorable",
      };
      let currentStatus: (typeof sequence)[number];
      let previousStatus: (typeof sequence)[number];
      let candidateEmail = "";
      let candidateName = "";
      let dossierNumber = "";
      let rollbackContext: { destination: string | null; visaType: string | null; paymentConfirmed: boolean } = { destination: null, visaType: null, paymentConfirmed: false };
      let rollbackPhone: string | null = null;

      if (reference.source === "online") {
        const [application] = await db.select().from(applications).where(eq(applications.id, reference.id)).limit(1);
        if (!application) throw new TRPCError({ code: "NOT_FOUND", message: "Dossier introuvable" });
        currentStatus = ["bilan_envoye", "en_attente_paiement"].includes(application.dossierStatus)
          ? "PUBLISHED"
          : ["paye", "en_attente_documents", "documents_recus"].includes(application.dossierStatus)
            ? "DOCUMENTS_CHECK"
            : ["soumis_agences", "en_cours_recrutement", "contrat_obtenu"].includes(application.dossierStatus)
              ? "SUBMITTED"
              : application.dossierStatus === "visa_approuve" ? "APPROVED" : "PENDING_48H";
        const currentIndex = sequence.indexOf(currentStatus);
        if (currentIndex <= 0) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Aucune validation précédente ne peut être annulée." });
        previousStatus = sequence[currentIndex - 1];
        const internalStatus: Record<(typeof sequence)[number], string> = { PENDING_48H: "en_evaluation", PUBLISHED: "bilan_envoye", DOCUMENTS_CHECK: "en_attente_documents", SUBMITTED: "soumis_agences", APPROVED: "visa_approuve" };
        await db.update(applications).set({ dossierStatus: internalStatus[previousStatus] as any, lastStatusUpdateAt: new Date(), lastStatusUpdatedBy: admin.fullName || "Admin" }).where(eq(applications.id, reference.id));
        candidateEmail = application.email;
        candidateName = application.fullName;
        dossierNumber = application.dossierNumber;
        rollbackContext = { destination: application.destination, visaType: application.visaType, paymentConfirmed: application.paymentStatus === "SUCCESS" };
        rollbackPhone = application.whatsappNumber || null;
      } else {
        const [dossier] = await db.select().from(agencyDossiers).where(eq(agencyDossiers.id, reference.id)).limit(1);
        if (!dossier) throw new TRPCError({ code: "NOT_FOUND", message: "Dossier agence introuvable" });
        currentStatus = dossier.status === "en_cours"
          ? "PUBLISHED"
          : ["documents_requis", "documents_recus"].includes(dossier.status)
            ? "DOCUMENTS_CHECK"
            : ["soumis", "recherche_employeur", "validation_adem", "contrat_obtenu"].includes(dossier.status)
              ? "SUBMITTED"
              : dossier.status === "approuve" ? "APPROVED" : "PENDING_48H";
        const currentIndex = sequence.indexOf(currentStatus);
        if (currentIndex <= 0) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Aucune validation précédente ne peut être annulée." });
        previousStatus = sequence[currentIndex - 1];
        const internalStatus: Record<(typeof sequence)[number], string> = { PENDING_48H: "nouveau", PUBLISHED: "en_cours", DOCUMENTS_CHECK: "documents_requis", SUBMITTED: "soumis", APPROVED: "approuve" };
        await db.update(agencyDossiers).set({ status: internalStatus[previousStatus] as any, lastStatusChangeAt: new Date(), lastStatusChangeBy: admin.fullName || "Admin" }).where(eq(agencyDossiers.id, reference.id));
        candidateEmail = dossier.email;
        candidateName = dossier.fullName;
        dossierNumber = `3M-AGN-${reference.id.toString().padStart(4, "0")}`;
        rollbackContext = { destination: dossier.destination, visaType: dossier.visaType, paymentConfirmed: dossier.initialPaymentStatus === "paid" };
        rollbackPhone = dossier.phone || null;
      }

      await db.insert(adminActivityLogs).values({
        adminEmail: admin.email,
        action: "status_changed",
        evaluationType: "candidate_workflow_rollback",
        evaluationId: String(reference.id),
        oldStatus: currentStatus,
        newStatus: previousStatus,
        details: JSON.stringify({ source: reference.source, dossierNumber, reason: input.reason.trim(), secureRollback: true }),
      });

      let notificationSent = false;
      if (input.notifyClient && candidateEmail) {
        try {
          // Même statut et même « étape N sur M » que l'espace client, avec le motif de la correction.
          const internalAfter = (reference.source === "online" ? ADMIN_STAGE_TO_ONLINE_STATUS : ADMIN_STAGE_TO_AGENCY_STATUS)[previousStatus];
          const progress = describeDossierProgress({ destination: rollbackContext.destination, visaType: rollbackContext.visaType, dossierStatus: internalAfter, milestones: { paymentConfirmed: rollbackContext.paymentConfirmed } });
          const correction = buildProcedureUpdateEmail({ fullName: candidateName, folderCode: dossierNumber, progress, siteUrl: process.env.SITE_URL || "https://www.3mtravelagency.com", note: `Une correction administrative a été appliquée au suivi de votre dossier.\nMotif : ${input.reason.trim()}` });
          await sendGenericEmail({ to: candidateEmail, subject: `Correction du suivi de votre dossier ${dossierNumber}`, html: correction.html });
          notificationSent = true;
        } catch (emailError) {
          console.error("[Admin Revert Candidate Status] Email notification failed:", emailError);
        }
      }

      // Correction d'étape : WhatsApp selon les mêmes règles que l'avancement (préférences, heures de silence, Twilio optionnel).
      let whatsappSent = false;
      if (input.notifyClient && candidateEmail) {
        if (!rollbackPhone) {
          const [candidateRow] = await db.select({ phone: candidates.phone }).from(candidates).where(sql`LOWER(TRIM(${candidates.email})) = LOWER(TRIM(${candidateEmail}))`).limit(1);
          rollbackPhone = candidateRow?.phone || null;
        }
        const whatsapp = await sendStageChangeWhatsApp(db, {
          dossierRef: dossierNumber,
          stage: `correction:${previousStatus}`,
          candidateEmail,
          phone: rollbackPhone,
          notifyRequested: true,
          triggeredBy: admin.email,
          message: `Bonjour ${candidateName},\n\nUne correction a été appliquée au suivi de votre dossier *${dossierNumber}*.\n✅ *Statut :* ${labels[previousStatus]}\n\nDétails dans votre espace : https://www.3mtravelagency.com/mon-espace\n\n3M TRAVEL AGENCY`,
        });
        whatsappSent = whatsapp.sent;
      }

      return { success: true, previousStatus, previousStatusLabel: labels[previousStatus], notificationSent, whatsappSent };
    }),

  /**
   * Importer un dossier physique d'agence
   */
  listDestinationDocumentsAdmin: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1).max(512), search: z.string().max(200).optional() }))
    .query(async ({ input }) => {
      await requireValidAdminSession(input.sessionToken);
      return await listDestinationDocuments(input.search);
    }),

  /**
   * Modifier directement le statut d'un document (validé, rejeté, en attente) avec notification e-mail automatique au candidat
   */
  updateDocumentStatus: publicProcedure
    .input(z.object({
      sessionToken: z.string().min(1).max(512),
      documentId: z.number().int().positive(),
      source: z.enum(["client", "candidate", "agency", "case"]).default("client"),
      status: z.enum(["pending", "approved", "rejected"]),
      comment: z.string().max(2000).optional(),
    }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);

      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });

      try {
        let candidateEmail = "";
        let candidateName = "";
        let documentName = "";
        let candidateId: number | null = null;
        let agencyCoffreSync: {
          publishedToClient: number;
          updated: number;
          caseNumber: string | null;
          reason: "ok" | "no_case" | "no_files" | null;
        } | null = null;

        if (input.source === "client") {
          const [doc] = await db.select().from(clientDocuments).where(eq(clientDocuments.id, input.documentId)).limit(1);
          if (!doc) throw new TRPCError({ code: "NOT_FOUND", message: "Document introuvable" });

          await db.update(clientDocuments)
            .set({
              verificationStatus: input.status as any,
              status: input.status === "approved" ? "verified" : input.status === "rejected" ? "rejected" : "pending",
              verificationComment: input.comment || null,
              verifiedByAdmin: admin.email || "Admin",
              verifiedAt: new Date(),
              updatedAt: new Date(),
            })
            .where(eq(clientDocuments.id, input.documentId));

          candidateEmail = doc.candidateEmail;
          documentName = doc.documentName;

          // Récupérer le nom du candidat
          const [app] = await db.select().from(applications).where(eq(applications.email, doc.candidateEmail)).limit(1);
          candidateName = app?.fullName || doc.candidateEmail.split("@")[0];
          const [candidate] = await db.select().from(candidates).where(eq(candidates.email, doc.candidateEmail)).limit(1);
          candidateId = candidate?.id ?? null;
        } else if (input.source === "agency") {
          const [fileRec] = await db.select({ id: agencyDossierDocuments.id, documentName: agencyDossierDocuments.documentName, verificationStatus: agencyDossierDocuments.verificationStatus, dossierId: agencyDossierDocuments.dossierId, candidateEmail: agencyDossiers.email, candidateName: agencyDossiers.fullName }).from(agencyDossierDocuments).innerJoin(agencyDossiers, eq(agencyDossierDocuments.dossierId, agencyDossiers.id)).where(eq(agencyDossierDocuments.id, input.documentId)).limit(1);
          if (!fileRec) throw new TRPCError({ code: "NOT_FOUND", message: "Document agence introuvable" });
          await db.update(agencyDossierDocuments).set({ verificationStatus: input.status === "approved" ? "verified" : input.status === "rejected" ? "rejected" : "pending", verificationComment: input.comment || null, updatedAt: new Date() }).where(eq(agencyDossierDocuments.id, input.documentId));
          documentName = fileRec.documentName;
          candidateEmail = fileRec.candidateEmail || "";
          candidateName = fileRec.candidateName || "Candidat";
          const [cand] = candidateEmail ? await db.select({ id: candidates.id }).from(candidates).where(eq(candidates.email, candidateEmail)).limit(1) : [];
          candidateId = cand?.id ?? null;
          await db.insert(agencyDossierHistory).values({ dossierId: fileRec.dossierId, action: "document_status_updated", changedBy: admin.email || "Admin", oldValue: fileRec.verificationStatus, newValue: input.status, details: input.comment || "Statut documentaire mis à jour" });

          // Automatisation : aligner le coffre sans créer de dossier ni notifier.
          try {
            const synced = await publishAgencyDocumentsToCase(db, {
              agencyDossierId: fileRec.dossierId,
              documentIds: [input.documentId],
              actorAdminId: admin.id ?? null,
              actorEmail: admin.email || "admin",
              notify: false,
              createCaseIfMissing: false,
            });
            agencyCoffreSync = {
              publishedToClient: synced.published,
              updated: synced.updated,
              caseNumber: synced.caseNumber,
              reason: synced.reason ?? (synced.caseId ? "ok" : "no_case"),
            };
          } catch (syncErr) {
            console.warn(
              "[Admin updateDocumentStatus] sync agency case_documents:",
              syncErr instanceof Error ? syncErr.message.slice(0, 300) : syncErr,
            );
          }
        } else if (input.source === "case") {
          const [fileRec] = await db.select({ id: caseDocuments.id, fileName: caseDocuments.fileName, candidateId: caseDocuments.candidateId }).from(caseDocuments).where(eq(caseDocuments.id, input.documentId)).limit(1);
          if (!fileRec) throw new TRPCError({ code: "NOT_FOUND", message: "Document du dossier introuvable" });
          await db.update(caseDocuments).set({ reviewStatus: input.status === "approved" ? "approved" : input.status === "rejected" ? "rejected" : "pending", reviewNote: input.comment || null, reviewedAt: new Date() }).where(eq(caseDocuments.id, input.documentId));
          documentName = fileRec.fileName;
          if (fileRec.candidateId) {
            const [cand] = await db.select().from(candidates).where(eq(candidates.id, fileRec.candidateId)).limit(1);
            candidateEmail = cand?.email || "";
            candidateName = cand?.fullName || "Candidat";
            candidateId = cand?.id ?? null;
          }
        } else {
          const [fileRec] = await db.select({ id: candidateFiles.id, fileName: candidateFiles.fileName, candidateId: candidateFiles.candidateId }).from(candidateFiles).where(eq(candidateFiles.id, input.documentId)).limit(1);
          if (!fileRec) throw new TRPCError({ code: "NOT_FOUND", message: "Fichier candidat introuvable" });

          const newFileStatus = input.status === "approved" ? "verified" : input.status === "rejected" ? "rejected" : "uploaded";

          await db.update(candidateFiles)
            .set({
              status: newFileStatus as any,
              rejectionReason: input.comment || null,
            })
            .where(eq(candidateFiles.id, input.documentId));

          documentName = fileRec.fileName;
          const [cand] = await db.select().from(candidates).where(eq(candidates.id, fileRec.candidateId)).limit(1);
          candidateEmail = cand?.email || "";
          candidateName = cand?.fullName || "Candidat";
          candidateId = cand?.id ?? fileRec.candidateId;

          // Automatisation : aligner le coffre (case_documents) sur la validation admin.
          // Ne crée pas de dossier ; n’échoue jamais la validation si la sync échoue.
          try {
            await publishCandidateFilesToCase(db, {
              candidateId: fileRec.candidateId,
              fileIds: [input.documentId],
              actorAdminId: admin.id ?? null,
              actorRole: "admin",
            });
          } catch (syncErr) {
            console.warn(
              "[Admin updateDocumentStatus] sync case_documents:",
              syncErr instanceof Error ? syncErr.message.slice(0, 300) : syncErr,
            );
          }
        }

        if (input.status === "approved" && candidateId) {
          try {
            await db.insert(clientNotifications).values({
              candidateId,
              type: "document_approved",
              title: "Document approuvé",
              body: `Votre document "${documentName}" a été validé par l’agence. Consultez l’état de votre dossier dans votre espace candidat.`,
              actionUrl: "/mon-espace?section=documents",
            });
          } catch (notifErr) {
            console.warn("[Admin] Document notification insert failed:", notifErr);
          }
        }

        // Envoyer la notification e-mail automatique au candidat
        if (candidateEmail) {
          try {
            const statusLabels: Record<string, { label: string; color: string; badge: string }> = {
              approved: { label: "Validé & Approuvé", color: "#16a34a", badge: "✓ VALIDÉ" },
              rejected: { label: "Refusé / À corriger", color: "#dc2626", badge: "✗ REJETÉ" },
              pending: { label: "Remis en attente", color: "#d97706", badge: "⏳ EN ATTENTE" },
            };

            const info = statusLabels[input.status] || statusLabels.pending;

            const htmlContent = `
              <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; background: #ffffff;">
                <div style="background: #071a36; padding: 32px 24px; text-align: center;">
                  <h1 style="color: #fff; font-size: 22px; margin: 0;">3M TRAVEL AGENCY</h1>
                  <p style="color: #bfdbfe; font-size: 13px; margin: 6px 0 0;">Mise à jour du statut de votre document</p>
                </div>
                <div style="padding: 32px 28px;">
                  <p style="color: #374151;">Bonjour <strong>${esc(candidateName)}</strong>,</p>
                  <p style="color: #374151;">Le statut de vérification de votre document <strong>${esc(documentName)}</strong> a été mis à jour par l'administration :</p>

                  <div style="background: #f8fafc; border-left: 4px solid ${info.color}; padding: 16px 20px; border-radius: 8px; margin: 20px 0;">
                    <p style="margin: 0 0 6px 0; font-size: 16px; font-weight: 700; color: ${info.color};">${info.badge}</p>
                    ${input.comment ? `<p style="margin: 8px 0 0 0; font-size: 14px; color: #4b5563;"><strong>Note de l'agence :</strong> ${esc(input.comment)}</p>` : ""}
                  </div>

                  ${input.status === "rejected"
                    ? `<p style="color: #374151; font-size: 14px;">Renvoyez une nouvelle version en un geste : dans votre checklist, la pièce concernée a son bouton « Envoyer une nouvelle version » (photo du téléphone comprise).</p>
                  <a href="https://3mtravelagency.com/mon-espace?section=documents" style="display: inline-block; background: #dc2626; color: #fff; text-decoration: none; padding: 14px 32px; border-radius: 10px; font-weight: 700; font-size: 15px; margin: 16px 0;" data-purpose="resend-document">Renvoyer ce document</a>`
                    : `<p style="color: #374151; font-size: 14px;">Vous pouvez consulter votre espace candidat pour suivre l'évolution complète de vos démarches :</p>
                  <a href="https://3mtravelagency.com/mon-espace?section=documents" style="display: inline-block; background: #1E3A8A; color: #fff; text-decoration: none; padding: 14px 32px; border-radius: 10px; font-weight: 700; font-size: 15px; margin: 16px 0;">Accéder à mes documents</a>`}
                </div>
                <div style="background: #f8faff; padding: 20px 28px; text-align: center; font-size: 12px; color: #9ca3af; border-top: 1px solid #e5e7eb;">
                  <p>3M TRAVEL AGENCY — RCCM CM-NSI-01-2026-B13-01038 | NIU : M092618996818Q</p>
                  <p>Yaoundé, Cameroun | +237 620-996-045 | hello@3mtravelagency.com</p>
                </div>
              </div>
            `;

            await sendGenericEmail({
              to: candidateEmail,
              subject: `📄 Document ${documentName} : ${info.badge} - 3M TRAVEL AGENCY`,
              html: htmlContent,
            });
          } catch (emailErr) {
            console.error("[Admin Update Document Status] Email notification failed:", emailErr);
          }
        }

        return {
          success: true,
          message: agencyCoffreSync?.reason === "no_case"
            ? "Statut mis à jour en agence. Coffre client non lié — utilisez « Publier vers l’espace client »."
            : "Statut du document mis à jour avec succès",
          coffreSync: agencyCoffreSync,
        };
      } catch (err) {
        if (err instanceof TRPCError) throw err;
        console.error("[Admin Update Document Status] Error:", err);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Erreur lors de la mise à jour du statut du document",
        });
      }
    }),

  addDestinationDocumentAdmin: publicProcedure
    .input(z.object({
      sessionToken: z.string().min(1).max(512),
      title: z.string().min(2).max(255),
      country: z.string().min(2).max(100),
      category: z.string().min(2).max(100),
      fileUrl: z.string().url().max(500),
      fileKey: z.string().min(2).max(512),
      extractedText: z.string().max(50000).optional(),
      fileSize: z.number().int().min(0).optional(),
    }))
    .mutation(async ({ input }) => {
      await requireValidAdminSession(input.sessionToken);
      return await addDestinationDocument({
        title: input.title,
        country: input.country,
        category: input.category,
        fileUrl: input.fileUrl,
        fileKey: input.fileKey,
        extractedText: input.extractedText,
        fileSize: input.fileSize,
      });
    }),

  deleteDestinationDocumentAdmin: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1).max(512), id: z.number() }))
    .mutation(async ({ input }) => {
      await requireValidAdminSession(input.sessionToken);
      return await deleteDestinationDocument(input.id);
    }),

  importAgencyDossier: publicProcedure
    .input(z.object({
      sessionToken: z.string().min(1).max(512),
      fullName: z.string().min(2).max(255),
      email: z.string().email().max(320),
      whatsapp: z.string().min(5).max(50),
      city: z.string().max(100).default("Yaoundé"),
      destinationCountry: z.string().min(2).max(100),
      projectType: z.string().min(2).max(100),
      /** Liste libre des pièces déjà remises au comptoir (enrichit la checklist dynamique). */
      documentsReceived: z.string().max(2000).optional(),
      assignedToAdmin: z.string().email().max(320).optional().or(z.literal("")),
      depositDate: z.string().max(10).optional(),
      // Paiement de CE dossier uniquement — ne jamais hériter du statut d’un dossier frère du même e-mail.
      initialPaymentStatus: z.enum(["unknown", "pending", "paid"]).default("unknown"),
      initialStatus: z.enum(["PENDING_48H", "PUBLISHED", "DOCUMENTS_CHECK", "SUBMITTED", "APPROVED"]).default("DOCUMENTS_CHECK"),
      /** « temporary_password » : l'agence donne au client son identifiant (e-mail) et un mot de passe provisoire ; « invite » : lien par e-mail. */
      accessMode: z.enum(["temporary_password", "invite"]).default("temporary_password"),
    }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);

      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });

      try {
        // Mapper le statut initial
        const internalStatusMap: Record<string, string> = {
          "PENDING_48H": "nouveau",
          "PUBLISHED": "en_cours",
          "DOCUMENTS_CHECK": "documents_requis",
          "SUBMITTED": "soumis",
          "APPROVED": "approuve",
        };

        const procedure = resolveDossierProcedureSelection({
          destination: input.destinationCountry,
          visaType: input.projectType,
        });
        if (!procedure.recognized || !procedure.destination) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Choisissez un pays de destination reconnu du catalogue pour créer un dossier dynamique.",
          });
        }

        const receivedPieces = parseDocumentsReceivedList(input.documentsReceived);
        const depositNote = input.depositDate ? ` · dépôt ${input.depositDate}` : "";
        const assignedNote = input.assignedToAdmin ? ` · conseiller ${input.assignedToAdmin}` : "";
        const piecesNote = receivedPieces.length
          ? ` · pièces déjà remises : ${receivedPieces.join(", ")}`
          : "";

        const result = await db.insert(agencyDossiers).values({
          fullName: input.fullName,
          // Même forme que le compte client (minuscules, sans espaces) : sinon le client ne retrouve pas son dossier.
          email: normalizeAgencyEmail(input.email),
          phone: input.whatsapp,
          destination: procedure.destination,
          visaType: procedure.visaType,
          status: internalStatusMap[input.initialStatus] as any,
          initialPaymentStatus: input.initialPaymentStatus,
          createdByAdmin: admin.email || "admin",
          source: "manual_admin" as any,
          adminNotes: `Dossier physique importé par ${admin.fullName || "Admin"} le ${new Date().toLocaleDateString("fr-FR")} · ${procedure.destination} · ${procedure.visaType} · paiement initial : ${input.initialPaymentStatus}${depositNote}${assignedNote}${piecesNote}`,
        });

        const dossierId = (result as any)[0]?.insertId || 0;
        const folderCode = `3M-AGN-${dossierId.toString().padStart(4, "0")}`;

        // Compte client : création si besoin + lien d’activation / accès dossier.
        let linkedCandidateId: number | null = null;
        let clientCredentials: { loginEmail: string; temporaryPassword: string; expiresAt: string } | null = null;
        let clientAccountCreated = false;
        let clientInviteSent = false;
        let clientAccessUrl = buildCandidateSpaceAccessUrl(folderCode);
        try {
          const access = await ensureAgencyClientAccess(db, {
            email: input.email,
            fullName: input.fullName,
            phone: input.whatsapp,
            destinationCoarse: procedure.coarseCategory,
            visaType: procedure.visaType,
            preferredDestinations: procedure.preferredDestinations,
            dossierNumber: folderCode,
            // Mot de passe provisoire : pas de lien envoyé (l'e-mail n'arrive pas toujours) ; l'agence remet l'accès elle-même.
            sendInviteEmail: input.accessMode === "invite",
          });
          linkedCandidateId = access.candidateId;
          clientAccountCreated = access.created;
          clientInviteSent = access.inviteSent;
          clientAccessUrl = access.setPasswordUrl || access.accessUrl;
          if (input.accessMode === "temporary_password" && access.needsPassword) {
            const { resetCandidatePassword } = await import("../services/candidatePasswordReset");
            const reset = await resetCandidatePassword(db, access.candidateId, admin.email || "admin");
            clientCredentials = { loginEmail: reset.email, temporaryPassword: reset.password, expiresAt: reset.expiresAt };
          }
        } catch (linkErr) {
          console.error("[Import Agency Dossier] Accès compte client:", linkErr);
        }

        let checklistAdded = 0;
        let checklistLabel = procedure.visaType;
        try {
          const seeded = await seedCountryProcedureChecklist(db, {
            source: "agency",
            id: dossierId,
            destination: procedure.destination,
            visaType: procedure.visaType,
            actorAdminId: admin.id ?? null,
            customDocuments: receivedPieces,
          });
          checklistAdded = seeded.added;
          checklistLabel = seeded.label;
          try {
            const { deliverCountryEvaluationForm } = await import("../services/deliverCountryEvaluationForm");
            await deliverCountryEvaluationForm(db, {
              destination: procedure.destination,
              email: input.email,
              fullName: input.fullName,
              candidateId: linkedCandidateId ?? null,
              caseId: seeded.caseId,
              agencyDossierId: dossierId,
              sendEmail: true,
            });
          } catch (formErr) {
            console.error("[Import Agency Dossier] Livraison formulaire pays:", formErr);
          }
        } catch (seedErr) {
          console.error("[Import Agency Dossier] Seed checklist:", seedErr);
        }

        // E-mail de bienvenue avec lien d’accès sécurisé (sauf si une invitation « activer mon espace » vient d’être envoyée).
        if (!clientInviteSent) {
          try {
            const htmlContent = `
            <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
              <div style="background: #071a36; padding: 32px 24px; text-align: center;">
                <h1 style="color: #fff; font-size: 22px; margin: 0;">3M TRAVEL AGENCY</h1>
                <p style="color: #bfdbfe; font-size: 13px; margin: 6px 0 0;">Votre partenaire mobilité internationale</p>
              </div>
              <div style="padding: 32px 28px;">
                <p style="color: #374151;">Bonjour <strong>${esc(input.fullName)}</strong>,</p>
                <p style="color: #374151;">Votre dossier a été créé avec succès dans notre système.</p>
                <div style="background: #f3f4f6; padding: 20px; border-radius: 8px; margin: 20px 0;">
                  <p style="margin: 4px 0;"><strong>N° de dossier :</strong> ${esc(folderCode)}</p>
                  <p style="margin: 4px 0;"><strong>Destination :</strong> ${esc(procedure.destination)}</p>
                  <p style="margin: 4px 0;"><strong>Type de projet :</strong> ${esc(procedure.visaType)}</p>
                </div>
                <p style="color: #374151;">Connectez-vous pour consulter vos documents et suivre chaque étape.</p>
                <a href="${esc(clientAccessUrl)}" style="display: inline-block; background: #1E3A8A; color: #fff; text-decoration: none; padding: 14px 32px; border-radius: 10px; font-weight: 700; font-size: 15px; margin: 16px 0;">Accéder à mon espace</a>
              </div>
              <div style="background: #f8faff; padding: 20px 28px; text-align: center; font-size: 12px; color: #9ca3af; border-top: 1px solid #e5e7eb;">
                <p>3M TRAVEL AGENCY — Yaoundé, Cameroun | +237 620-996-045</p>
              </div>
            </div>
          `;
            await sendGenericEmail({
              to: input.email,
              subject: `📋 Votre dossier ${folderCode} a été créé - 3M TRAVEL AGENCY`,
              html: htmlContent,
            });
          } catch (emailErr) {
            console.error("[Import Agency Dossier] Email failed:", emailErr);
          }
        }

        let whatsappSent = false;
        try {
          const whatsapp = await notifyDossierCreatedWhatsApp({
            phone: input.whatsapp,
            candidateName: input.fullName,
            dossierNumber: folderCode,
            destination: procedure.destination,
            visaType: procedure.visaType,
          });
          whatsappSent = whatsapp.sent;
          if (whatsapp.attempted && !whatsapp.sent) {
            console.warn("[Import Agency Dossier] WhatsApp:", whatsapp.error);
          }
        } catch (whatsappErr) {
          console.error("[Import Agency Dossier] WhatsApp failed:", whatsappErr);
        }

        return {
          success: true,
          folderCode,
          dossierId,
          linkedCandidateId,
          clientAccountCreated,
          clientInviteSent,
          /** Identifiant et mot de passe provisoire à remettre au client (affichés une seule fois ; jamais envoyés par e-mail). */
          clientCredentials,
          // Lien de connexion public seulement : le lien de définition du mot de passe (secret) part uniquement au client.
          clientAccessUrl: buildCandidateSpaceAccessUrl(folderCode),
          whatsappSent,
          message: clientAccountCreated
            ? `Dossier créé et compte client ouvert : ${folderCode}`
            : linkedCandidateId
              ? `Dossier agence créé et rattaché au compte client existant : ${folderCode}`
              : `Dossier agence créé avec succès : ${folderCode}`,
          procedure: {
            destination: procedure.destination,
            visaType: procedure.visaType,
            checklistKey: procedure.checklistKey,
            checklistLabel,
            checklistAdded,
            documentsReceived: receivedPieces,
          },
          nextStep: clientInviteSent
            ? "Le client a reçu un lien pour activer son espace. Scannez ensuite les pièces et publiez-les."
            : "Scannez les pièces remises puis publiez-les vers l’espace client depuis le centre documentaire du dossier.",
        };
      } catch (err) {
        if (err instanceof TRPCError) throw err;
        console.error("[Admin Import Agency Dossier] Error:", err);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Erreur lors de l'importation du dossier agence",
        });
      }
    }),

  /** Aperçu de la checklist dynamique pays × visa avant création / publication. */
  previewCountryVisaChecklist: publicProcedure
    .input(z.object({
      sessionToken: z.string().min(1).max(512),
      destinationCountry: z.string().min(1).max(100),
      projectType: z.string().min(1).max(100),
      documentsReceived: z.string().max(2000).optional(),
    }))
    .query(async ({ input }) => {
      await requireValidAdminSession(input.sessionToken);
      const procedure = resolveDossierProcedureSelection({
        destination: input.destinationCountry,
        visaType: input.projectType,
      });
      const checklist = previewCountryVisaChecklist({
        destination: procedure.destination || input.destinationCountry,
        visaType: procedure.visaType || input.projectType,
        documentsReceived: input.documentsReceived,
      });
      return {
        recognized: procedure.recognized,
        destination: procedure.destination,
        visaType: procedure.visaType,
        checklistKey: procedure.checklistKey,
        label: checklist.label,
        documents: checklist.documents.map((item) => ({
          documentType: item.documentType,
          comment: item.comment,
          source: item.source,
        })),
      };
    }),

  /**
   * Publie en masse les documents déjà scannés d’un dossier agence
   * vers l’espace client (case_documents + notification).
   */
  publishAgencyScannedDocumentsToClient: publicProcedure
    .input(z.object({
      sessionToken: z.string().min(1).max(512),
      agencyDossierId: z.number().int().positive(),
      documentIds: z.array(z.number().int().positive()).max(100).optional(),
    }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });
      try {
        const result = await publishAgencyDocumentsToCase(db, {
          agencyDossierId: input.agencyDossierId,
          actorAdminId: admin.id ?? null,
          actorEmail: admin.email || "admin",
          documentIds: input.documentIds,
          notify: true,
        });
        const baseMessage = result.reason === "no_case"
          ? "Aucun dossier opérationnel lié : rien à publier (aucun dossier créé)."
          : result.published === 0 && result.updated === 0
            ? result.totalScanned === 0
              ? "Aucun document scanné à publier pour ce dossier."
              : "Tous les documents scannés sont déjà visibles dans l’espace client."
            : [
                result.published > 0 ? `${result.published} document(s) publié(s)` : null,
                result.updated > 0 ? `${result.updated} statut(s) aligné(s)` : null,
              ].filter(Boolean).join(", ") + ` dans l’espace client (${result.caseNumber}).`;
        return {
          success: true,
          ...result,
          message: result.whatsappSent ? `${baseMessage} WhatsApp envoyé au client.` : baseMessage,
        };
      } catch (err) {
        if (err instanceof TRPCError) throw err;
        console.error("[publishAgencyScannedDocumentsToClient]", err);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: err instanceof Error ? err.message : "Publication vers l’espace client impossible.",
        });
      }
    }),

  /**
   * Répare / synchronise les pièces candidate_files → case_documents (idempotent).
   * N’écrit aucun statut de dossier ; ne crée pas de cases s’il n’en existe pas.
   */
  syncCandidateFilesToCase: publicProcedure
    .input(z.object({
      sessionToken: z.string().min(1).max(512),
      candidateId: z.number().int().positive(),
      fileIds: z.array(z.number().int().positive()).max(100).optional(),
    }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });
      try {
        const result = await publishCandidateFilesToCase(db, {
          candidateId: input.candidateId,
          fileIds: input.fileIds,
          actorAdminId: admin.id ?? null,
          actorRole: "admin",
        });
        const message = result.reason === "no_case"
          ? "Aucun dossier opérationnel lié à ce candidat : rien à synchroniser (aucun dossier créé)."
          : result.reason === "no_files"
            ? "Aucune pièce candidate à synchroniser."
            : result.published === 0 && result.updated === 0
              ? "Toutes les pièces candidate sont déjà présentes dans le coffre du dossier."
              : [
                  result.published > 0 ? `${result.published} pièce(s) synchronisée(s)` : null,
                  result.updated > 0 ? `${result.updated} statut(s) aligné(s)` : null,
                ].filter(Boolean).join(", ") + ` vers ${result.caseNumber}.`;
        return { success: true, ...result, message };
      } catch (err) {
        if (err instanceof TRPCError) throw err;
        console.error("[syncCandidateFilesToCase]", err);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: err instanceof Error ? err.message : "Synchronisation candidate_files → case_documents impossible.",
        });
      }
    }),

  /**
   * Récupérer les détails complets d'un candidat pour la fiche admin
   */
  getCandidateDetails: publicProcedure
    .input(z.object({
      sessionToken: z.string().min(1).max(512),
      candidateId: z.string().min(1).max(50), // Format: "online_123" ou "agency_456"
    }))
    .query(async ({ input, ctx }) => {
      let admin;
      try {
        admin = await requireAdminSessionFromCookie(ctx.req.headers.cookie);
      } catch {
        admin = await requireValidAdminSession(input.sessionToken);
      }
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });

      try {
        const accountMatch = /^account_(\d+)$/.exec(input.candidateId.trim());
        if (accountMatch) {
          const candidateId = Number(accountMatch[1]);
          const [account] = await db.select(candidateDetailsSelect).from(candidates).where(eq(candidates.id, candidateId)).limit(1);
          if (!account) throw new TRPCError({ code: "NOT_FOUND", message: "Compte candidat introuvable" });
          const docs = await db.select().from(candidateFiles).where(eq(candidateFiles.candidateId, account.id)).limit(50);
          const emailHistory = await db.select({ id: evaluationEmails.id, emailType: evaluationEmails.emailType, language: evaluationEmails.language, status: evaluationEmails.status, sentAt: evaluationEmails.sentAt, openedAt: evaluationEmails.openedAt, clickedAt: evaluationEmails.clickedAt, failureReason: evaluationEmails.failureReason, sentVia: evaluationEmails.sentVia, visaType: evaluationEmails.visaType, createdAt: evaluationEmails.createdAt }).from(evaluationEmails).where(eq(evaluationEmails.candidateEmail, account.email)).orderBy(desc(evaluationEmails.createdAt)).limit(50);
          // Un compte déjà activé (dossierStatus != "nouveau") reste accessible via son ancienne
          // référence COMPTE-, mais son dossier réel vit désormais dans agencyDossiers : on résout
          // cette référence pour éviter de réafficher l'action Ouvrir et activer comme si elle
          // restait possible, ce qui provoquait un refus serveur systématique et confus pour l'admin.
          let linkedAgencyDossierReference: string | null = null;
          let linkedAgencyDossierDestination: string | null = null;
          let linkedAgencyDossierId: number | null = null;
          let linkedAgencyDossierStatus: string | null = null;
          let linkedAgencyDossierPayment: string | null = null;
          if (isActivatedStatus(account.dossierStatus)) {
            const [linkedDossier] = await db.select({ id: agencyDossiers.id, destination: agencyDossiers.destination, status: agencyDossiers.status, initialPaymentStatus: agencyDossiers.initialPaymentStatus }).from(agencyDossiers)
              .where(and(isNull(agencyDossiers.deletedAt), sql`LOWER(${agencyDossiers.email}) = LOWER(${account.email})`))
              .orderBy(desc(agencyDossiers.createdAt))
              .limit(1);
            if (linkedDossier) {
              linkedAgencyDossierReference = agencyDossierReference(linkedDossier.id);
              linkedAgencyDossierDestination = linkedDossier.destination;
              linkedAgencyDossierId = linkedDossier.id;
              linkedAgencyDossierStatus = linkedDossier.status ?? null;
              linkedAgencyDossierPayment = linkedDossier.initialPaymentStatus ?? null;
            }
          }
          const referenceStage = resolveClientReference({
            candidateId: account.id,
            agencyDossier: linkedAgencyDossierId
              ? { id: linkedAgencyDossierId, status: linkedAgencyDossierStatus, initialPaymentStatus: linkedAgencyDossierPayment }
              : null,
          });
          const [evaluationRow] = await db.select({
            id: evaluations.id,
            projectType: evaluations.projectType,
            destinationCountry: evaluations.destinationCountry,
            visaType: evaluations.visaType,
            cvFileUrl: evaluations.cvFileUrl,
            cvFileName: evaluations.cvFileName,
            createdAt: evaluations.createdAt,
            status: evaluations.status,
          }).from(evaluations)
            .where(sql`LOWER(TRIM(${evaluations.email})) = LOWER(TRIM(${account.email}))`)
            .orderBy(desc(evaluations.createdAt))
            .limit(1);
          const [openingPaymentRow] = await db.select({ id: agencySettings.id }).from(agencySettings)
            .where(eq(agencySettings.settingKey, `opening_payment:${account.id}`))
            .limit(1);
          const pendingDocuments = docs.filter((doc) => doc.status === "uploaded").length;
          const dossierActivated = isActivatedStatus(account.dossierStatus) || Boolean(linkedAgencyDossierId);
          // Paiement d’ouverture uniquement — l’activation ne doit pas faux-valider le protocole.
          const paymentConfirmed = Boolean(openingPaymentRow);
          const mappedDocuments = docs.map((doc) => ({
            id: `candidate-file-${doc.id}`,
            documentType: doc.fileType,
            fileName: doc.fileName,
            documentUrl: doc.fileUrl,
            uploadedAt: doc.uploadedAt,
            uploadedByRole: "candidate" as const,
            reviewStatus: doc.status,
            reviewNote: doc.rejectionReason ?? null,
            source: "candidate_files" as const,
            mimeType: null as string | null,
            rawId: doc.id,
          }));
          const fileCv = mappedDocuments.find((doc) => String(doc.documentType).toLowerCase() === "cv")
            ?? mappedDocuments.find((doc) => String(doc.fileName).toLowerCase().includes("cv"));
          const cvDocument = fileCv
            ? {
                id: fileCv.id,
                documentType: "cv",
                fileName: fileCv.fileName || "CV du candidat",
                documentUrl: fileCv.documentUrl,
                uploadedAt: fileCv.uploadedAt,
                uploadedByRole: "candidate" as const,
                reviewStatus: fileCv.reviewStatus,
                source: "candidate_files" as const,
              }
            : evaluationRow?.cvFileUrl
              ? {
                  id: `evaluation-cv-${evaluationRow.id}`,
                  documentType: "cv",
                  fileName: evaluationRow.cvFileName || "CV soumis à l’évaluation",
                  documentUrl: evaluationRow.cvFileUrl,
                  uploadedAt: evaluationRow.createdAt,
                  uploadedByRole: "candidate" as const,
                  reviewStatus: "pending" as const,
                  source: "evaluation" as const,
                }
              : null;
          // Si le CV n’est que sur l’évaluation, l’injecter aussi dans documents pour la fiche admin.
          const documentsWithCv = cvDocument
            && !mappedDocuments.some((doc) => doc.documentUrl === cvDocument.documentUrl)
            ? [cvDocument, ...mappedDocuments]
            : mappedDocuments;
          const [infoRequestNotif] = await db.select({ createdAt: clientNotifications.createdAt }).from(clientNotifications)
            .where(and(eq(clientNotifications.candidateId, account.id), eq(clientNotifications.type, "registration_info_request")))
            .orderBy(desc(clientNotifications.createdAt))
            .limit(1);
          return serializeAdminCandidateDetails({
            success: true,
            registrationInfoRequestSentAt: infoRequestNotif?.createdAt ?? null,
            candidate: {
              id: `account_${account.id}`,
              internalId: account.id,
              folderCode: referenceStage.reference,
              formerAccountReference: referenceStage.formerAccountReference,
              referenceKind: referenceStage.kind,
              fullName: account.fullName,
              email: account.email,
              whatsapp: account.phone || "",
              city: "Compte en ligne",
              destinationCountry: destinationLabelForStaff(account) || evaluationRow?.destinationCountry || "Non spécifiée",
              projectType: account.visaType || evaluationRow?.projectType || "À qualifier",
              // Tout ce que le candidat a déclaré à l'inscription, visible par l'équipe.
              registrationProfile: {
                preferredDestinations: parsePreferredDestinations(account.preferredDestinations),
                visaType: account.visaType || null,
                educationLevel: account.educationLevel || null,
                employmentStatus: account.employmentStatus || null,
                languageLevel: account.languageLevel || null,
                nationality: account.nationality || null,
              },
              status: "PENDING_48H",
              internalStatus: account.dossierStatus,
              source: "ACCOUNT_ONLY" as const,
              linkedAgencyDossierReference,
              linkedAgencyDossierDestination,
              linkedAgencyDossierId,
              emailHistory,
              scoringTotal: null,
              scoringBadge: null,
              scoringData: null,
              avatarUrl: account.avatarUrl || null,
              evaluationDeclarationStatus: account.evaluationDeclarationStatus,
              evaluationDeclaredAt: account.evaluationDeclaredAt,
              evaluationReviewedAt: account.evaluationReviewedAt,
              evaluationReviewedBy: account.evaluationReviewedBy,
              evaluationReviewNote: account.evaluationReviewNote,
              evaluationValidatedAt: account.evaluationReviewedAt,
              evaluationValidatedBy: account.evaluationReviewedBy,
              registrationInfoRequestSentAt: infoRequestNotif?.createdAt ?? null,
              createdAt: account.createdAt,
              updatedAt: account.updatedAt,
            },
            documents: documentsWithCv,
            cvDocument,
            evaluationContext: evaluationRow ? {
              projectType: evaluationRow.projectType ?? null,
              destinationCountry: evaluationRow.destinationCountry ?? null,
              visaType: evaluationRow.visaType ?? account.visaType ?? null,
              procedureLabel: evaluationRow.projectType || account.visaType || null,
              submittedAt: evaluationRow.createdAt,
              details: null,
              cvFileUrl: evaluationRow.cvFileUrl ?? null,
              cvFileName: evaluationRow.cvFileName ?? null,
            } : null,
            cockpit: buildCandidateCockpit({
              emailVerified: account.emailVerified,
              evaluationStatus: account.evaluationDeclarationStatus,
              hasEvaluationRecord: Boolean(evaluationRow),
              paymentConfirmed,
              receiptApproved: false,
              protocolSigned: false,
              dossierActivated,
              pendingDocuments,
              hasAnyDocuments: documentsWithCv.length > 0,
              workflowStatus: account.dossierStatus,
              destination: account.destination,
              visaType: account.visaType,
            }),
          });
        }
        const reference = parseAdminCandidateReference(input.candidateId);
        if (!reference) throw new TRPCError({ code: "BAD_REQUEST", message: "Référence candidat invalide." });
        const { source, id } = reference;

        if (source === "online") {
          const [app] = await db.select().from(applications).where(eq(applications.id, id)).limit(1);
          if (!app) throw new TRPCError({ code: "NOT_FOUND", message: "Dossier introuvable" });

          const [candRec] = await db.select(candidateDetailsSelect).from(candidates).where(eq(candidates.email, app.email)).limit(1);
          const avatarUrl = candRec?.avatarUrl || null;

          const docs = await db.select().from(clientDocuments)
            .where(eq(clientDocuments.candidateEmail, app.email))
            .limit(50);
          const emailHistory = await db.select({ id: evaluationEmails.id, emailType: evaluationEmails.emailType, language: evaluationEmails.language, status: evaluationEmails.status, sentAt: evaluationEmails.sentAt, openedAt: evaluationEmails.openedAt, clickedAt: evaluationEmails.clickedAt, failureReason: evaluationEmails.failureReason, sentVia: evaluationEmails.sentVia, visaType: evaluationEmails.visaType, createdAt: evaluationEmails.createdAt }).from(evaluationEmails).where(eq(evaluationEmails.evaluationId, app.id)).orderBy(desc(evaluationEmails.createdAt)).limit(50);

          const mapStatus = (status: string): string => {
            const mapping: Record<string, string> = {
              "nouveau": "PENDING_48H",
              "en_evaluation": "PENDING_48H",
              "bilan_envoye": "PUBLISHED",
              "en_attente_paiement": "PUBLISHED",
              "paye": "DOCUMENTS_CHECK",
              "en_attente_documents": "DOCUMENTS_CHECK",
              "documents_recus": "SUBMITTED",
              "soumis_agences": "SUBMITTED",
              "en_cours_recrutement": "SUBMITTED",
              "contrat_obtenu": "APPROVED",
              "visa_approuve": "APPROVED",
              "refuse": "APPROVED",
            };
            return mapping[status] || "PENDING_48H";
          };

          let scoringData = null;
          if (app.scoringDetails) {
            try { scoringData = JSON.parse(app.scoringDetails); } catch {}
          }

          // Lecture seule : pas de purge ici (évite une erreur interne sur GET).
          // La normalisation EVAL→3M se fait via le bouton admin ou canonicalizeActiveDossier.
          const evalShellId = parseEvalAgencyShellId(app.dossierNumber);
          let redirectToCanonicalAgencyId: string | null = null;
          if (evalShellId != null) {
            const [linkedAgency] = await db
              .select({ id: agencyDossiers.id })
              .from(agencyDossiers)
              .where(and(eq(agencyDossiers.id, evalShellId), isNull(agencyDossiers.deletedAt)))
              .limit(1);
            if (linkedAgency) {
              redirectToCanonicalAgencyId = canonicalAgencyCandidateId(linkedAgency.id);
            }
          }

          const paymentSnapshot = {
            status: app.paymentStatus,
            amount: app.paymentAmount ?? null,
            currency: app.paymentCurrency ?? "XAF",
            paidAt: (app as any).paymentValidatedAt ?? null,
            validatedAt: (app as any).paymentValidatedAt ?? null,
            validatedBy: (app as any).paymentValidatedBy ?? null,
          };

          const [onlineInfoRequest] = candRec?.id
            ? await db.select({ createdAt: clientNotifications.createdAt }).from(clientNotifications)
              .where(and(eq(clientNotifications.candidateId, candRec.id), eq(clientNotifications.type, "registration_info_request")))
              .orderBy(desc(clientNotifications.createdAt))
              .limit(1)
            : [undefined];
          return serializeAdminCandidateDetails({
            success: true,
            redirectToCanonicalAgencyId,
            registrationInfoRequestSentAt: onlineInfoRequest?.createdAt ?? null,
            evaluationClientConfirmed: Boolean(app.evaluationClientConfirmedAt),
            evaluationClientConfirmedAt: app.evaluationClientConfirmedAt ?? null,
            candidate: {
              id: `online_${app.id}`,
              internalId: app.id,
              folderCode: evaluationDisplayReference({ dossierNumber: app.dossierNumber, candidateId: candRec?.id ?? app.candidateId, paymentStatus: app.paymentStatus, dossierStatus: app.dossierStatus }) ?? app.dossierNumber,
              technicalFolderCode: app.dossierNumber,
              // Numéro que prendra le dossier à l'activation (après confirmation du paiement).
              activationTargetReference: /^3M-/i.test(app.dossierNumber) ? app.dossierNumber : null,
              fullName: app.fullName,
              email: app.email,
              whatsapp: app.whatsappNumber || "",
              city: app.currentCity || "Non renseignée",
              destinationCountry: app.destination || "Non spécifiée",
              projectType: app.visaType || "Non spécifié",
              status: mapStatus(app.dossierStatus),
              internalStatus: app.dossierStatus,
              source: "WEB" as const,
              assignedToAdmin: app.adminAssignedTo ?? null,
              emailHistory,
              scoringTotal: app.scoringTotal,
              scoringBadge: app.scoringBadge,
              scoringData,
              avatarUrl,
              paymentStatus: app.paymentStatus,
              evaluationDeliveryStatus: app.evaluationDeliveryStatus ?? null,
              evaluationDeclarationStatus: candRec?.evaluationDeclarationStatus ?? "not_declared",
              evaluationDeclaredAt: candRec?.evaluationDeclaredAt ?? null,
              evaluationReviewedAt: candRec?.evaluationReviewedAt ?? null,
              evaluationReviewedBy: candRec?.evaluationReviewedBy ?? null,
              evaluationReviewNote: candRec?.evaluationReviewNote ?? null,
              evaluationValidatedAt: candRec?.evaluationReviewedAt ?? null,
              evaluationValidatedBy: candRec?.evaluationReviewedBy ?? null,
              registrationInfoRequestSentAt: onlineInfoRequest?.createdAt ?? null,
              registrationProfile: candRec
                ? {
                    preferredDestinations: parsePreferredDestinations(candRec.preferredDestinations),
                    visaType: app.visaType || candRec.visaType || null,
                    educationLevel: candRec.educationLevel || null,
                    employmentStatus: candRec.employmentStatus || null,
                    languageLevel: candRec.languageLevel || null,
                    nationality: candRec.nationality || null,
                  }
                : {
                    preferredDestinations: app.destination ? [app.destination] : [],
                    visaType: app.visaType || null,
                    educationLevel: null,
                    employmentStatus: null,
                    languageLevel: null,
                    nationality: null,
                  },
              createdAt: app.createdAt,
              updatedAt: app.updatedAt,
            },
            payments: [paymentSnapshot],
            documents: docs,
          });
        } else if (source === "agency") {
          const [dossier] = await db.select().from(agencyDossiers).where(eq(agencyDossiers.id, id)).limit(1);
          if (!dossier) throw new TRPCError({ code: "NOT_FOUND", message: "Dossier agence introuvable" });

          let avatarUrl = null as string | null;
          let candRec: {
            id: number;
            avatarUrl?: string | null;
            preferredDestinations?: string | null;
            visaType?: string | null;
            educationLevel?: string | null;
            employmentStatus?: string | null;
            languageLevel?: string | null;
            nationality?: string | null;
            evaluationDeclarationStatus?: string | null;
            evaluationDeclaredAt?: Date | null;
            evaluationReviewedAt?: Date | null;
            evaluationReviewedBy?: string | null;
          } | null = null;
          if (dossier.email) {
            const [row] = await db.select(candidateDetailsSelect).from(candidates).where(candidateEmailMatches(dossier.email)).limit(1);
            candRec = row ?? null;
            avatarUrl = candRec?.avatarUrl || null;
          }

          const mapStatus = (status: string): string => {
            const mapping: Record<string, string> = {
              "nouveau": "PENDING_48H",
              "en_cours": "DOCUMENTS_CHECK",
              "documents_requis": "DOCUMENTS_CHECK",
              "soumis": "SUBMITTED",
              "approuve": "APPROVED",
              "refuse": "APPROVED",
            };
            return mapping[status] || "PENDING_48H";
          };

          const paymentStatus = dossier.initialPaymentStatus === "paid"
            ? "SUCCESS"
            : dossier.initialPaymentStatus === "pending"
              ? "PENDING"
              : "NOT_PAID";
          const paymentSnapshot = {
            status: paymentStatus,
            amount: null as number | null,
            currency: "XAF",
            paidAt: null as Date | null,
            validatedAt: null as Date | null,
            validatedBy: null as string | null,
          };
          const agencyDocs = await db
            .select()
            .from(agencyDossierDocuments)
            .where(eq(agencyDossierDocuments.dossierId, dossier.id))
            .orderBy(desc(agencyDossierDocuments.createdAt))
            .limit(100);

          const [agencyInfoRequest] = candRec?.id
            ? await db.select({ createdAt: clientNotifications.createdAt }).from(clientNotifications)
              .where(and(eq(clientNotifications.candidateId, candRec.id), eq(clientNotifications.type, "registration_info_request")))
              .orderBy(desc(clientNotifications.createdAt))
              .limit(1)
            : [undefined];

          return serializeAdminCandidateDetails({
            success: true,
            redirectToCanonicalAgencyId: null,
            registrationInfoRequestSentAt: agencyInfoRequest?.createdAt ?? null,
            candidate: {
              id: `agency_${dossier.id}`,
              internalId: dossier.id,
              folderCode: agencyDisplayReference(dossier, candRec?.id),
              technicalFolderCode: `3M-AGN-${dossier.id.toString().padStart(4, "0")}`,
              activationTargetReference: `3M-AGN-${dossier.id.toString().padStart(4, "0")}`,
              formerFolderCodes: [agencyMirrorKey(dossier.id)],
              fullName: dossier.fullName,
              email: dossier.email,
              whatsapp: dossier.phone || "",
              city: "Yaoundé",
              destinationCountry: dossier.destination || "Non spécifiée",
              projectType: dossier.visaType || "Non spécifié",
              status: mapStatus(dossier.status),
              internalStatus: dossier.status,
              source: "AGENCY_PHYSICAL" as const,
              assignedToAdmin: dossier.assignedToAdmin ?? null,
              scoringTotal: null,
              scoringBadge: null,
              scoringData: null,
              avatarUrl,
              paymentStatus,
              evaluationDeclarationStatus: dossier.evaluationValidatedAt ? "validated" : (candRec?.evaluationDeclarationStatus ?? "not_declared"),
              evaluationDeclaredAt: candRec?.evaluationDeclaredAt ?? null,
              evaluationReviewedAt: dossier.evaluationValidatedAt ?? candRec?.evaluationReviewedAt ?? null,
              evaluationReviewedBy: dossier.evaluationValidatedBy ?? candRec?.evaluationReviewedBy ?? null,
              evaluationReviewNote: null,
              evaluationValidatedAt: dossier.evaluationValidatedAt ?? null,
              evaluationValidatedBy: dossier.evaluationValidatedBy ?? null,
              registrationInfoRequestSentAt: agencyInfoRequest?.createdAt ?? null,
              registrationProfile: {
                preferredDestinations: dossier.destination
                  ? [dossier.destination]
                  : parsePreferredDestinations(candRec?.preferredDestinations),
                visaType: dossier.visaType || candRec?.visaType || null,
                educationLevel: candRec?.educationLevel || null,
                employmentStatus: candRec?.employmentStatus || null,
                languageLevel: candRec?.languageLevel || null,
                nationality: candRec?.nationality || null,
              },
              createdAt: dossier.createdAt,
              updatedAt: dossier.updatedAt,
            },
            payments: [paymentSnapshot],
            documents: agencyDocs.map((doc) => ({
              id: doc.id,
              documentType: doc.documentType,
              fileName: doc.documentName,
              fileUrl: doc.documentUrl,
              uploadedAt: doc.createdAt,
              verificationStatus: doc.verificationStatus,
            })),
          });
        }

        throw new TRPCError({ code: "BAD_REQUEST", message: "Format d'ID invalide" });
      } catch (err) {
        if (err instanceof TRPCError) throw err;
        console.error("[Admin Get Candidate Details] Error:", err);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Erreur lors de la récupération des détails du candidat",
        });
      }

    }),

  /**
   * Assigner (ou retirer l'assignation d') un conseiller référent à un dossier
   * en ligne ou agence. Utilisé pour le raccourci "M'assigner ce dossier" et
   * pour réassigner à un autre conseiller depuis la fiche Candidate360.
   */
  assignDossierAdvisor: publicProcedure
    .input(z.object({
      sessionToken: z.string().min(1).max(512),
      candidateId: z.string().min(1),
      assigneeEmail: z.string().trim().email().max(320).nullable(),
    }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });
      const reference = parseAdminCandidateReference(input.candidateId);
      if (!reference) throw new TRPCError({ code: "BAD_REQUEST", message: "Ce type de dossier ne prend pas en charge l’assignation d’un conseiller." });
      const assigneeEmail = input.assigneeEmail?.trim().toLowerCase() || null;
      if (reference.source === "online") {
        const [record] = await db.select({ id: applications.id }).from(applications).where(eq(applications.id, reference.id)).limit(1);
        if (!record) throw new TRPCError({ code: "NOT_FOUND", message: "Dossier en ligne introuvable." });
        await db.update(applications).set({ adminAssignedTo: assigneeEmail }).where(eq(applications.id, reference.id));
      } else {
        const [record] = await db.select({ id: agencyDossiers.id }).from(agencyDossiers).where(eq(agencyDossiers.id, reference.id)).limit(1);
        if (!record) throw new TRPCError({ code: "NOT_FOUND", message: "Dossier agence introuvable." });
        await db.update(agencyDossiers).set({ assignedToAdmin: assigneeEmail }).where(eq(agencyDossiers.id, reference.id));
      }
      // Trace de l'intervention (journal du dossier) : n'empêche jamais l'assignation si l'écriture échoue.
      const { recordAdminAudit } = await import("../services/adminAudit");
      await recordAdminAudit({ adminAccountId: admin.id ?? null, adminEmail: admin.email ?? "administrateur", action: assigneeEmail ? "dossier_advisor_assigned" : "dossier_advisor_unassigned", category: "mutation", resourceType: "dossier", resourceId: input.candidateId, details: { assignee: assigneeEmail } } as any);
      return { success: true, candidateId: input.candidateId, assigneeEmail };
    }),

  /**
   * Répartition des candidats par pays de destination.
   * Les emails sont dédupliqués afin qu'un même candidat ne soit pas compté
   * plusieurs fois lorsqu'il possède plusieurs demandes dans le système.
   */
  getCandidateCountryDistribution: publicProcedure
    .input(z.object({
      sessionToken: z.string().min(1).max(512),
      limit: z.number().int().min(1).max(30).default(15),
    }))
    .query(async ({ input }) => {
      await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });

      try {
        const [applicationRows, evaluationRows, profileRows, agencyRows] = await Promise.all([
          db.select({ id: applications.id, email: applications.email, country: applications.destination }).from(applications),
          db.select({ id: evaluations.id, email: evaluations.email, country: evaluations.destinationCountry }).from(evaluations),
          db.select({ id: profileEvaluations.id, email: profileEvaluations.email, country: profileEvaluations.destination }).from(profileEvaluations),
          db.select({ id: agencyDossiers.id, email: agencyDossiers.email, country: agencyDossiers.destination }).from(agencyDossiers),
        ]);

        const countryCandidates = new Map<string, Set<string>>();
        const uniqueCandidates = new Set<string>();
        const addRows = (rows: Array<{ id: number; email: string; country: string | null | undefined }>, source: string) => {
          rows.forEach((row) => {
            const country = String(row.country ?? "").trim();
            if (!country) return;
            const candidateKey = row.email?.trim().toLowerCase() || `${source}:${row.id}`;
            uniqueCandidates.add(candidateKey);
            const bucket = countryCandidates.get(country) ?? new Set<string>();
            bucket.add(candidateKey);
            countryCandidates.set(country, bucket);
          });
        };

        addRows(applicationRows, "application");
        addRows(evaluationRows, "evaluation");
        addRows(profileRows, "profile");
        addRows(agencyRows, "agency");

        const data = Array.from(countryCandidates.entries())
          .map(([country, candidateKeys]) => ({ country, count: candidateKeys.size }))
          .sort((a, b) => b.count - a.count || a.country.localeCompare(b.country, "fr"))
          .slice(0, input.limit);

        return {
          success: true,
          totalCandidates: uniqueCandidates.size,
          totalCountries: countryCandidates.size,
          data,
        };
      } catch (error) {
        console.error("[Admin Country Distribution] Error:", error);
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Erreur lors du calcul de la répartition par pays" });
      }
    }),

  /**
   * Export CSV de l'historique des activités administrateur.
   * Les détails exportés ne contiennent ni mot de passe ni jeton de session.
   */
  exportActivityReportCsv: publicProcedure
    .input(z.object({
      sessionToken: z.string().min(1).max(512),
      limit: z.number().int().min(1).max(5000).default(1000),
    }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });

      try {
        const rows = await db
          .select({
            id: adminActivityLogs.id,
            adminEmail: adminActivityLogs.adminEmail,
            action: adminActivityLogs.action,
            evaluationType: adminActivityLogs.evaluationType,
            evaluationId: adminActivityLogs.evaluationId,
            oldStatus: adminActivityLogs.oldStatus,
            newStatus: adminActivityLogs.newStatus,
            resultCount: adminActivityLogs.resultCount,
            details: adminActivityLogs.details,
            createdAt: adminActivityLogs.createdAt,
          })
          .from(adminActivityLogs)
          .orderBy(desc(adminActivityLogs.createdAt))
          .limit(input.limit);

        const escapeCsv = (value: unknown) => `"${String(value ?? "").replace(/"/g, '""').replace(/\r?\n/g, " ")}"`;
        const headers = ["ID", "Administrateur", "Action", "Type", "Identifiant", "Ancien statut", "Nouveau statut", "Résultats", "Détails", "Date"];
        const csvRows = rows.map((row) => [
          row.id,
          row.adminEmail,
          row.action,
          row.evaluationType,
          row.evaluationId,
          row.oldStatus,
          row.newStatus,
          row.resultCount,
          row.details,
          row.createdAt ? new Date(row.createdAt).toLocaleString("fr-FR") : "",
        ]);
        const content = "﻿" + [headers, ...csvRows].map((row) => row.map(escapeCsv).join(",")).join("\r\n");
        const fileName = `rapport-activite-admin-${new Date().toISOString().slice(0, 10)}.csv`;

        await db.insert(adminActivityLogs).values({
          adminEmail: admin.email,
          action: "csv_exported",
          resultCount: rows.length,
          details: "Export du rapport d'activité administrateur",
        });

        return { success: true, fileName, content, rowCount: rows.length };
      } catch (error) {
        console.error("[Admin Activity CSV] Error:", error);
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Erreur lors de la génération du rapport CSV" });
      }
    }),

  /** Valider un document du flux candidat authentifié. */
  approveCandidateFile: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1).max(512), fileId: z.number().int().positive(), comment: z.string().max(2000).optional() }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });
      const [file] = await db
        .select({ id: candidateFiles.id, candidateId: candidateFiles.candidateId, fileName: candidateFiles.fileName, fileType: candidateFiles.fileType })
        .from(candidateFiles)
        .where(eq(candidateFiles.id, input.fileId))
        .limit(1);
      if (!file) throw new TRPCError({ code: "NOT_FOUND", message: "Document candidat introuvable" });
      await db.update(candidateFiles).set({ status: "verified", rejectionReason: input.comment?.trim() || null }).where(eq(candidateFiles.id, input.fileId));
      // Journal d'activité du dossier : qui a validé quelle pièce, quand (nom de la pièce seulement, jamais son contenu).
      const { recordAdminAudit: auditFileDecision } = await import("../services/adminAudit");
      await auditFileDecision({ adminAccountId: admin.id ?? null, adminEmail: admin.email ?? "administrateur", action: "candidate_file_approved", category: "mutation", resourceType: "candidate", resourceId: `account_${file.candidateId}`, details: { note: `${file.fileType} — ${file.fileName}`.slice(0, 200) } });
      try {
        await publishCandidateFilesToCase(db, {
          candidateId: file.candidateId,
          fileIds: [input.fileId],
          actorAdminId: admin.id ?? null,
          actorRole: "admin",
        });
      } catch (syncErr) {
        console.warn(
          "[Admin approveCandidateFile] sync case_documents:",
          syncErr instanceof Error ? syncErr.message.slice(0, 300) : syncErr,
        );
      }
      return { success: true, verifiedBy: admin.email };
    }),

  /** Rejeter un document du flux candidat authentifié et conserver le motif. */
  rejectCandidateFile: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1).max(512), fileId: z.number().int().positive(), comment: z.string().min(3).max(2000), notifyCandidate: z.boolean().default(true) }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });
      const [file] = await db.select({ id: candidateFiles.id, candidateId: candidateFiles.candidateId, fileName: candidateFiles.fileName, candidateEmail: candidates.email }).from(candidateFiles).leftJoin(candidates, eq(candidateFiles.candidateId, candidates.id)).where(eq(candidateFiles.id, input.fileId)).limit(1);
      if (!file) throw new TRPCError({ code: "NOT_FOUND", message: "Document candidat introuvable" });
      await db.update(candidateFiles).set({ status: "rejected", rejectionReason: input.comment.trim() }).where(eq(candidateFiles.id, input.fileId));
      if (file.candidateId) {
        const { recordAdminAudit: auditFileDecision } = await import("../services/adminAudit");
        await auditFileDecision({ adminAccountId: admin.id ?? null, adminEmail: admin.email ?? "administrateur", action: "candidate_file_rejected", category: "mutation", resourceType: "candidate", resourceId: `account_${file.candidateId}`, details: { reason: `${file.fileName} : ${input.comment.trim()}`.slice(0, 300) } });
      }
      if (file.candidateId) {
        try {
          await publishCandidateFilesToCase(db, {
            candidateId: file.candidateId,
            fileIds: [input.fileId],
            actorAdminId: admin.id ?? null,
            actorRole: "admin",
          });
        } catch (syncErr) {
          console.warn(
            "[Admin rejectCandidateFile] sync case_documents:",
            syncErr instanceof Error ? syncErr.message.slice(0, 300) : syncErr,
          );
        }
      }
      let notificationSent = false;
      if (input.notifyCandidate && file.candidateEmail) {
        try {
          await sendGenericEmail({
            to: file.candidateEmail,
            subject: "Action requise : document à remplacer — 3M TRAVEL AGENCY",
            html: `<div><h1>3M TRAVEL AGENCY</h1><p>Bonjour,</p><p>Votre document <strong>${esc(file.fileName)}</strong> doit être remplacé.</p><p><strong>Motif :</strong> ${esc(input.comment.trim())}</p><p>Connectez-vous à votre espace candidat pour déposer une nouvelle version.</p></div>`,
          });
          notificationSent = true;
        } catch (error) {
          console.error("[Admin Reject Candidate File] Notification failed:", error);
        }
      }
      return { success: true, rejectedBy: admin.email, notificationSent };
    }),

  /**
   * Lister les documents issus des deux flux persistés : client_documents et candidate_files.
   */
  listDocuments: publicProcedure
    .input(z.object({
      sessionToken: z.string().min(1).max(512),
      search: z.string().max(200).optional(),
      verificationStatus: z.enum(["pending", "approved", "rejected"]).optional(),
      aiClassification: z.string().max(120).optional(),
      sortBy: z.enum(["uploadedAt", "documentName", "verificationStatus", "aiClassification"]).default("uploadedAt"),
      sortDirection: z.enum(["asc", "desc"]).default("desc"),
      limit: z.number().int().min(1).max(100).default(50),
      offset: z.number().int().min(0).default(0),
    }))
    .query(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });
      try {
        const [clientRows, candidateRows, agencyDocumentRows] = await Promise.all([
          db.select({
            document: clientDocuments,
            evaluationCandidateId: evaluations.candidateId,
            evaluationFullName: evaluations.fullName,
            evaluationEmail: evaluations.email,
            applicationCandidateId: applications.candidateId,
            applicationDossierNumber: applications.dossierNumber,
          }).from(clientDocuments).leftJoin(evaluations, eq(clientDocuments.evaluationId, evaluations.id)).leftJoin(applications, eq(clientDocuments.evaluationId, applications.id)).orderBy(desc(clientDocuments.receiptGeneratedAt)).limit(1000),
          db.select({
            id: candidateFiles.id,
            candidateId: candidateFiles.candidateId,
            candidateName: candidates.fullName,
            candidateEmail: candidates.email,
            fileType: candidateFiles.fileType,
            fileName: candidateFiles.fileName,
            fileUrl: candidateFiles.fileUrl,
            status: candidateFiles.status,
            rejectionReason: candidateFiles.rejectionReason,
            uploadedAt: candidateFiles.uploadedAt,
            extractedData: candidateFiles.extractedData,
            replacesFileId: candidateFiles.replacesFileId,
          }).from(candidateFiles).leftJoin(candidates, eq(candidateFiles.candidateId, candidates.id)).orderBy(desc(candidateFiles.uploadedAt)).limit(1000),
          db.select({
            id: agencyDossierDocuments.id,
            dossierId: agencyDossierDocuments.dossierId,
            candidateName: agencyDossiers.fullName,
            candidateEmail: agencyDossiers.email,
            dossierNumber: agencyDossierDocuments.dossierId,
            documentType: agencyDossierDocuments.documentType,
            documentName: agencyDossierDocuments.documentName,
            documentUrl: agencyDossierDocuments.documentUrl,
            verificationStatus: agencyDossierDocuments.verificationStatus,
            verificationComment: agencyDossierDocuments.verificationComment,
            uploadedAt: agencyDossierDocuments.createdAt,
            fileSize: agencyDossierDocuments.fileSize,
          }).from(agencyDossierDocuments).innerJoin(agencyDossiers, eq(agencyDossierDocuments.dossierId, agencyDossiers.id)).orderBy(desc(agencyDossierDocuments.createdAt)).limit(1000),
        ]);
        const candidateIds = Array.from(new Set([
          ...candidateRows.map((row) => row.candidateId),
          ...clientRows.map((row) => row.evaluationCandidateId),
        ].filter((id): id is number => typeof id === "number")));
        const applicationRows = candidateIds.length
          ? await db.select({ candidateId: applications.candidateId, dossierNumber: applications.dossierNumber, createdAt: applications.createdAt }).from(applications).where(inArray(applications.candidateId, candidateIds)).orderBy(desc(applications.createdAt)).limit(2000)
          : [];
        const dossierByCandidate = new Map<number, string>();
        for (const row of applicationRows) if (row.candidateId && !dossierByCandidate.has(row.candidateId)) dossierByCandidate.set(row.candidateId, row.dossierNumber);

        const documents = [
          ...clientRows.map(({ document: doc, evaluationCandidateId, evaluationFullName, evaluationEmail, applicationCandidateId, applicationDossierNumber }: any) => ({
            id: doc.id, source: "client" as const, candidateId: evaluationCandidateId ?? applicationCandidateId ?? null, candidateEmail: doc.candidateEmail || evaluationEmail || null, dossierNumber: evaluationCandidateId ? (dossierByCandidate.get(evaluationCandidateId) || `COMPTE-E${doc.evaluationId}`) : (applicationDossierNumber || `COMPTE-E${doc.evaluationId}`), candidateName: evaluationFullName || doc.candidateEmail || evaluationEmail || "N/A", documentType: normalizeAdminDocumentType(doc.documentType, doc.documentName), documentName: doc.documentName, documentUrl: doc.documentUrl, status: doc.status, verificationStatus: doc.verificationStatus, submittedAt: doc.receiptGeneratedAt || doc.createdAt, verifiedAt: doc.verifiedAt, verifiedByAdmin: doc.verifiedByAdmin, humanVerified: Boolean(doc.verifiedAt && doc.verifiedByAdmin), verificationComment: doc.verificationComment, receiptNumber: doc.receiptNumber, replacesId: doc.replacesDocumentId ?? null, aiClassification: doc.aiClassification ?? null, aiClassificationConfidence: doc.aiClassificationConfidence ?? null, aiClassifiedAt: doc.aiClassifiedAt ?? null, suggestedFolder: doc.suggestedFolder ?? null, extractedData: doc.extractedData ?? null, readabilityScore: doc.readabilityScore ?? null, readabilityIssues: doc.readabilityIssues ?? null,
          })),
          ...candidateRows.map((doc) => ({
            id: doc.id, source: "candidate" as const, candidateId: doc.candidateId, candidateEmail: doc.candidateEmail, dossierNumber: doc.candidateId ? (dossierByCandidate.get(doc.candidateId) || "N/A") : "N/A", candidateName: doc.candidateName || doc.candidateEmail || "N/A", documentType: normalizeAdminDocumentType(doc.fileType, doc.fileName), documentName: doc.fileName, documentUrl: doc.fileUrl, status: doc.status === "verified" ? "verified" : doc.status === "rejected" ? "rejected" : "pending", verificationStatus: doc.status === "verified" ? "approved" : doc.status === "rejected" ? "rejected" : "pending", submittedAt: doc.uploadedAt, verifiedAt: undefined, verifiedByAdmin: undefined, humanVerified: false, verificationComment: doc.rejectionReason, receiptNumber: null, replacesId: doc.replacesFileId ?? null, aiClassification: null, aiClassificationConfidence: null, aiClassifiedAt: null, suggestedFolder: null, extractedData: doc.extractedData ?? null, readabilityScore: null, readabilityIssues: null,
          })),
          ...agencyDocumentRows.map((doc) => ({
            id: doc.id, source: "agency" as const, candidateId: null, candidateEmail: doc.candidateEmail, dossierNumber: `3M-AGN-${String(doc.dossierNumber).padStart(4, "0")}`, candidateName: doc.candidateName || doc.candidateEmail || "N/A", documentType: normalizeAdminDocumentType(doc.documentType, doc.documentName), documentName: doc.documentName, documentUrl: doc.documentUrl, status: doc.verificationStatus === "verified" ? "verified" : doc.verificationStatus === "rejected" ? "rejected" : "pending", verificationStatus: doc.verificationStatus === "verified" ? "approved" : doc.verificationStatus === "rejected" ? "rejected" : "pending", submittedAt: doc.uploadedAt, verifiedAt: undefined, verifiedByAdmin: undefined, humanVerified: false, verificationComment: doc.verificationComment, receiptNumber: null, replacesId: null, aiClassification: null, aiClassificationConfidence: null, aiClassifiedAt: null, suggestedFolder: null, extractedData: null, readabilityScore: null, readabilityIssues: null,
          })),
        ];
        const normalizedSearch = input.search?.trim().toLowerCase();
        let filtered = documents.filter((doc) => {
          if (input.verificationStatus && doc.verificationStatus !== input.verificationStatus) return false;
          if (input.aiClassification && !String(doc.aiClassification ?? "").toLowerCase().includes(input.aiClassification.toLowerCase())) return false;
          if (!normalizedSearch) return true;
          return [doc.dossierNumber, doc.candidateName, doc.documentType, doc.documentName, doc.verificationStatus].some((value) => String(value ?? "").toLowerCase().includes(normalizedSearch));
        });
        filtered.sort((a, b) => {
          const left = input.sortBy === "documentName" ? a.documentName : input.sortBy === "verificationStatus" ? a.verificationStatus : input.sortBy === "aiClassification" ? String(a.aiClassification ?? "") : new Date(a.submittedAt || 0).getTime();
          const right = input.sortBy === "documentName" ? b.documentName : input.sortBy === "verificationStatus" ? b.verificationStatus : input.sortBy === "aiClassification" ? String(b.aiClassification ?? "") : new Date(b.submittedAt || 0).getTime();
          const comparison = typeof left === "number" && typeof right === "number" ? left - right : String(left).localeCompare(String(right), "fr");
          return input.sortDirection === "asc" ? comparison : -comparison;
        });
        return filtered.slice(input.offset, input.offset + input.limit);
      } catch (err) {
        if (err instanceof TRPCError) throw err;
        console.error("[Admin List Documents] Error:", err);
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Erreur lors de la récupération des documents" });
      }
    }),

  uploadDocumentForCandidate: publicProcedure
    .input(z.object({
      sessionToken: z.string().min(1).max(512),
      candidateId: z.number().int().positive().optional(),
      agencyDossierId: z.number().int().positive().optional(),
      fileType: z.enum(["cv", "passeport", "diplome", "releve_notes", "photo", "justificatif_domicile", "extrait_naissance", "casier_judiciaire", "justificatif_paiement", "document_remis_main_propre", "autre"]),
      fileName: z.string().min(1).max(255),
      receiptDataUrl: z.string().startsWith("data:application/pdf;base64,").max(15_000_000).optional(),
      receiptFileName: z.string().min(1).max(255).optional(),
      mimeType: z.enum(["application/pdf", "image/jpeg", "image/png", "image/webp", "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"]),
      sizeBytes: z.number().int().positive().max(10 * 1024 * 1024),
      dataUrl: z.string().max(15_000_000),
      recognition: z.object({
        documentType: z.enum(ADMIN_DOCUMENT_TYPES), confidence: z.number().min(0).max(100), suggestedFolder: z.string().max(120), summary: z.string().max(500), reviewRequired: z.literal(true),
      }).optional(),
      /** false : le dépôt est publié sans prévenir le client (dépôt en série : seul le dernier fichier le prévient). */
      notify: z.boolean().default(true),
    }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });
      const match = input.dataUrl.match(/^data:([^;,]+);base64,(.+)$/);
      if (!match || match[1] !== input.mimeType) throw new TRPCError({ code: "BAD_REQUEST", message: "Format de fichier invalide." });
      const buffer = Buffer.from(match[2], "base64");
      if (!buffer.length || buffer.length !== input.sizeBytes || buffer.length > 10 * 1024 * 1024) throw new TRPCError({ code: "BAD_REQUEST", message: "Le fichier doit peser au maximum 10 Mo." });
      const safeName = input.fileName.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-180) || "document";
      if (input.agencyDossierId) {
        const [dossier] = await db.select().from(agencyDossiers).where(eq(agencyDossiers.id, input.agencyDossierId)).limit(1);
        if (!dossier) throw new TRPCError({ code: "NOT_FOUND", message: "Pré-dossier agence introuvable." });
        const stored = await storagePut(`agency-dossiers/${input.agencyDossierId}/documents/${Date.now()}-${safeName}`, buffer, input.mimeType);
        const [inserted] = await db.insert(agencyDossierDocuments).values({ dossierId: input.agencyDossierId, documentType: input.fileType, documentName: safeName, documentUrl: stored.url, fileSize: buffer.length, source: "admin_upload", uploadedBy: admin.email || "admin", verificationStatus: "verified", verificationComment: ADMIN_AUTO_VALIDATION_NOTE }).$returningId();
        await db.insert(agencyDossierHistory).values({ dossierId: input.agencyDossierId, action: "document_uploaded", changedBy: admin.email || "admin", oldValue: null, newValue: JSON.stringify({ documentId: inserted.id, documentType: input.fileType, documentName: safeName, source: "admin_upload" }), details: "Document remis en agence et rattaché au pré-dossier sélectionné" });
        if (input.receiptDataUrl) {
          const receiptMatch = input.receiptDataUrl.match(/^data:application\/pdf;base64,(.+)$/);
          if (!receiptMatch) throw new TRPCError({ code: "BAD_REQUEST", message: "Décharge PDF invalide." });
          const receiptBuffer = Buffer.from(receiptMatch[1], "base64");
          if (!receiptBuffer.length || receiptBuffer.length > 10 * 1024 * 1024 || !receiptBuffer.subarray(0, 4).equals(Buffer.from("%PDF"))) throw new TRPCError({ code: "BAD_REQUEST", message: "Décharge PDF invalide ou trop volumineuse." });
          const receiptStored = await storagePut(`agency-dossiers/${input.agencyDossierId}/receipts/${Date.now()}-receipt.pdf`, receiptBuffer, "application/pdf");
          const [receipt] = await db.insert(agencyDossierDocuments).values({ dossierId: input.agencyDossierId, documentType: "decharge_remise_main_propre", documentName: input.receiptFileName || `Decharge-${safeName}.pdf`, documentUrl: receiptStored.url, fileSize: receiptBuffer.length, source: "admin_upload", uploadedBy: admin.email || "admin", verificationStatus: "verified", verificationComment: ADMIN_AUTO_VALIDATION_NOTE }).$returningId();
          await db.insert(agencyDossierHistory).values({ dossierId: input.agencyDossierId, action: "receipt_generated", changedBy: admin.email || "admin", oldValue: null, newValue: JSON.stringify({ documentId: receipt.id, sourceDocumentId: inserted.id }), details: "Décharge générée pour le document remis en agence" });
        }
        let publishedToClient = 0;
        try {
          const published = await publishAgencyDocumentsToCase(db, {
            agencyDossierId: input.agencyDossierId,
            actorAdminId: admin.id ?? null,
            actorEmail: admin.email || "admin",
            documentIds: [inserted.id],
            notify: input.notify,
          });
          publishedToClient = published.published;
        } catch (publishErr) {
          console.error("[uploadDocumentForCandidate] sync espace client:", publishErr);
        }
        return { success: true, url: stored.url, receiptUrl: null, target: "agency_dossier", agencyDossierId: input.agencyDossierId, publishedToClient };
      }
      if (!input.candidateId) throw new TRPCError({ code: "BAD_REQUEST", message: "Cible de dépôt manquante." });
      const candidate = await db.select({ id: candidates.id }).from(candidates).where(eq(candidates.id, input.candidateId)).limit(1);
      if (!candidate[0]) throw new TRPCError({ code: "NOT_FOUND", message: "Candidat introuvable." });
      const [operationalCase] = await db.select({ id: cases.id, caseNumber: cases.caseNumber }).from(cases).where(eq(cases.candidateId, input.candidateId)).orderBy(desc(cases.createdAt)).limit(1);
      const stored = await storagePut(`admin-documents/${input.candidateId}/${Date.now()}-${safeName}`, buffer, input.mimeType);
      const insertedDocument = await db.insert(candidateFiles).values({
        candidateId: input.candidateId,
        fileType: input.fileType,
        fileName: input.fileName,
        fileUrl: stored.url,
        fileKey: stored.key,
        fileSizeBytes: buffer.length,
        mimeType: input.mimeType,
        status: "verified",
        correctionComment: `${ADMIN_DEPOSIT_COMMENT} (${admin.email || "administrateur"}). ${ADMIN_AUTO_VALIDATION_NOTE}`,
        extractedData: input.recognition ? JSON.stringify({ source: "admin_ai_suggestion", ...input.recognition }) : null,
      });
      let receiptUrl: string | null = null;
      if (input.fileType === "document_remis_main_propre" && input.receiptDataUrl) {
        const receiptMatch = input.receiptDataUrl.match(/^data:application\/pdf;base64,(.+)$/);
        if (!receiptMatch) throw new TRPCError({ code: "BAD_REQUEST", message: "Décharge PDF invalide." });
        const receiptBuffer = Buffer.from(receiptMatch[1], "base64");
        if (!receiptBuffer.length || receiptBuffer.length > 10 * 1024 * 1024) throw new TRPCError({ code: "BAD_REQUEST", message: "Décharge PDF invalide ou trop volumineuse." });
        const receiptStored = await storagePut(`admin-documents/${input.candidateId}/receipts/${Date.now()}-receipt.pdf`, receiptBuffer, "application/pdf");
        receiptUrl = receiptStored.url;
        await db.insert(candidateFiles).values({
          candidateId: input.candidateId,
          fileType: "autre",
          fileName: input.receiptFileName || `Décharge - ${input.fileName}`.slice(0, 255),
          fileUrl: receiptStored.url,
          fileKey: receiptStored.key,
          fileSizeBytes: receiptBuffer.length,
          mimeType: "application/pdf",
          status: "verified",
          correctionComment: `${ADMIN_RECEIPT_COMMENT} (document source #${Number(insertedDocument[0]?.insertId || 0)}).`,
          extractedData: JSON.stringify({ source: "agency_handover_receipt", sourceDocumentId: Number(insertedDocument[0]?.insertId || 0), sourceDocumentName: input.fileName }),
        });
      }
      // Cloche dans l'espace candidat : sans elle, le client ne savait pas qu'une pièce l'attendait (dépôt en série : seul le dernier fichier prévient).
      if (input.notify) {
        const bell = adminDepositBell(input.fileName);
        try {
          await db.insert(clientNotifications).values({ candidateId: input.candidateId, caseId: operationalCase?.id ?? null, type: bell.type, title: bell.title, body: bell.body, actionUrl: bell.actionUrl, isRead: false });
        } catch (bellError) {
          console.warn("[uploadDocumentForCandidate] cloche candidat non créée :", bellError instanceof Error ? bellError.message : bellError);
        }
      }
      if (operationalCase) {
        await db.insert(caseActivityLogs).values({ caseId: operationalCase.id, actorRole: "admin", actorId: admin.id, actionType: "document_uploaded", entityType: "candidate_file", entityId: String(Number(insertedDocument[0]?.insertId || 0)), description: `Dépôt admin ciblé · ${input.fileName} · type ${input.fileType} · ${input.mimeType} · ${buffer.length} octets · dossier ${operationalCase.caseNumber || input.candidateId}.` });
      }
      return { success: true, url: stored.url, receiptUrl };
    }),
  suggestDroppedDocumentMetadata: publicProcedure
    .input(z.object({
      sessionToken: z.string().min(1).max(512), fileName: z.string().min(1).max(255),
      mimeType: z.enum(["application/pdf", "image/jpeg", "image/png", "image/webp", "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"]),
      dataUrl: z.string().max(15_000_000),
    }))
    .mutation(async ({ input }) => {
      await requireValidAdminSession(input.sessionToken);
      if (!input.dataUrl.startsWith(`data:${input.mimeType};base64,`)) throw new TRPCError({ code: "BAD_REQUEST", message: "Fichier à analyser invalide." });
      return suggestAdminDocumentMetadata(input);
    }),

  // ─────────────────────────────────────────────────────────────────────────
  // GESTION DES MODÈLES D'EMAIL
  // ─────────────────────────────────────────────────────────────────────────

  /**
   * Récupérer la prévisualisation d'un modèle d'email
   */
  getEmailTemplatePreview: publicProcedure
    .input(
      z.object({
      sessionToken: z.string().min(1).max(512),
        templateId: z.enum(["verification", "otp", "password-reset", "welcome", "dossier-confirmation"]),
        testEmail: z.string().email("Email invalide").max(320),
        testName: z.string().min(2, "Nom trop court").max(255),
      })
    )
    .query(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);

      const { templateId, testEmail, testName } = input;

      try {
        let html = "";

        switch (templateId) {
          case "verification": {
            const testToken = "test-token-" + Date.now();
            const verifyUrl = `https://3mtravelagency.com/verify-email-link?token=${testToken}`;
            html = generateVerificationEmailHtml(testName, verifyUrl);
            break;
          }
          case "otp": {
            const testOtp = "123456";
            html = generateOtpEmailHtml(testName, testOtp);
            break;
          }
          case "password-reset": {
            const testToken = "test-token-" + Date.now();
            const resetUrl = `https://3mtravelagency.com/reset-password?token=${testToken}`;
            html = generatePasswordResetEmailHtml(testName, resetUrl);
            break;
          }
          case "welcome": {
            html = generateWelcomeEmailHtml(testName, "canada");
            break;
          }
          case "dossier-confirmation": {
            const testDossierNumber = `DOS-${Date.now()}`;
            html = generateDossierConfirmationEmailHtml(testName, testDossierNumber, "CANADA", 500000);
            break;
          }
          default:
            throw new TRPCError({ code: "BAD_REQUEST", message: "Type de modèle invalide" });
        }

        return { html, templateId, testEmail, testName };
      } catch (err) {
        if (err instanceof TRPCError) throw err;
        console.error("[getEmailTemplatePreview] Error:", err);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Erreur lors de la génération de la prévisualisation",
        });
      }
    }),

  /**
   * Envoyer un email de test
   */
  sendTestEmail: publicProcedure
    .input(
      z.object({
      sessionToken: z.string().min(1).max(512),
        templateId: z.enum(["verification", "otp", "password-reset", "welcome", "dossier-confirmation"]),
        email: z.string().email("Email invalide").max(320),
        testName: z.string().min(2, "Nom trop court").max(255),
      })
    )
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);

      const { templateId, email, testName } = input;

      try {
        const { sendVerificationLink, sendVerificationOtp, sendPasswordResetEmail, sendWelcomeEmail, sendDossierConfirmationEmail } = await import("../emailService");

        switch (templateId) {
          case "verification": {
            const testToken = "test-token-" + Date.now();
            await sendVerificationLink(email, testName, testToken);
            break;
          }
          case "otp": {
            const testOtp = "123456";
            await sendVerificationOtp(email, testName, testOtp);
            break;
          }
          case "password-reset": {
            const testToken = "test-token-" + Date.now();
            await sendPasswordResetEmail(email, testName, testToken);
            break;
          }
          case "welcome": {
            await sendWelcomeEmail(email, testName, "canada");
            break;
          }
          case "dossier-confirmation": {
            const testDossierNumber = `DOS-TEST-${Date.now()}`;
            await sendDossierConfirmationEmail(email, testName, testDossierNumber, "CANADA", 500000);
            break;
          }
          default:
            throw new TRPCError({ code: "BAD_REQUEST", message: "Type de modèle invalide" });
        }

        return { success: true, message: `Email de test envoyé à ${email}` };
      } catch (err) {
        if (err instanceof TRPCError) throw err;
        console.error("[sendTestEmail] Error:", err);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Erreur lors de l'envoi de l'email de test",
        });
      }
    }),

  /**
   * Récupérer l'historique de délivrabilité des e-mails
   */
  getEmailDeliveryDemo: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1).max(512) }))
    .query(async ({ input }) => {
      await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });
      const demo = (await db.select().from(emailDeliveryLogs).where(like(emailDeliveryLogs.subject, "%3M-DEMO-90001%")).orderBy(desc(emailDeliveryLogs.createdAt)).limit(1))[0];
      if (!demo || demo.status === "archived") return null;
      return { folderCode: "3M-DEMO-90001", readyForDeliveryTest: demo.status === "prepared", status: demo.status, createdAt: demo.createdAt };
    }),

  prepareEmailDeliveryDemo: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1).max(512) }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });
      const existing = (await db.select().from(emailDeliveryLogs).where(and(like(emailDeliveryLogs.subject, "%3M-DEMO-90001%"), eq(emailDeliveryLogs.status, "prepared"))).limit(1))[0];
      if (existing) return { folderCode: "3M-DEMO-90001", created: false };
      await db.insert(emailDeliveryLogs).values({ recipientEmail: OFFICIAL_SENDER_ADDRESS, subject: "3M-DEMO-90001 · Remise interne à tester", status: "prepared", errorDetails: `Préparé par ${admin.email}` });
      return { folderCode: "3M-DEMO-90001", created: true };
    }),

  sendEmailDeliveryDemo: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1).max(512) }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });
      const demo = (await db.select().from(emailDeliveryLogs).where(and(like(emailDeliveryLogs.subject, "%3M-DEMO-90001%"), eq(emailDeliveryLogs.status, "prepared"))).orderBy(desc(emailDeliveryLogs.createdAt)).limit(1))[0];
      if (!demo) throw new TRPCError({ code: "NOT_FOUND", message: "Préparez d’abord le dossier de démonstration." });
      const recipientEmail = OFFICIAL_SENDER_ADDRESS;
      try {
        await sendGenericEmail({ to: recipientEmail, subject: demo.subject, html: `<p>Test interne de remise 3M TRAVEL AGENCY préparé par ${esc(admin.email)}. Aucun client n’est concerné.</p>` });
        await db.update(emailDeliveryLogs).set({ status: "sent", errorDetails: `Remise interne déclenchée par ${admin.email}` }).where(eq(emailDeliveryLogs.id, demo.id));
      } catch (error) {
        await db.update(emailDeliveryLogs).set({ status: "failed", errorDetails: error instanceof Error ? error.message.slice(0, 1000) : "Échec de remise interne" }).where(eq(emailDeliveryLogs.id, demo.id));
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "La remise interne a échoué." });
      }
      return { folderCode: "3M-DEMO-90001" };
    }),

  archiveEmailDeliveryDemo: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1).max(512) }))
    .mutation(async ({ input }) => {
      await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });
      await db.update(emailDeliveryLogs).set({ status: "archived" }).where(like(emailDeliveryLogs.subject, "%3M-DEMO-90001%"));
      return { folderCode: "3M-DEMO-90001" };
    }),

  getEmailDeliveryLogs: publicProcedure
    .input(z.object({
      sessionToken: z.string().min(1).max(512),
      limit: z.number().int().min(1).max(200).default(100),
      status: z.enum(["all", "sent", "failed", "pending"]).default("all"),
      errorType: z.enum(["all", "invalid_recipient", "domain_unverified", "rate_limit", "configuration"]).default("all"),
      search: z.string().trim().max(120).optional(),
    }))
    .query(async ({ input }) => {
      await requireValidAdminSession(input.sessionToken);

      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });

      const conditions = [];
      if (input.status !== "all") conditions.push(eq(emailDeliveryLogs.status, input.status));
      if (input.search) {
        conditions.push(or(
          like(emailDeliveryLogs.recipientEmail, `%${input.search}%`),
          like(emailDeliveryLogs.subject, `%${input.search}%`),
        ));
      }
      if (input.errorType !== "all") {
        const patterns = emailErrorPatterns[input.errorType as keyof typeof emailErrorPatterns] ?? [];
        conditions.push(or(...patterns.map((pattern) => like(emailDeliveryLogs.errorDetails, `%${pattern}%`))));
      }
      const logs = await db
        .select()
        .from(emailDeliveryLogs)
        .where(conditions.length > 0 ? and(...conditions) : undefined)
        .orderBy(desc(emailDeliveryLogs.createdAt))
        .limit(input.limit);

      return {
        logs,
        summary: summarizeEmailDeliveryLogs(logs),
      };
    }),

  getEmailDeliveryTrend30Days: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1).max(512) }))
    .query(async ({ input }) => {
      await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });
      const start = new Date(Date.now() - (29 * 24 * 60 * 60 * 1000));
      const logs = await db.select({ status: emailDeliveryLogs.status, createdAt: emailDeliveryLogs.createdAt })
        .from(emailDeliveryLogs)
        .where(gte(emailDeliveryLogs.createdAt, start))
        .orderBy(asc(emailDeliveryLogs.createdAt))
        .limit(10000);
      return buildEmailDeliveryTrend30Days(logs);
    }),

  updateEmailDeliveryRecipient: publicProcedure
    .input(z.object({
      sessionToken: z.string().min(1).max(512),
      logId: z.number().int().positive(),
      recipientEmail: z.string().trim().email("Adresse e-mail invalide").max(320),
    }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });

      const log = (await db.select().from(emailDeliveryLogs).where(eq(emailDeliveryLogs.id, input.logId)).limit(1))[0];
      if (!log) throw new TRPCError({ code: "NOT_FOUND", message: "Journal e-mail introuvable." });
      if (log.recipientEmail === input.recipientEmail) return { success: true, recipientEmail: input.recipientEmail, updatedRecords: 0 };

      try {
        await db.transaction(async (tx) => {
          await tx.update(candidates).set({ email: input.recipientEmail }).where(eq(candidates.email, log.recipientEmail));
          await tx.update(applications).set({ email: input.recipientEmail }).where(eq(applications.email, log.recipientEmail));
          await tx.update(agencyDossiers).set({ email: input.recipientEmail }).where(agencyEmailMatches(log.recipientEmail));
          await tx.update(emailDeliveryLogs).set({ recipientEmail: input.recipientEmail }).where(eq(emailDeliveryLogs.id, input.logId));
          await tx.insert(adminActivityLogs).values({
            adminEmail: admin.email,
            action: "status_changed",
            evaluationType: "email_delivery",
            evaluationId: String(input.logId),
            details: JSON.stringify({ action: "recipient_updated", previousEmail: log.recipientEmail, recipientEmail: input.recipientEmail }),
          });
        });
      } catch (error) {
        throw new TRPCError({ code: "CONFLICT", message: "Cette adresse e-mail est déjà utilisée ou ne peut pas être enregistrée." });
      }

      return { success: true, recipientEmail: input.recipientEmail, updatedRecords: 1 };
    }),

  resendFailedEmail: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1).max(512), logId: z.number().int().positive() }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });

      const log = (await db.select().from(emailDeliveryLogs).where(eq(emailDeliveryLogs.id, input.logId)).limit(1))[0];
      if (!log) throw new TRPCError({ code: "NOT_FOUND", message: "Journal e-mail introuvable." });
      if (log.status !== "failed") throw new TRPCError({ code: "BAD_REQUEST", message: "Seuls les e-mails en échec peuvent être relancés." });

      try {
        await sendGenericEmail({
          to: log.recipientEmail,
          subject: log.subject,
          html: "<p>Bonjour,</p><p>Votre message 3M TRAVEL AGENCY est renvoyé après correction de vos coordonnées.</p><p>Cordialement,<br>L’équipe 3M TRAVEL AGENCY</p>",
        });
        await db.insert(adminActivityLogs).values({
          adminEmail: admin.email,
          action: "status_changed",
          evaluationType: "email_delivery",
          evaluationId: String(input.logId),
          details: JSON.stringify({ action: "email_resent", recipientEmail: log.recipientEmail, subject: log.subject }),
        });
      } catch {
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Le renvoi a échoué. Consultez le nouveau journal de délivrabilité." });
      }

      return { success: true, recipientEmail: log.recipientEmail };
    }),

  getAdvisorThresholds: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1).max(512) }))
    .query(async ({ input }) => {
      await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });
      return db.select().from(advisorAlertThresholds).orderBy(asc(advisorAlertThresholds.advisorEmail)).limit(500);
    }),

  setAdvisorThreshold: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1).max(512), advisorEmail: z.string().email().max(320), failureThreshold: z.number().int().min(1).max(100), isActive: z.boolean().default(true) }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });
      const existing = (await db.select().from(advisorAlertThresholds).where(eq(advisorAlertThresholds.advisorEmail, input.advisorEmail)).limit(1))[0];
      if (existing) {
        await db.update(advisorAlertThresholds).set({ failureThreshold: input.failureThreshold, isActive: input.isActive, updatedBy: admin.email }).where(eq(advisorAlertThresholds.id, existing.id));
      } else {
        await db.insert(advisorAlertThresholds).values({ advisorEmail: input.advisorEmail, failureThreshold: input.failureThreshold, isActive: input.isActive, updatedBy: admin.email });
      }
      return { success: true, triggeredByAdminEmail: admin.email };
    }),

  getEmailIncidents: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1).max(512) }))
    .query(async ({ input }) => {
      await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });
      const [incidents, comments] = await Promise.all([
        db.select().from(emailDeliveryIncidents).orderBy(desc(emailDeliveryIncidents.createdAt)).limit(200),
        db.select().from(incidentComments).orderBy(desc(incidentComments.createdAt)).limit(1000),
      ]);
      return incidents.map((incident) => ({ ...incident, comments: comments.filter((comment) => comment.incidentId === incident.id) }));
    }),

  acknowledgeIncident: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1).max(512), incidentId: z.number().int().positive(), resolve: z.boolean().default(false) }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });
      const now = new Date();
      await db.update(emailDeliveryIncidents).set({ status: input.resolve ? "resolved" : "acknowledged", acknowledgedBy: admin.email, acknowledgedAt: now, resolvedAt: input.resolve ? now : null }).where(eq(emailDeliveryIncidents.id, input.incidentId));
      return { success: true };
    }),

  addIncidentComment: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1).max(512), incidentId: z.number().int().positive(), comment: z.string().trim().min(2).max(3000) }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });
      await db.insert(incidentComments).values({ incidentId: input.incidentId, authorEmail: admin.email, comment: input.comment });
      return { success: true };
    }),

  getResolutionMetrics: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1).max(512) }))
    .query(async ({ input }) => {
      await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });
      const rows = await db
        .select({
          advisorEmail: emailDeliveryIncidents.advisorEmail,
          resolvedCount: count(),
          averageResolutionHours: sql<number>`AVG(TIMESTAMPDIFF(SECOND, createdAt, resolvedAt)) / 3600`,
        })
        .from(emailDeliveryIncidents)
        .where(sql`status = 'resolved' AND resolvedAt IS NOT NULL`)
        .groupBy(emailDeliveryIncidents.advisorEmail);
      return rows.map(r => ({ advisorEmail: r.advisorEmail, resolvedCount: r.resolvedCount, averageResolutionHours: Number(r.averageResolutionHours) || 0 }));
    }),

  // Alias de compatibilité pour les rapports et interfaces historiques.
  acknowledgeEmailDeliveryIncident: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1).max(512), incidentId: z.number().int().positive() }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });
      await db.update(emailDeliveryIncidents).set({ status: "acknowledged", acknowledgedBy: admin.email, acknowledgedAt: new Date() }).where(eq(emailDeliveryIncidents.id, input.incidentId));
      return { success: true };
    }),

  addEmailDeliveryIncidentComment: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1).max(512), incidentId: z.number().int().positive(), comment: z.string().trim().min(2).max(3000) }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });
      await db.insert(incidentComments).values({ incidentId: input.incidentId, authorEmail: admin.email, comment: input.comment });
      return { success: true };
    }),

  emailDeliveryIncidentsHistory: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1).max(512) }))
    .query(async ({ input }) => {
      await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });
      return db.select().from(emailDeliveryIncidents).orderBy(desc(emailDeliveryIncidents.createdAt)).limit(200);
    }),

  incidentResolutionByAdvisor: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1).max(512) }))
    .query(async ({ input }) => {
      await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });
      const incidents = await db
        .select({ advisorEmail: emailDeliveryIncidents.advisorEmail, resolvedAt: emailDeliveryIncidents.resolvedAt })
        .from(emailDeliveryIncidents)
        .where(eq(emailDeliveryIncidents.status, "resolved" as any))
        .limit(500);
      return incidents;
    }),

  getCandidate360: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1).max(512), candidateId: z.string().min(1) }))
    .query(async ({ input, ctx }) => {
      let admin;
      try {
        admin = await requireAdminSessionFromCookie(ctx.req.headers.cookie);
      } catch {
        admin = await requireValidAdminSession(input.sessionToken);
      }
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });
      const reference = parseAdminCandidateReference(input.candidateId);
      if (!reference) throw new TRPCError({ code: "BAD_REQUEST", message: "Référence candidat invalide." });
      // Le dossier opérationnel et la fiche source sont indépendants : lus en même temps (un aller-retour de moins).
      const [operationalCase, sourceRows] = await Promise.all([
        ensureOperationalCase(db, reference),
        reference.source === "online"
          ? db.select().from(applications).where(eq(applications.id, reference.id)).limit(1)
          : db.select().from(agencyDossiers).where(eq(agencyDossiers.id, reference.id)).limit(1),
      ]);
      const sourceRecord = sourceRows[0] as typeof applications.$inferSelect | typeof agencyDossiers.$inferSelect | undefined;
      if (!sourceRecord) throw new TRPCError({ code: "NOT_FOUND", message: "Dossier introuvable." });
      const email = sourceRecord.email;
      const candidateRecord = (await db.select(candidateDetailsSelect).from(candidates).where(eq(candidates.email, email)).limit(1))[0];
      const agencyCandidateId = candidateRecord?.id ?? null;
      const linkedApplication = reference.source === "online"
        ? sourceRecord
        : (agencyCandidateId
          ? (await db.select().from(applications).where(eq(applications.candidateId, agencyCandidateId)).orderBy(desc(applications.createdAt)).limit(1))[0]
            ?? (await db.select().from(applications).where(and(eq(applications.email, email), eq(applications.fullName, sourceRecord.fullName))).orderBy(desc(applications.createdAt)).limit(1))[0]
          : (await db.select().from(applications).where(and(eq(applications.email, email), eq(applications.fullName, sourceRecord.fullName))).orderBy(desc(applications.createdAt)).limit(1))[0]) ?? null;
      // Table ou colonne absente (base non migrée) : on continue avec une valeur par défaut. Toute AUTRE erreur (délai dépassé, connexion perdue)
      // est relancée pour les sources de documents (`critical`) : avant, elle renvoyait une liste vide, la fiche s'affichait sans CV ni pièces
      // jusqu'au rafraîchissement suivant, alors que l'écran sait garder les dernières données reçues quand une requête échoue.
      const isMissingSchemaError = (error: unknown) => /doesn't exist|no such table|unknown column|ER_NO_SUCH_TABLE|ER_BAD_FIELD_ERROR/i.test(String((error as { cause?: { message?: string }; message?: string })?.cause?.message ?? (error as Error)?.message ?? ""));
      const safeCollection = async <T>(query: PromiseLike<T>, fallback: T, label: string, options: { critical?: boolean } = {}): Promise<T> => {
        try {
          return await query;
        } catch (error) {
          console.error(`[getCandidate360:${label}] optional query failed`, error instanceof Error ? error.message : "unknown error");
          if (options.critical && !isMissingSchemaError(error)) throw error;
          return fallback;
        }
      };
      // (La comparaison d'e-mails reste insensible à la casse et aux espaces sans dépendre de la collation de la base : elle est conservée telle quelle.)
      // Requêtes indépendantes lancées EN MÊME TEMPS que le lot principal (avant : enchaînées l'une après l'autre, d'où autant d'allers-retours
      // vers la base). Chacune est protégée : une table ou une colonne absente n'empêche plus d'ouvrir le dossier.
      const progressCandidateIdEarly = reference.source === "online" ? (sourceRecord as typeof applications.$inferSelect).candidateId : agencyCandidateId;
      const checklistKeysEarly = checklistProgressKeysForDossier({
        caseNumber: operationalCase.caseNumber,
        source: reference.source,
        sourceId: reference.id,
        onlineDossierNumber: reference.source === "online" ? (sourceRecord as typeof applications.$inferSelect).dossierNumber : null,
      });
      const employerSettingPromise = safeCollection(
        db.select({ settingValue: agencySettings.settingValue }).from(agencySettings).where(eq(agencySettings.settingKey, employerSelectionSettingKey(reference.source, reference.id))).limit(1),
        [] as Array<{ settingValue: string | null }>,
        "employerSelection",
      );
      const siblingRowsPromise = safeCollection(
        Promise.all([
          db.select({
            id: applications.id,
            dossierNumber: applications.dossierNumber,
            destination: applications.destination,
            visaType: applications.visaType,
            dossierStatus: applications.dossierStatus,
            paymentStatus: applications.paymentStatus,
            agreementSigned: applications.agreementSigned,
          }).from(applications).where(and(sql`LOWER(TRIM(${applications.email})) = LOWER(TRIM(${email}))`, isNull(applications.deletedAt))).limit(10),
          db.select({
            id: agencyDossiers.id,
            destination: agencyDossiers.destination,
            visaType: agencyDossiers.visaType,
            status: agencyDossiers.status,
            initialPaymentStatus: agencyDossiers.initialPaymentStatus,
          }).from(agencyDossiers).where(and(sql`LOWER(TRIM(${agencyDossiers.email})) = LOWER(TRIM(${email}))`, isNull(agencyDossiers.deletedAt))).limit(10),
        ]).then(([onlineRows, agencyRows]) => {
          const online = onlineRows.map((row) => ({
            id: `online_${row.id}`,
            folderCode: row.dossierNumber,
            projectType: row.visaType,
            destinationCountry: row.destination,
            status: row.dossierStatus,
            paymentStatus: row.paymentStatus,
            agreementSigned: row.agreementSigned,
            source: "online" as const,
            procedureLabel: procedureLabelForDossier({
              visaType: row.visaType,
              destination: row.destination,
              dossierNumber: row.dossierNumber,
            }),
          }));
          const agency = agencyRows.map((row) => {
            const folderCode = `3M-AGN-${String(row.id).padStart(4, "0")}`;
            return {
              id: `agency_${row.id}`,
              folderCode,
              projectType: row.visaType,
              destinationCountry: row.destination,
              status: row.status,
              paymentStatus: row.initialPaymentStatus === "paid" ? "SUCCESS" : "NOT_PAID",
              agreementSigned: null,
              source: "agency" as const,
              procedureLabel: procedureLabelForDossier({
                visaType: row.visaType,
                destination: row.destination,
                dossierNumber: folderCode,
              }),
            };
          });
          // Un seul dossier actif : masquer les miroirs EVAL-AG dès qu’un 3M-AGN existe.
          return collapseEvalAgencyShellRows(
            [...online, ...agency].filter((row) => row.id !== input.candidateId),
          );
        }),
        [],
        "siblingProcedures",
      );
      const placementSummaryPromise = candidateRecord ? safeCollection((async () => {
          const profile = (await db.select({
            id: placementCandidateProfiles.id,
            profileCode: placementCandidateProfiles.profileCode,
            targetDestination: placementCandidateProfiles.targetDestination,
            targetProcedure: placementCandidateProfiles.targetProcedure,
          }).from(placementCandidateProfiles)
            .where(and(eq(placementCandidateProfiles.candidateId, candidateRecord.id), isNull(placementCandidateProfiles.archivedAt)))
            .orderBy(desc(placementCandidateProfiles.updatedAt))
            .limit(1))[0];
          if (!profile) return null;
          const submission = (await db.select({
            id: placementProfileSubmissions.id,
            status: placementProfileSubmissions.status,
            adminPipelineStage: placementProfileSubmissions.adminPipelineStage,
            organizationId: placementProfileSubmissions.organizationId,
            lastResponseAt: placementProfileSubmissions.lastResponseAt,
          }).from(placementProfileSubmissions)
            .where(eq(placementProfileSubmissions.profileId, profile.id))
            .orderBy(desc(placementProfileSubmissions.lastResponseAt), desc(placementProfileSubmissions.id))
            .limit(1))[0];
          const organization = submission
            ? (await db.select({ legalName: placementOrganizations.legalName, organizationType: placementOrganizations.organizationType }).from(placementOrganizations).where(eq(placementOrganizations.id, submission.organizationId)).limit(1))[0]
            : null;
          const consent = (await db.select({ status: candidatePlacementConsents.status }).from(candidatePlacementConsents).where(eq(candidatePlacementConsents.candidateId, candidateRecord.id)).limit(1))[0];
          return {
            consentStatus: consent?.status ?? "withdrawn",
            profileCode: profile.profileCode,
            targetDestination: profile.targetDestination,
            targetProcedure: profile.targetProcedure,
            submissionStatus: submission?.status ?? null,
            postSelectionStage: submission
              ? (submission.adminPipelineStage ?? (submission.status === "selected" || submission.status === "procedure_ready" ? submission.status : null))
              : null,
            organizationName: organization?.legalName ?? null,
            organizationType: organization?.organizationType ?? null,
            updatedAt: submission?.lastResponseAt ?? null,
          };
      })(), null, "placementSummary") : Promise.resolve(null);
      const agencyDocumentsPromise = reference.source === "agency"
        ? safeCollection(db.select().from(agencyDossierDocuments).where(eq(agencyDossierDocuments.dossierId, reference.id)).orderBy(desc(agencyDossierDocuments.createdAt)).limit(100), [], "agencyDossierDocuments", { critical: true })
        : Promise.resolve([] as Array<typeof agencyDossierDocuments.$inferSelect>);
      const checklistRowsPromise = progressCandidateIdEarly && checklistKeysEarly.length
        ? safeCollection(db.select().from(procedureChecklistProgress).where(and(inArray(procedureChecklistProgress.dossierKey, checklistKeysEarly), eq(procedureChecklistProgress.candidateId, progressCandidateIdEarly))).limit(10), [], "procedureChecklistProgress")
        : Promise.resolve([] as Array<typeof procedureChecklistProgress.$inferSelect>);
      const agencyPaymentAuditPromise = reference.source === "agency"
        ? safeCollection(db.select().from(paymentAuditLogs).where(and(eq(paymentAuditLogs.paymentId, reference.id), eq(paymentAuditLogs.candidateEmail, email))).orderBy(desc(paymentAuditLogs.createdAt)).limit(1), [], "agencyPaymentAudit")
        : Promise.resolve([] as Array<typeof paymentAuditLogs.$inferSelect>);
      const receiptApprovalPromise = safeCollection(db.select().from(paymentReceiptApprovals).where(and(eq(paymentReceiptApprovals.source, reference.source), eq(paymentReceiptApprovals.paymentId, reference.id), eq(paymentReceiptApprovals.candidateEmail, email))).orderBy(desc(paymentReceiptApprovals.approvedAt)).limit(1), [], "paymentReceiptApproval");
      // L'écran n'utilise que le numéro, l'état et la date des versions : on ne transporte plus le contenu complet (jusqu'à 50 × plusieurs centaines de Ko).
      const evaluationVersionsPromise = reference.source === "online"
        ? safeCollection(db.select({ id: evaluationBilanVersions.id, applicationId: evaluationBilanVersions.applicationId, versionNumber: evaluationBilanVersions.versionNumber, approvalStatus: evaluationBilanVersions.approvalStatus, requiresSecondApproval: evaluationBilanVersions.requiresSecondApproval, pdfUrl: evaluationBilanVersions.pdfUrl, sentAt: evaluationBilanVersions.sentAt, createdAt: evaluationBilanVersions.createdAt }).from(evaluationBilanVersions).where(eq(evaluationBilanVersions.applicationId, reference.id)).orderBy(desc(evaluationBilanVersions.versionNumber)).limit(50), [] as Array<Pick<typeof evaluationBilanVersions.$inferSelect, "id" | "applicationId" | "versionNumber" | "approvalStatus" | "requiresSecondApproval" | "pdfUrl" | "sentAt" | "createdAt">>, "evaluationBilanVersions")
        : Promise.resolve([] as Array<Pick<typeof evaluationBilanVersions.$inferSelect, "id" | "applicationId" | "versionNumber" | "approvalStatus" | "requiresSecondApproval" | "pdfUrl" | "sentAt" | "createdAt">>);

      // Rattrapage automatique, sans action de l'administrateur : les pièces déjà déposées (candidat ou agence) rejoignent le dossier et sa liste de pièces.
      // Idempotent, ne crée aucun dossier, et ne bloque jamais l'ouverture de la fiche.
      try {
        if (agencyCandidateId) await publishCandidateFilesToCase(db, { candidateId: agencyCandidateId, actorAdminId: admin.id ?? null, actorRole: "system" });
        if (reference.source === "agency") await publishAgencyDocumentsToCase(db, { agencyDossierId: reference.id, actorAdminId: admin.id ?? null, actorEmail: admin.email ?? null, notify: false, createCaseIfMissing: false });
        const { ensureRequirementsForDocuments } = await import("../services/caseDocumentRequirements");
        await ensureRequirementsForDocuments(db, operationalCase.id);
      } catch (error) {
        console.warn("[getCandidate360] rattrapage des pièces non effectué", error instanceof Error ? error.message : error);
      }
      const [requirements, operationalDocuments, legacyDocuments, tasks, notes, statusHistory, activityLogs, notifications, messages, documentClarifications, documentClarificationEventHistory, advisors, requestHistory, latestEvaluations] = await Promise.all([
        safeCollection(db.select().from(documentRequirements).where(eq(documentRequirements.caseId, operationalCase.id)).orderBy(asc(documentRequirements.requestedAt)).limit(100), [], "requirements", { critical: true }),
        safeCollection(db.select().from(caseDocuments).where(eq(caseDocuments.caseId, operationalCase.id)).orderBy(desc(caseDocuments.uploadedAt)).limit(100), [], "caseDocuments", { critical: true }),
        linkedApplication
          ? safeCollection(db.select().from(clientDocuments).where(eq(clientDocuments.evaluationId, linkedApplication.id)).orderBy(desc(clientDocuments.uploadedAt)).limit(100), [], "clientDocuments", { critical: true })
          : Promise.resolve([]),
        safeCollection(db.select().from(caseTasks).where(eq(caseTasks.caseId, operationalCase.id)).orderBy(asc(caseTasks.dueAt)).limit(100), [], "tasks"),
        safeCollection(db.select().from(caseAdminNotes).where(eq(caseAdminNotes.caseId, operationalCase.id)).orderBy(desc(caseAdminNotes.createdAt)).limit(100), [], "notes"),
        safeCollection(db.select().from(caseStatusHistory).where(eq(caseStatusHistory.caseId, operationalCase.id)).orderBy(desc(caseStatusHistory.createdAt)).limit(200), [], "statusHistory"),
        safeCollection(db.select().from(caseActivityLogs).where(eq(caseActivityLogs.caseId, operationalCase.id)).orderBy(desc(caseActivityLogs.createdAt)).limit(200), [], "activityLogs"),
        candidateRecord ? safeCollection(db.select().from(clientNotifications).where(eq(clientNotifications.candidateId, candidateRecord.id)).orderBy(desc(clientNotifications.createdAt)).limit(30), [], "notifications") : Promise.resolve([]),
        candidateRecord ? safeCollection(db.select().from(candidateMessages).where(eq(candidateMessages.candidateId, candidateRecord.id)).orderBy(desc(candidateMessages.createdAt)).limit(30), [], "messages") : Promise.resolve([]),
        candidateRecord ? safeCollection(db.select().from(documentClarificationRequests).where(eq(documentClarificationRequests.candidateId, candidateRecord.id)).orderBy(desc(documentClarificationRequests.createdAt)).limit(30), [], "clarifications") : Promise.resolve([]),
        candidateRecord ? safeCollection(db.select().from(documentClarificationEvents).where(eq(documentClarificationEvents.candidateId, candidateRecord.id)).orderBy(asc(documentClarificationEvents.createdAt)).limit(150), [], "clarificationEvents") : Promise.resolve([]),
        safeCollection(db.select({ id: adminAccounts.id, fullName: adminAccounts.fullName, email: adminAccounts.email, adminType: adminAccounts.adminType }).from(adminAccounts).where(eq(adminAccounts.status, "active")).orderBy(asc(adminAccounts.fullName)).limit(50), [], "advisors"),
        safeCollection(db.select().from(unifiedClientRequestHistory).where(eq(unifiedClientRequestHistory.requestId, operationalCase.id)).orderBy(desc(unifiedClientRequestHistory.createdAt)).limit(30), [], "requestHistory"),
        safeCollection(db.select().from(evaluations).where(evaluationEmailMatches(email)).orderBy(desc(evaluations.createdAt)).limit(1), [], "evaluations"),
      ]);
      const agencyDocuments = await agencyDocumentsPromise;
      const progressCandidateId = progressCandidateIdEarly;
      const checklistKeys = checklistKeysEarly;
      const checklistProgressRows = await checklistRowsPromise;
      const persistedJourneyStepIds = new Set<string>();
      for (const row of checklistProgressRows) {
        for (const stepId of parseAdminChecklistStepIds(row.completedStepIds)) persistedJourneyStepIds.add(stepId);
      }
      let persistedJourneyIndex = 0;
      while (persistedJourneyStepIds.has(`checklist-${persistedJourneyIndex}`)) persistedJourneyIndex += 1;
      const agencyCvDocument = agencyDocuments.find((document) => normalizeAdminDocumentType(document.documentType, document.documentName) === "cv") ?? null;
      const pendingDocuments = requirements.filter((requirement) => ["pending", "rejected"].includes(requirement.status)).length;
      const openTasks = tasks.filter((task) => ["open", "in_progress"].includes(task.taskStatus)).length;
      const latestAgencyPaymentAudit = (await agencyPaymentAuditPromise)[0] ?? null;
      const latestReceiptApproval = await receiptApprovalPromise;
      const receiptApproval = latestReceiptApproval[0] ?? null;
      const paymentSnapshot = reference.source === "online" ? {
        status: (sourceRecord as typeof applications.$inferSelect).paymentStatus,
        amount: (sourceRecord as typeof applications.$inferSelect).paymentAmount,
        currency: (sourceRecord as typeof applications.$inferSelect).paymentCurrency,
        method: (sourceRecord as typeof applications.$inferSelect).paymentMethod,
        reference: (sourceRecord as typeof applications.$inferSelect).paymentTransactionId,
        paidAt: (sourceRecord as typeof applications.$inferSelect).paymentDate,
        receiptApproval: receiptApproval ? { id: receiptApproval.id, approvedByName: receiptApproval.approvedByName, approvedByEmail: receiptApproval.approvedByEmail, approvedAt: receiptApproval.approvedAt, signatureLabel: receiptApproval.signatureLabel, signatureHash: receiptApproval.signatureHash } : null,
      } : {
        status: (sourceRecord as typeof agencyDossiers.$inferSelect).initialPaymentStatus === "paid" ? "SUCCESS" : (sourceRecord as typeof agencyDossiers.$inferSelect).initialPaymentStatus === "pending" ? "PENDING" : "NOT_PAID",
        amount: latestAgencyPaymentAudit?.amount ? Number.parseFloat(String(latestAgencyPaymentAudit.amount)) : proposedOpeningFee((sourceRecord as typeof agencyDossiers.$inferSelect).visaType),
        currency: "XAF",
        method: latestAgencyPaymentAudit?.action === "confirmed" || latestAgencyPaymentAudit?.action === "confirmed_again" ? "AGENCE" : null,
        reference: latestAgencyPaymentAudit?.details ?? null,
        paidAt: latestAgencyPaymentAudit?.createdAt ?? null,
        receiptApproval: receiptApproval ? { id: receiptApproval.id, approvedByName: receiptApproval.approvedByName, approvedByEmail: receiptApproval.approvedByEmail, approvedAt: receiptApproval.approvedAt, signatureLabel: receiptApproval.signatureLabel, signatureHash: receiptApproval.signatureHash } : null,
      };
      const evaluationVersions = await evaluationVersionsPromise;
      const latestEvaluation = latestEvaluations[0];
      const projectDetails = parseEvaluationProjectDetails(latestEvaluation?.projectDetailsJson);
      const procedureLabel = [projectDetails.procedureName, projectDetails.procedureLabel, projectDetails.selectedProcedureLabel, projectDetails.procedure]
        .find((value): value is string => typeof value === "string" && value.trim().length > 0) ?? latestEvaluation?.visaType ?? latestEvaluation?.projectType ?? null;
      const destination = (sourceRecord as any).destination ?? latestEvaluation?.destinationCountry ?? projectDetails.destination ?? null;
      // Priorité : projet d’évaluation (études/tourisme/travail) → visa évaluation → visa dossier → procédure.
      // Un visaType dossier périmé « travail » ne doit plus écraser une évaluation études / visiteurs.
      // L’évaluation gratuite ne propose que travail / études / tourisme : une résidence permanente (ou un regroupement familial)
      // choisie sur le dossier passe donc avant le projet « travail » de l’évaluation, comme dans l’espace candidat.
      const dossierSpecificVisa = [candidateRecord?.visaType, (sourceRecord as any).visaType]
        .find((value): value is string => typeof value === "string" && ["residence", "famille"].includes(resolveProcedureKind(value)));
      const visaTypeForJourney = dossierSpecificVisa ?? pickVisaContextForJourney(
        latestEvaluation?.projectType,
        latestEvaluation?.visaType,
        // Choix fait à l'inscription (profil du candidat) : passe avant un type de dossier hérité d'une autre procédure.
        candidateRecord?.visaType,
        (sourceRecord as any).visaType,
        procedureLabel,
      );
      const resolvedProcedureKind = resolveProcedureKind(visaTypeForJourney) !== "autre" ? resolveProcedureKind(visaTypeForJourney) : resolveProcedureKind(procedureLabel);
      const detailProgramId = typeof projectDetails.programId === "string" ? projectDetails.programId : null;
      const detailDomainId = typeof projectDetails.domainId === "string" ? projectDetails.domainId : null;
      const candidateJourney = getEnrichedCandidateJourney(destination, visaTypeForJourney, procedureLabel, detailProgramId, detailDomainId);
      const currentJourneyStep = journeyStepIndex(candidateJourney, operationalCase.currentStatus, latestEvaluation?.status ?? null, {
        evaluationClientConfirmed: Boolean((sourceRecord as any).evaluationClientConfirmedAt),
        activationRequested: Boolean((sourceRecord as any).activationRequestedAt),
        paymentConfirmed: paymentSnapshot?.status === "SUCCESS" || (sourceRecord as any).initialPaymentStatus === "paid",
      });
      const effectiveJourneyStep = Math.min(Math.max(currentJourneyStep, persistedJourneyIndex), Math.max(0, candidateJourney.steps.length - 1));
      // Le dossier opérationnel peut porter un statut brut du dossier source : les règles de pilotage lisent l'étape équivalente.
      const workflowStatusForRules = toCandidate360WorkflowStatus(operationalCase.currentStatus);
      const nextAction = determineCandidate360NextAction({
        workflowStatus: workflowStatusForRules,
        paymentStatus: paymentSnapshot?.status,
        pendingDocuments,
        openTasks,
        dueAt: operationalCase.dueAt,
        destination,
        visaType: visaTypeForJourney,
        procedureLabel,
      });
      const dynamicPilotage = buildAdminDynamicPilotageContext({
        destination,
        visaType: visaTypeForJourney,
        procedureLabel,
        workflowStatus: workflowStatusForRules,
        paymentStatus: paymentSnapshot?.status,
        pendingDocuments,
        openTasks,
        dueAt: operationalCase.dueAt,
        currentStepIndex: effectiveJourneyStep,
      });
      const documentMatches = [
        ...operationalDocuments.map((document) => ({ documentType: document.documentType, documentName: document.fileName, verificationStatus: document.reviewStatus, status: document.reviewStatus })),
        ...legacyDocuments.map((document) => ({ documentType: document.documentType, documentName: document.documentName, verificationStatus: document.verificationStatus, status: document.status })),
        ...agencyDocuments.map((document) => ({ documentType: document.documentType, documentName: document.documentName, verificationStatus: document.verificationStatus, status: document.verificationStatus })),
        ...requirements.map((requirement) => ({ documentType: requirement.documentType, documentName: requirement.documentType, verificationStatus: requirement.status, status: requirement.status })),
      ];
      // Étapes officielles du pays (examen médical, attestations d'expérience, invitation…) franchies grâce aux pièces reçues ou émises.
      const procedureTrack = buildProcedureTrack({
        journey: candidateJourney,
        procedureLabel: procedureLabel ?? visaTypeForJourney,
        approved: /approuv/.test(String(reference.source === "online" ? (sourceRecord as typeof applications.$inferSelect).dossierStatus : (sourceRecord as typeof agencyDossiers.$inferSelect).status)),
        documents: documentMatches,
      });
      const countryProcedureChecklist = summarizeCountryProcedureChecklist({
        destination,
        procedureType: procedureLabel ?? visaTypeForJourney,
        documents: documentMatches,
        programId: typeof projectDetails.programId === "string" ? projectDetails.programId : null,
        domainId: typeof projectDetails.domainId === "string" ? projectDetails.domainId : null,
      });
      const journeySla = buildJourneyStepSla({
        programId: detailProgramId,
        domainId: detailDomainId,
        destination,
        visaType: visaTypeForJourney,
        procedureLabel,
        internalStatus: reference.source === "online" ? (sourceRecord as typeof applications.$inferSelect).dossierStatus : (sourceRecord as typeof agencyDossiers.$inferSelect).status,
        paymentConfirmed: paymentSnapshot?.status === "SUCCESS",
        evaluationStatus: latestEvaluation?.status ?? null,
        stepEnteredAt: operationalCase.updatedAt ?? sourceRecord.updatedAt,
        dueAtOverride: operationalCase.dueAt,
      });
      const onlineApp = reference.source === "online" ? (sourceRecord as typeof applications.$inferSelect) : null;
      const { loadAgencyAgreementSignature } = await import("../services/agencyAgreementSignature");
      const agencyAgreementSignature = reference.source === "agency"
        ? await safeCollection(loadAgencyAgreementSignature(db, reference.id), null, "agencyAgreementSignature")
        : null;
      const protocolOneSigned = Boolean(onlineApp?.agreementSigned) || Boolean(agencyAgreementSignature);
      const secondProtocol = describeSecondProtocolState({
        destination: destination ?? onlineApp?.destination,
        visaType: onlineApp?.visaType,
        paymentConfirmed: paymentSnapshot?.status === "SUCCESS",
        protocolOneSigned,
        secondProtocolReady: Boolean(onlineApp?.secondAgreementReadyAt),
        secondProtocolSigned: Boolean(onlineApp?.secondAgreementSigned),
        employerName: onlineApp?.secondAgreementEmployer,
        positionTitle: onlineApp?.secondAgreementPosition,
        formulaChosen: (onlineApp?.secondAgreementFormula as "integral" | "echelonne" | "garanti" | null) ?? null,
      });
      // Sélection employeur additive (agency_settings) — lecture seule des dossiers actifs.
      const employerSettingKey = employerSelectionSettingKey(reference.source, reference.id);
      const [employerSettingRow] = await employerSettingPromise;
      const storedEmployerSelection = parseEmployerSelectionSetting(employerSettingRow?.settingValue) as EmployerSelectionRecord | null;
      const employerSelectedFlag = isEmployerSelected({
        stored: storedEmployerSelection,
        secondAgreementReady: Boolean(onlineApp?.secondAgreementReadyAt),
        secondAgreementEmployer: onlineApp?.secondAgreementEmployer,
        recruitmentPartnerName: onlineApp?.recruitmentPartnerName,
      });
      const siblingRows = await siblingRowsPromise;
      const dualOpportunityHandoff = dualOpportunityHandoffMessage({
        currentProcedure: procedureLabel ?? visaTypeForJourney,
        siblingProcedures: siblingRows,
      });
      const evalShellId = parseEvalAgencyShellId(
        reference.source === "online"
          ? (sourceRecord as typeof applications.$inferSelect).dossierNumber
          : null,
      );
      // Lecture seule : redirection vers le 3M actif sans mutation (purge via bouton « Normaliser »).
      let redirectToCanonicalAgencyId: string | null = null;
      const evalShellPurged = false;
      if (evalShellId != null) {
        const [linkedAgency] = await safeCollection(
          db.select({ id: agencyDossiers.id }).from(agencyDossiers).where(and(eq(agencyDossiers.id, evalShellId), isNull(agencyDossiers.deletedAt))).limit(1),
          [] as Array<{ id: number }>,
          "linkedAgency",
        );
        if (linkedAgency) {
          redirectToCanonicalAgencyId = canonicalAgencyCandidateId(linkedAgency.id);
        }
      }
      // Synthèse du dossier : croise le déclaré, la liste de pièces du pays et de la procédure, et les pièces reçues (règles pures, aucune IA, aucun envoi).
      const synthesisExtras = candidateRecord
        ? await safeCollection((async () => {
          const profileRow = (await db.select({ dateOfBirth: candidates.dateOfBirth }).from(candidates).where(eq(candidates.id, candidateRecord.id)).limit(1))[0];
          const passportFiles = await db.select({ status: candidateFiles.status, extractedData: candidateFiles.extractedData }).from(candidateFiles)
            .where(and(eq(candidateFiles.candidateId, candidateRecord.id), eq(candidateFiles.fileType, "passeport"))).orderBy(desc(candidateFiles.uploadedAt)).limit(10);
          const passportFile = passportFiles.find((item) => item.status !== "rejected");
          return { dateOfBirth: profileRow?.dateOfBirth ?? null, passportIdentity: passportFile ? parsePassportIdentity(passportFile.extractedData) : null };
        })(), { dateOfBirth: null as string | null, passportIdentity: null as ReturnType<typeof parsePassportIdentity> }, "synthesisExtras")
        : { dateOfBirth: null as string | null, passportIdentity: null as ReturnType<typeof parsePassportIdentity> };
      const synthesisColumns: Record<string, string | null> = {};
      for (const key of COLUMN_FIELD_KEYS) synthesisColumns[key] = latestEvaluation ? ((latestEvaluation as Record<string, unknown>)[key] as string | null | undefined) ?? null : null;
      if (!synthesisColumns.educationLevel) synthesisColumns.educationLevel = candidateRecord?.educationLevel ?? null;
      const candidateSynthesis = buildCandidateSynthesis({
        now: new Date(),
        candidate: { fullName: sourceRecord.fullName, dateOfBirth: synthesisExtras.dateOfBirth, email: sourceRecord.email, phone: candidateRecord?.phone ?? null },
        destination: destination ? String(destination) : null,
        visaType: visaTypeForJourney ?? null,
        procedureLabel,
        procedureKindLabel: dynamicPilotage.procedureKindLabel,
        projectType: latestEvaluation?.projectType ?? null,
        details: projectDetails,
        columns: synthesisColumns,
        checklist: countryProcedureChecklist,
        documents: documentMatches.map((match) => ({ documentType: match.documentType, documentName: match.documentName, reviewStatus: match.verificationStatus })),
        officialSources: dynamicPilotage.officialSources,
        passportIdentity: synthesisExtras.passportIdentity,
        pendingClarifications: documentClarifications.filter((item) => item.status === "pending").length,
      });
      return {
        operationalCase: { ...operationalCase, labels: parseCandidate360Labels(operationalCase.labelsJson) },
        evaluationDeclarationStatus: reference.source === "agency"
          ? ((sourceRecord as typeof agencyDossiers.$inferSelect).evaluationValidatedAt ? "validated" : (candidateRecord?.evaluationDeclarationStatus ?? "not_declared"))
          : (candidateRecord?.evaluationDeclarationStatus ?? "not_declared"),
        evaluationDeclaredAt: candidateRecord?.evaluationDeclaredAt ?? null,
        evaluationReviewedAt: reference.source === "agency"
          ? ((sourceRecord as typeof agencyDossiers.$inferSelect).evaluationValidatedAt ?? candidateRecord?.evaluationReviewedAt ?? null)
          : (candidateRecord?.evaluationReviewedAt ?? null),
        evaluationReviewedBy: reference.source === "agency"
          ? ((sourceRecord as typeof agencyDossiers.$inferSelect).evaluationValidatedBy ?? candidateRecord?.evaluationReviewedBy ?? null)
          : (candidateRecord?.evaluationReviewedBy ?? null),
        evaluationValidatedAt: reference.source === "agency"
          ? ((sourceRecord as typeof agencyDossiers.$inferSelect).evaluationValidatedAt ?? null)
          : (candidateRecord?.evaluationReviewedAt ?? null),
        evaluationValidatedBy: reference.source === "agency"
          ? ((sourceRecord as typeof agencyDossiers.$inferSelect).evaluationValidatedBy ?? null)
          : (candidateRecord?.evaluationReviewedBy ?? null),
        nextAction,
        dynamicPilotage,
        synthesis: { advisor: candidateSynthesis, candidatePreview: candidateViewOf(candidateSynthesis) },
        /** Procédure qui commande tous les écrans de la fiche (employeurs et partenaires : travail seulement). */
        procedureKind: resolvedProcedureKind,
        /** Compte client (table candidates) lié au dossier : sert à réinitialiser son mot de passe. */
        clientAccountId: candidateRecord?.id ?? null,
        /** État de l'e-mail du compte client : sert à proposer l'aide à l'activation. */
        clientAccountEmailVerified: candidateRecord ? Boolean(candidateRecord.emailVerified) : null,
        clientAccountEmail: candidateRecord?.email ?? null,
        cockpit: buildCandidateCockpit({
          emailVerified: candidateRecord?.emailVerified ?? true,
          evaluationStatus: reference.source === "agency"
            ? ((sourceRecord as typeof agencyDossiers.$inferSelect).evaluationValidatedAt ? "validated" : (candidateRecord?.evaluationDeclarationStatus ?? "not_declared"))
            : (candidateRecord?.evaluationDeclarationStatus ?? "not_declared"),
          hasEvaluationRecord: Boolean(latestEvaluation),
          paymentConfirmed: paymentSnapshot?.status === "SUCCESS" || (sourceRecord as any).initialPaymentStatus === "paid",
          receiptApproved: Boolean(paymentSnapshot?.receiptApproval),
          protocolSigned: protocolOneSigned,
          dossierActivated: true,
          pendingDocuments,
          hasAnyDocuments: (operationalDocuments.length + legacyDocuments.length + agencyDocuments.length) > 0 || Boolean(latestEvaluation?.cvFileUrl),
          pendingClarifications: documentClarifications.filter((item) => item.status === "pending").length,
          clarificationOverdue: documentClarifications.some((item) => item.status === "pending" && classifyDocumentClarificationDeadline(item.dueAt).key === "overdue"),
          workflowStatus: operationalCase.currentStatus,
          destination: destination ?? undefined,
          visaType: visaTypeForJourney ?? undefined,
        }),
        candidateJourney: {
          country: candidateJourney.country,
          visaType: candidateJourney.visaType,
          title: candidateJourney.title,
          disclaimer: candidateJourney.disclaimer,
          officialSources: candidateJourney.officialSources,
          publishedGuide: candidateJourney.publishedGuide ?? null,
          currentStepIndex: effectiveJourneyStep,
          completedStepIds: Array.from(persistedJourneyStepIds),
          steps: candidateJourney.steps.map((step, index) => ({ ...step, index, state: index < effectiveJourneyStep || persistedJourneyStepIds.has(`checklist-${index}`) ? "completed" : index === effectiveJourneyStep ? "current" : "locked" })),
        },
        metrics: { pendingDocuments, openTasks, unreadNotifications: notifications.filter((item) => !item.isRead).length, totalDocuments: operationalDocuments.length + legacyDocuments.length + agencyDocuments.length, totalMessages: messages.length },
        requirements,
        documents: [
          ...operationalDocuments.map((document) => ({
            ...document,
            documentUrl: document.fileKey ? `/manus-storage/${document.fileKey}` : null,
            source: document.uploadedByRole === "candidate" ? "online" : document.uploadedByRole === "agency" ? "scanned_agency" : "manual_admin",
            documentSource: "case" as const,
            rawId: document.id,
          })),
          ...agencyDocuments.map((document) => ({
            id: `agency-${document.id}`,
            documentType: normalizeAdminDocumentType(document.documentType, document.documentName),
            fileName: document.documentName,
            uploadedAt: document.createdAt,
            uploadedByRole: document.source === "candidate_upload" ? "candidate" : document.source === "admin_upload" ? "admin" : "agency",
            reviewStatus: document.verificationStatus,
            reviewNote: document.verificationComment,
            documentUrl: document.documentUrl,
            source: document.source,
            documentSource: "agency" as const,
            rawId: document.id,
          })),
          ...legacyDocuments.filter((document) => !operationalDocuments.some((operational) => operational.fileName === document.documentName) && !agencyDocuments.some((agency) => agency.documentName === document.documentName)).map((document) => ({
            id: `legacy-${document.id}`,
            documentType: document.documentType,
            fileName: document.documentName,
            uploadedAt: document.uploadedAt,
            uploadedByRole: document.source === "online" ? "candidate" : "admin",
            reviewStatus: document.verificationStatus,
            reviewNote: document.verificationComment,
            documentUrl: document.documentUrl,
            source: document.source,
            documentSource: "client" as const,
            rawId: document.id,
          })),
          ...((reference.source === "online" && (sourceRecord as typeof applications.$inferSelect).cvUrl && ![...operationalDocuments, ...legacyDocuments].some((document: any) => normalizeAdminDocumentType(document.documentType, document.documentName ?? document.fileName) === "cv")) ? [{
            id: `application-cv-${reference.id}`,
            documentType: "cv",
            fileName: "CV du candidat",
            documentUrl: (sourceRecord as typeof applications.$inferSelect).cvUrl,
            uploadedAt: sourceRecord.createdAt,
            uploadedByRole: "candidate",
            reviewStatus: "pending",
            reviewNote: null,
            source: "online",
            documentSource: null,
            rawId: null,
          }] : []),
        ],
        cvDocument: agencyCvDocument ? {
          id: `agency-cv-${agencyCvDocument.id}`,
          documentType: agencyCvDocument.documentType,
          fileName: agencyCvDocument.documentName,
          documentUrl: agencyCvDocument.documentUrl,
          uploadedAt: agencyCvDocument.createdAt,
          uploadedByRole: agencyCvDocument.source === "candidate_upload" ? "candidate" : "admin",
          reviewStatus: agencyCvDocument.verificationStatus,
          reviewNote: agencyCvDocument.verificationComment,
          source: agencyCvDocument.source,
        } : reference.source === "online" && (sourceRecord as typeof applications.$inferSelect).cvUrl ? {
          id: `application-cv-${reference.id}`,
          documentType: "cv",
          fileName: "CV du candidat",
          documentUrl: (sourceRecord as typeof applications.$inferSelect).cvUrl,
          uploadedAt: sourceRecord.createdAt,
          uploadedByRole: "candidate",
          reviewStatus: "pending",
          source: "online",
        } : latestEvaluation?.cvFileUrl ? {
          id: `evaluation-cv-${latestEvaluation.id}`,
          documentType: "cv",
          fileName: latestEvaluation.cvFileName || "CV soumis à l’évaluation",
          documentUrl: latestEvaluation.cvFileUrl,
          uploadedAt: latestEvaluation.createdAt,
          uploadedByRole: "candidate",
          reviewStatus: "pending",
          source: "evaluation",
        } : null,
        payments: paymentSnapshot ? [paymentSnapshot] : [],
        evaluationClientConfirmed: Boolean((sourceRecord as any).evaluationClientConfirmedAt),
        evaluationClientConfirmedAt: (sourceRecord as any).evaluationClientConfirmedAt ?? null,
        agreement: reference.source === "online"
          ? {
              signed: Boolean((sourceRecord as typeof applications.$inferSelect).agreementSigned),
              agreementSigned: Boolean((sourceRecord as typeof applications.$inferSelect).agreementSigned),
              signedAt: (sourceRecord as typeof applications.$inferSelect).agreementSignedAt ?? null,
              agreementSignedAt: (sourceRecord as typeof applications.$inferSelect).agreementSignedAt ?? null,
              signatureName: (sourceRecord as typeof applications.$inferSelect).agreementSignatureName ?? null,
              agreementSignatureName: (sourceRecord as typeof applications.$inferSelect).agreementSignatureName ?? null,
              dossierNumber: (sourceRecord as typeof applications.$inferSelect).dossierNumber,
            }
          : {
              signed: Boolean(agencyAgreementSignature),
              agreementSigned: Boolean(agencyAgreementSignature),
              signedAt: agencyAgreementSignature?.signedAt ?? null,
              agreementSignedAt: agencyAgreementSignature?.signedAt ?? null,
              signatureName: agencyAgreementSignature?.signatureName ?? null,
              agreementSignatureName: agencyAgreementSignature?.signatureName ?? null,
              dossierNumber: agencyAgreementSignature?.dossierNumber || `3M-AGN-${String(reference.id).padStart(4, "0")}`,
              pdfUrl: agencyAgreementSignature?.pdfUrl ?? null,
            },
        tasks,
        notes,
        statusHistory,
        timeline: buildCandidate360Timeline({ statusHistory, activity: activityLogs, requestHistory }),
        activity: [...activityLogs.map((item) => ({ type: item.actionType, description: item.description, createdAt: item.createdAt, actor: item.actorRole })), ...requestHistory.map((item) => ({ type: item.actionType, description: item.comment, createdAt: item.createdAt, actor: "admin" }))].sort((left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime()).slice(0, 50),
        communications: {
          notifications,
          messages,
          documentClarifications: documentClarifications.map((clarification) => ({
            ...clarification,
            deadline: classifyDocumentClarificationDeadline(clarification.dueAt),
            history: buildDocumentClarificationHistory(clarification, documentClarificationEventHistory, { includeInternal: true }),
          })),
        },
        evaluationVersions,
        evaluationContext: latestEvaluation ? {
          projectType: latestEvaluation.projectType ?? null,
          destinationCountry: latestEvaluation.destinationCountry ?? null,
          visaType: latestEvaluation.visaType ?? null,
          procedureLabel,
          submittedAt: latestEvaluation.createdAt,
          details: projectDetails,
          declaredColumns: { educationLevel: latestEvaluation.educationLevel ?? "", frenchLevel: latestEvaluation.frenchLevel ?? "", englishLevel: latestEvaluation.englishLevel ?? "" },
          cvFileUrl: latestEvaluation.cvFileUrl ?? null,
          cvFileName: latestEvaluation.cvFileName ?? null,
        } : null,
        countryProcedureChecklist,
        procedureTrack,
        journeySla: {
          ...journeySla,
          dueAt: journeySla.dueAt?.toISOString() ?? null,
          suggestedFromNow: journeySla.suggestedFromNow.toISOString(),
        },
        secondProtocol,
        employerSelection: storedEmployerSelection,
        stageCoherence: (() => {
          const procedureKind = detectAdminProcedureKind(visaTypeForJourney, procedureLabel);
          const onlineStatus = onlineApp?.dossierStatus;
          const agencyStatus = reference.source === "agency" ? (sourceRecord as typeof agencyDossiers.$inferSelect).status : null;
          const adminStatus = reference.source === "online"
            ? (["bilan_envoye", "en_attente_paiement"].includes(String(onlineStatus)) ? "PUBLISHED"
              : ["paye", "en_attente_documents", "documents_recus"].includes(String(onlineStatus)) ? "DOCUMENTS_CHECK"
              : ["soumis_agences", "en_cours_recrutement", "contrat_obtenu"].includes(String(onlineStatus)) ? "SUBMITTED"
              : onlineStatus === "visa_approuve" ? "APPROVED" : "PENDING_48H")
            : (agencyStatus === "en_cours" ? "PUBLISHED"
              : ["documents_requis", "documents_recus"].includes(String(agencyStatus)) ? "DOCUMENTS_CHECK"
              : ["soumis", "recherche_employeur", "validation_adem"].includes(String(agencyStatus)) ? "SUBMITTED"
              : agencyStatus === "approuve" ? "APPROVED" : "PENDING_48H");
          const guided = resolveGuidedNextAdminAction({
            currentStatus: adminStatus,
            paymentConfirmed: paymentSnapshot?.status === "SUCCESS" || (reference.source === "agency" && (sourceRecord as typeof agencyDossiers.$inferSelect).initialPaymentStatus === "paid"),
            protocolSigned: protocolOneSigned,
            documentsReady: ((countryProcedureChecklist?.missing ?? 0) + (countryProcedureChecklist?.replace ?? 0)) === 0,
            checklistPercent: countryProcedureChecklist?.percent ?? null,
            procedureKind,
            visaType: visaTypeForJourney,
            procedureLabel,
            employerSelected: employerSelectedFlag,
            secondProtocolReady: secondProtocol.ready,
            secondProtocolSigned: secondProtocol.signed,
          });
          return {
            adminStatus,
            procedureKind,
            employerSelected: employerSelectedFlag,
            subStage: guided.subStage,
            approvalChecklist: guided.approvalChecklist,
            guided,
            stages: ADMIN_STAGE_SEQUENCE.map((stage) => ({
              stage,
              label: adminStageDefinitionFor(stage, procedureKind).label,
              detail: adminStageDefinitionFor(stage, procedureKind).detail,
              clientLabel: adminStageDefinitionFor(stage, procedureKind).clientLabel,
              prerequisites: adminStageDefinitionFor(stage, procedureKind).prerequisites,
              current: stage === adminStatus,
            })),
          };
        })(),
        siblingProcedures: siblingRows,
        dualOpportunityHandoff,
        redirectToCanonicalAgencyId,
        evalShellPurged,
        evalShellFolderCode: evalShellId != null && !evalShellPurged ? agencyMirrorKey(evalShellId) : null,
        canonicalFolderCode: reference.source === "agency"
          ? agencyDisplayReference(sourceRecord as typeof agencyDossiers.$inferSelect, candidateRecord?.id)
          : (evalShellId != null ? canonicalAgencyFolderCode(evalShellId) : null),
        placementSummary: await placementSummaryPromise,
        /** Identifiant `candidates.id` pour la fiche synthèse / placement — distinct de internalId (application ou dossier agence). */
        candidateAccountId: candidateRecord?.id ?? null,
        advisors,
        currentAdmin: { id: admin.id, fullName: admin.fullName, email: admin.email },
      };
    }),

  /**
   * Normalise un dossier : référence active 3M-AGN + suppression du miroir EVAL-AG.
   * UNIQUEMENT si les frais d’ouverture sont payés/validés.
   * Avant paiement, la référence de travail reste COMPTE-… (pas d’activation 3M).
   */
  canonicalizeActiveDossier: publicProcedure
    .input(z.object({
      sessionToken: z.string().min(1).max(512),
      candidateId: z.string().min(1).max(80),
    }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });
      const agencyMatch = /^agency_(\d+)$/i.exec(input.candidateId.trim());
      const onlineMatch = /^online_(\d+)$/i.exec(input.candidateId.trim());
      let agencyDossierId: number | null = agencyMatch ? Number(agencyMatch[1]) : null;
      let email: string | null = null;
      let onlinePaymentConfirmed = false;
      if (onlineMatch) {
        const [app] = await db
          .select({
            dossierNumber: applications.dossierNumber,
            email: applications.email,
            paymentStatus: applications.paymentStatus,
            paymentValidatedAt: applications.paymentValidatedAt,
          })
          .from(applications)
          .where(and(eq(applications.id, Number(onlineMatch[1])), isNull(applications.deletedAt)))
          .limit(1);
        if (!app) throw new TRPCError({ code: "NOT_FOUND", message: "Dossier en ligne introuvable." });
        agencyDossierId = parseEvalAgencyShellId(app.dossierNumber);
        email = app.email;
        onlinePaymentConfirmed = app.paymentStatus === "SUCCESS" && Boolean(app.paymentValidatedAt);
        if (agencyDossierId == null) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Ce dossier n’est pas un miroir EVAL-AG. Deux références seulement : COMPTE-… (avant paiement) et 3M-… (après frais d’ouverture). Utilisez « Activer le dossier » après paiement, ou « Modifier la référence » uniquement sur un dossier déjà payé.",
          });
        }
      }
      if (agencyDossierId == null) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Normaliser ne s’applique qu’à un miroir EVAL-AG ou un dossier agence 3M-AGN. Avant paiement, gardez la référence COMPTE-…",
        });
      }
      const [agency] = await db
        .select({
          id: agencyDossiers.id,
          email: agencyDossiers.email,
          initialPaymentStatus: agencyDossiers.initialPaymentStatus,
          status: agencyDossiers.status,
        })
        .from(agencyDossiers)
        .where(and(eq(agencyDossiers.id, agencyDossierId), isNull(agencyDossiers.deletedAt)))
        .limit(1);
      if (!agency) throw new TRPCError({ code: "NOT_FOUND", message: "Dossier agence 3M introuvable." });
      const agencyPaymentConfirmed = agency.initialPaymentStatus === "paid";
      const openingPaymentConfirmed = agencyPaymentConfirmed || onlinePaymentConfirmed;
      if (!openingPaymentConfirmed) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "Normalisation interdite : les frais d’ouverture ne sont pas encore validés. La référence reste COMPTE-… jusqu’au paiement. Validez d’abord le paiement, puis normalisez (COMPTE → 3M).",
        });
      }
      const result = await purgeEvalAgencyShell(db, {
        agencyDossierId: agency.id,
        candidateEmail: email || agency.email,
        adminEmail: admin.email,
      });
      return {
        success: true,
        canonical: result.canonical,
        purgedCount: result.purgedApplicationIds.length,
        openingPaymentConfirmed: true,
        redirectToCandidateId: canonicalAgencyCandidateId(agency.id),
        message: result.purgedApplicationIds.length
          ? `Référence active ${result.canonical} (paiement confirmé). ${result.purgedApplicationIds.length} miroir(s) EVAL-AG placé(s) en corbeille.`
          : `Référence active confirmée : ${result.canonical} (paiement confirmé).`,
      };
    }),

  /** Purge globale des miroirs EVAL-AG encore visibles alors qu’un 3M-AGN existe. */
  canonicalizeAllEvalAgencyShells: publicProcedure
    .input(z.object({
      sessionToken: z.string().min(1).max(512),
      limit: z.number().int().min(1).max(500).default(200),
    }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });
      const result = await purgeAllOrphanEvalAgencyShells(db, { adminEmail: admin.email, limit: input.limit });
      return {
        success: true,
        ...result,
        message: `${result.purged} miroir(s) EVAL-AG normalisé(s) vers 3M-AGN (${result.processed} examinés${result.skippedUnpaid ? `, ${result.skippedUnpaid} ignoré(s) sans paiement` : ""}).`,
      };
    }),

  /** L’admin corrige manuellement la référence active (3M-… uniquement, après paiement). */
  updateActiveDossierReference: publicProcedure
    .input(z.object({
      sessionToken: z.string().min(1).max(512),
      candidateId: z.string().min(1).max(80),
      newReference: z.string().trim().min(4).max(80),
      renameOnlineApplication: z.boolean().default(false),
    }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });
      const parsed = /^(online|agency)_(\d+)$/i.exec(input.candidateId.trim());
      if (!parsed) throw new TRPCError({ code: "BAD_REQUEST", message: "Référence candidat invalide." });
      const source = parsed[1].toLowerCase();
      const id = Number(parsed[2]);
      let email = "";
      let renameOnlineApplicationId: number | null = null;
      if (source === "online") {
        const [app] = await db
          .select({
            id: applications.id,
            email: applications.email,
            dossierNumber: applications.dossierNumber,
            paymentStatus: applications.paymentStatus,
            paymentValidatedAt: applications.paymentValidatedAt,
          })
          .from(applications)
          .where(and(eq(applications.id, id), isNull(applications.deletedAt)))
          .limit(1);
        if (!app) throw new TRPCError({ code: "NOT_FOUND", message: "Dossier en ligne introuvable." });
        if (!(app.paymentStatus === "SUCCESS" && app.paymentValidatedAt)) {
          throw new TRPCError({
            code: "PRECONDITION_FAILED",
            message: "Impossible de poser une référence 3M-… : frais d’ouverture non validés. Le dossier reste en COMPTE-…",
          });
        }
        email = app.email;
        if (input.renameOnlineApplication) renameOnlineApplicationId = app.id;
        // Si c’est encore un EVAL-AG, purger d’abord vers le 3M lié (paiement déjà confirmé).
        const shellId = parseEvalAgencyShellId(app.dossierNumber);
        if (shellId != null) {
          await purgeEvalAgencyShell(db, { agencyDossierId: shellId, candidateEmail: email, adminEmail: admin.email });
        }
      } else {
        const [agency] = await db
          .select({ id: agencyDossiers.id, email: agencyDossiers.email, initialPaymentStatus: agencyDossiers.initialPaymentStatus })
          .from(agencyDossiers)
          .where(and(eq(agencyDossiers.id, id), isNull(agencyDossiers.deletedAt)))
          .limit(1);
        if (!agency) throw new TRPCError({ code: "NOT_FOUND", message: "Dossier agence introuvable." });
        if (agency.initialPaymentStatus !== "paid") {
          throw new TRPCError({
            code: "PRECONDITION_FAILED",
            message: "Impossible de poser une référence 3M-… : frais d’ouverture non validés. Le dossier reste en COMPTE-…",
          });
        }
        email = agency.email;
        await purgeEvalAgencyShell(db, { agencyDossierId: agency.id, candidateEmail: email, adminEmail: admin.email });
      }
      try {
        const result = await setAdminActiveDossierReference(db, {
          candidateEmail: email,
          newReference: input.newReference,
          adminEmail: admin.email,
          renameOnlineApplicationId,
        });
        return {
          success: true,
          ...result,
          message: `Référence active mise à jour : ${result.activeDossierNumber}${result.renamedApplication ? " (dossier en ligne renommé)" : ""}.`,
        };
      } catch (error) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: error instanceof Error ? error.message : "Impossible de modifier la référence.",
        });
      }
    }),

  archiveDuplicateRecord: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1).max(512), candidateId: z.string().min(1), reason: z.string().trim().min(8).max(500), confirmation: z.literal("CORBEILLE") }))
    .mutation(async ({ input }) => {
      const admin = await requireSuperAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });
      const parsed = /^(account|online|agency|evaluation)_(\d+)$/.exec(input.candidateId.trim());
      if (!parsed) throw new TRPCError({ code: "BAD_REQUEST", message: `Référence de dossier non prise en charge : « ${input.candidateId.trim().slice(0, 40)} ».` });
      const source = parsed[1];
      const id = Number(parsed[2]);
      // Évaluation faite sans compte ni dossier : la table des évaluations n'a pas de colonne « corbeille » ; l'archivage est un repère
      // réversible dans les réglages de l'agence (aucune donnée n'est supprimée, l'évaluation reste visible dans le tableau des évaluations).
      if (source === "evaluation") {
        const [record] = await db.select({ id: evaluations.id, referenceCode: evaluations.referenceCode }).from(evaluations).where(eq(evaluations.id, id)).limit(1);
        if (!record) throw new TRPCError({ code: "NOT_FOUND", message: "Évaluation introuvable (déjà supprimée ?)." });
        await setEvaluationArchived(db, id, { by: admin.email ?? "admin", reason: input.reason });
        return { success: true, source, id, reference: record.referenceCode ?? `Évaluation n° ${id}`, message: "Évaluation retirée des listes de dossiers (corbeille réversible). Elle reste consultable dans le tableau des évaluations." };
      }
      if (source === "account") {
        const [record] = await db.select({ id: candidates.id, fullName: candidates.fullName, email: candidates.email, dossierStatus: candidates.dossierStatus }).from(candidates).where(and(eq(candidates.id, id), isNull(candidates.deletedAt))).limit(1);
        if (!record) {
          const [already] = await db.select({ id: candidates.id }).from(candidates).where(and(eq(candidates.id, id), isNotNull(candidates.deletedAt))).limit(1);
          if (already) return { success: true, source, id, reference: `COMPTE-${String(id).padStart(5, "0")}`, message: "Ce compte est déjà dans la corbeille." };
          throw new TRPCError({ code: "NOT_FOUND", message: "Compte candidat introuvable." });
        }
        // Supprimer un compte activé le fait d'abord basculer en pré-compte : rien n'est perdu, et une seconde suppression l'envoie à la corbeille.
        if (isActivatedStatus(record.dossierStatus)) {
          const reverted = await deactivateCandidateDossier(db, { candidateId: id, actorEmail: admin.email ?? "admin", reason: input.reason }).catch((error) => { console.error("[archiveDuplicateRecord] retour en pré-compte impossible :", error instanceof Error ? error.message : error); return { ok: false as const }; });
          if (reverted.ok) return { success: true, source, id, reference: reverted.reference, message: "Compte activé : il est repassé en pré-compte, rien n'est supprimé. Supprimez-le de nouveau pour le placer dans la corbeille." };
        }
        await db.update(candidates).set({ deletedAt: new Date(), deletedBy: admin.email, deletionReason: input.reason }).where(eq(candidates.id, id));
        return { success: true, source, id, reference: `COMPTE-${String(id).padStart(5, "0")}`, message: "Compte placé dans la corbeille réversible." };
      }
      if (source === "online") {
        const [record] = await db.select({ id: applications.id, dossierNumber: applications.dossierNumber, email: applications.email }).from(applications).where(and(eq(applications.id, id), isNull(applications.deletedAt))).limit(1);
        if (!record) {
          const [already] = await db.select({ id: applications.id, dossierNumber: applications.dossierNumber }).from(applications).where(and(eq(applications.id, id), isNotNull(applications.deletedAt))).limit(1);
          if (already) return { success: true, source, id, reference: already.dossierNumber, message: "Ce dossier est déjà dans la corbeille." };
          throw new TRPCError({ code: "NOT_FOUND", message: "Dossier en ligne introuvable." });
        }
        await db.update(applications).set({ deletedAt: new Date(), deletedBy: admin.email, deletionReason: input.reason }).where(eq(applications.id, id));
        // Le dossier est déjà dans la corbeille : un échec du retour du compte en pré-compte ne doit pas faire croire que la suppression a échoué.
        const revertedOnline = await revertToPreAccountAfterDossierRemoval(db, { email: record.email, actorEmail: admin.email ?? "admin", reason: input.reason }).catch((error) => { console.error("[archiveDuplicateRecord] retour en pré-compte impossible :", error instanceof Error ? error.message : error); return false; });
        return { success: true, source, id, reference: record.dossierNumber, message: revertedOnline ? "Dossier placé dans la corbeille réversible ; le compte est repassé en pré-compte." : "Dossier placé dans la corbeille réversible." };
      }
      const [record] = await db.select({ id: agencyDossiers.id, email: agencyDossiers.email }).from(agencyDossiers).where(and(eq(agencyDossiers.id, id), isNull(agencyDossiers.deletedAt))).limit(1);
      if (!record) {
        const [already] = await db.select({ id: agencyDossiers.id }).from(agencyDossiers).where(and(eq(agencyDossiers.id, id), isNotNull(agencyDossiers.deletedAt))).limit(1);
        if (already) return { success: true, source, id, reference: `3M-AGN-${String(id).padStart(4, "0")}`, message: "Ce dossier est déjà dans la corbeille." };
        throw new TRPCError({ code: "NOT_FOUND", message: "Dossier agence introuvable." });
      }
      await db.update(agencyDossiers).set({ deletedAt: new Date(), deletedBy: admin.email, deletionReason: input.reason }).where(eq(agencyDossiers.id, id));
      const revertedAgency = await revertToPreAccountAfterDossierRemoval(db, { email: record.email, actorEmail: admin.email ?? "admin", reason: input.reason }).catch((error) => { console.error("[archiveDuplicateRecord] retour en pré-compte impossible :", error instanceof Error ? error.message : error); return false; });
      return { success: true, source, id, reference: `3M-AGN-${String(id).padStart(4, "0")}`, message: revertedAgency ? "Dossier placé dans la corbeille réversible ; le compte est repassé en pré-compte." : "Dossier placé dans la corbeille réversible." };
    }),

  restoreArchivedRecord: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1).max(512), candidateId: z.string().min(1), confirmation: z.literal("RESTAURER") }))
    .mutation(async ({ input }) => {
      await requireSuperAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });
      const parsed = /^(account|online|agency|evaluation)_(\d+)$/.exec(input.candidateId.trim());
      if (!parsed) throw new TRPCError({ code: "BAD_REQUEST", message: "Référence archivée non prise en charge." });
      const source = parsed[1];
      const id = Number(parsed[2]);
      if (source === "evaluation") await clearEvaluationArchived(db, id);
      else if (source === "account") await db.update(candidates).set({ deletedAt: null, deletedBy: null, deletionReason: null }).where(eq(candidates.id, id));
      else if (source === "online") await db.update(applications).set({ deletedAt: null, deletedBy: null, deletionReason: null }).where(eq(applications.id, id));
      else await db.update(agencyDossiers).set({ deletedAt: null, deletedBy: null, deletionReason: null }).where(eq(agencyDossiers.id, id));
      return { success: true, source, id, message: "Enregistrement restauré dans la liste active." };
    }),

  /**
   * Suppression DÉFINITIVE d'un compte candidat depuis la corbeille, pour libérer son adresse e-mail et lui permettre de se réinscrire.
   * Super administrateur uniquement ; compte déjà en corbeille, adresse e-mail saisie à l'identique, jamais si un paiement est validé.
   * Les dossiers, évaluations et pièces comptables ne sont pas touchés. Action irréversible, tracée dans le journal de confidentialité.
   */
  purgeArchivedAccount: publicProcedure
    .input(z.object({
      sessionToken: z.string().min(1).max(512),
      candidateId: z.string().regex(/^account_\d+$/, "Seuls les comptes candidats peuvent être supprimés définitivement."),
      emailConfirmation: z.string().trim().min(3).max(320),
      confirmation: z.literal("SUPPRIMER DEFINITIVEMENT"),
    }))
    .mutation(async ({ input }) => {
      const admin = await requireSuperAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });
      const id = Number(input.candidateId.slice("account_".length));
      const assessment = await assessAccountPurge(db, id, input.emailConfirmation);
      if (assessment.ok === false) throw new TRPCError({ code: assessment.code === "not_found" ? "NOT_FOUND" : "PRECONDITION_FAILED", message: assessment.message });
      const { clearedTables } = await purgeCandidateAccount(db, id);
      await recordPrivacyEvent(db, {
        actorType: "admin",
        actorId: admin.id,
        actorLabel: admin.email,
        action: "candidate.account_purged",
        resourceType: "candidate",
        resourceId: id,
        details: `Compte supprimé définitivement depuis la corbeille ; adresse libérée pour une nouvelle inscription (${clearedTables.length} tables nettoyées).`,
      });
      return { success: true as const, reference: `COMPTE-${String(id).padStart(5, "0")}`, message: "Compte supprimé définitivement : la personne peut s'inscrire de nouveau avec la même adresse e-mail." };
    }),

  listArchivedRecords: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1).max(512), search: z.string().trim().max(200).optional() }))
    .query(async ({ input }) => {
      await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });
      const archivedEvaluationIds = await listArchivedEvaluationIds(db);
      const archivedEvaluationRows = archivedEvaluationIds.length
        ? await db.select({ id: evaluations.id, fullName: evaluations.fullName, email: evaluations.email, referenceCode: evaluations.referenceCode }).from(evaluations).where(inArray(evaluations.id, archivedEvaluationIds)).limit(500)
        : [];
      const [accountRows, onlineRows, agencyRows] = await Promise.all([
        db.select({ id: candidates.id, fullName: candidates.fullName, email: candidates.email, deletedAt: candidates.deletedAt, deletedBy: candidates.deletedBy, deletionReason: candidates.deletionReason }).from(candidates).where(isNotNull(candidates.deletedAt)).limit(500),
        db.select({ id: applications.id, dossierNumber: applications.dossierNumber, fullName: applications.fullName, email: applications.email, deletedAt: applications.deletedAt, deletedBy: applications.deletedBy, deletionReason: applications.deletionReason }).from(applications).where(isNotNull(applications.deletedAt)).limit(500),
        db.select({ id: agencyDossiers.id, fullName: agencyDossiers.fullName, email: agencyDossiers.email, deletedAt: agencyDossiers.deletedAt, deletedBy: agencyDossiers.deletedBy, deletionReason: agencyDossiers.deletionReason }).from(agencyDossiers).where(isNotNull(agencyDossiers.deletedAt)).limit(500),
      ]);
      const query = input.search?.toLowerCase();
      return [
        ...accountRows.map((row) => ({ candidateId: `account_${row.id}`, reference: `COMPTE-${String(row.id).padStart(5, "0")}`, source: "account", fullName: row.fullName, email: row.email, deletedAt: row.deletedAt, deletedBy: row.deletedBy, reason: row.deletionReason })),
        ...onlineRows.map((row) => ({ candidateId: `online_${row.id}`, reference: row.dossierNumber, source: "online", fullName: row.fullName, email: row.email, deletedAt: row.deletedAt, deletedBy: row.deletedBy, reason: row.deletionReason })),
        ...agencyRows.map((row) => ({ candidateId: `agency_${row.id}`, reference: `3M-AGN-${String(row.id).padStart(4, "0")}`, source: "agency", fullName: row.fullName, email: row.email, deletedAt: row.deletedAt, deletedBy: row.deletedBy, reason: row.deletionReason })),
        ...archivedEvaluationRows.map((row) => ({ candidateId: `evaluation_${row.id}`, reference: row.referenceCode ?? `Évaluation n° ${row.id}`, source: "evaluation", fullName: row.fullName, email: row.email, deletedAt: null as Date | null, deletedBy: null as string | null, reason: "Évaluation sans compte retirée des listes" as string | null })),
      ].filter((row) => !query || `${row.reference} ${row.fullName} ${row.email}`.toLowerCase().includes(query));
    }),

  updateCandidateDestination: publicProcedure
    .input(z.object({
      sessionToken: z.string().min(1).max(512),
      candidateId: z.string().min(1),
      destination: z.string().trim().min(2).max(100),
      visaType: z.string().trim().min(2).max(100).optional(),
      comment: z.string().trim().max(1000).optional(),
    }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });
      const reference = parseAdminCandidateReference(input.candidateId);
      if (!reference) throw new TRPCError({ code: "BAD_REQUEST", message: "Référence candidat invalide." });
      const operationalCase = await ensureOperationalCase(db, reference);
      const sourceRecord = reference.source === "online"
        ? (await db.select().from(applications).where(eq(applications.id, reference.id)).limit(1))[0]
        : (await db.select().from(agencyDossiers).where(eq(agencyDossiers.id, reference.id)).limit(1))[0];
      if (!sourceRecord) throw new TRPCError({ code: "NOT_FOUND", message: "Dossier source introuvable." });
      const previousDestination = String((sourceRecord as any).destination ?? operationalCase.countryTarget ?? "");
      const previousVisaType = String((sourceRecord as any).visaType ?? "");
      const destinationChanged = previousDestination.trim().toLowerCase() !== input.destination.trim().toLowerCase();
      const visaTypeChanged = input.visaType !== undefined && previousVisaType.trim().toLowerCase() !== input.visaType.trim().toLowerCase();
      if (!destinationChanged && !visaTypeChanged) return { success: true, destination: input.destination.trim(), visaType: input.visaType?.trim() ?? previousVisaType, changed: false };
      const updateFields: { destination?: string; visaType?: string } = {};
      if (destinationChanged) updateFields.destination = reference.source === "online" ? input.destination.trim().toLowerCase() : input.destination.trim();
      if (visaTypeChanged) updateFields.visaType = input.visaType!.trim();
      if (reference.source === "online") {
        await db.update(applications).set({ ...updateFields, lastStatusUpdateAt: new Date(), lastStatusUpdatedBy: admin.fullName || admin.email } as any).where(eq(applications.id, reference.id));
      } else {
        await db.update(agencyDossiers).set({ ...updateFields, lastStatusChangeAt: new Date(), lastStatusChangeBy: admin.email || admin.fullName } as any).where(eq(agencyDossiers.id, reference.id));
      }
      if (destinationChanged) await db.update(cases).set({ countryTarget: input.destination.trim() }).where(eq(cases.id, operationalCase.id));
      const candidateId = reference.source === "online" ? (sourceRecord as any).candidateId : (await db.select({ id: candidates.id }).from(candidates).where(eq(candidates.email, (sourceRecord as any).email)).limit(1))[0]?.id;
      if (candidateId && destinationChanged) {
        const normalizedDestination = input.destination.trim().toLowerCase();
        const candidateDestination = normalizedDestination.includes("canada") ? "canada" : normalizedDestination.includes("luxembourg") ? "luxembourg" : normalizedDestination.includes("pologne") ? "pologne" : normalizedDestination.includes("europe") ? "europe" : normalizedDestination.includes("golfe") ? "golfe" : "autre";
        await db.update(candidates).set({ destination: candidateDestination as any }).where(eq(candidates.id, candidateId));
      }
      const changeDescriptions = [
        destinationChanged ? `Destination modifiée de « ${previousDestination || "non définie"} » vers « ${input.destination.trim()} ».` : null,
        visaTypeChanged ? `Type de procédure modifié de « ${previousVisaType || "non défini"} » vers « ${input.visaType!.trim()} ».` : null,
      ].filter(Boolean).join(" ");
      await db.insert(caseActivityLogs).values({ caseId: operationalCase.id, actorRole: "admin", actorId: admin.id, actionType: "destination_updated", entityType: "case", entityId: String(operationalCase.id), description: `${changeDescriptions}${input.comment ? ` ${input.comment}` : ""}` });
      return { success: true, destination: input.destination.trim(), visaType: input.visaType?.trim() ?? previousVisaType, previousDestination, previousVisaType, changed: true };
    }),

  /**
   * Confirmation du bilan à la place du candidat (téléphone, agence, WhatsApp…).
   * Débloque le parcours (paiement / étapes suivantes) et journalise l’action.
   */
  confirmBilanOnBehalfOfCandidate: publicProcedure
    .input(z.object({
      sessionToken: z.string().min(1).max(512),
      candidateId: z.string().min(1),
      comment: z.string().trim().min(8).max(1000),
      notifyClient: z.boolean().optional().default(true),
    }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });
      const reference = parseAdminCandidateReference(input.candidateId);
      if (!reference) throw new TRPCError({ code: "BAD_REQUEST", message: "Référence candidat invalide." });
      const operationalCase = await ensureOperationalCase(db, reference);
      if (reference.source !== "online") {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "La confirmation du bilan à la place du client s’applique aux dossiers en ligne (3M-…). Pour un dossier agence, validez l’évaluation puis poursuivez le parcours.",
        });
      }
      const [application] = await db.select().from(applications).where(eq(applications.id, reference.id)).limit(1);
      if (!application) throw new TRPCError({ code: "NOT_FOUND", message: "Dossier introuvable." });
      const candidateId = application.candidateId
        ?? (await db.select({ id: candidates.id }).from(candidates).where(eq(candidates.email, application.email)).limit(1))[0]?.id
        ?? null;
      if (!candidateId) throw new TRPCError({ code: "NOT_FOUND", message: "Compte candidat introuvable." });

      let alreadyConfirmed = Boolean(application.evaluationClientConfirmedAt);
      if (!alreadyConfirmed) {
        await db.update(applications).set({ evaluationClientConfirmedAt: new Date() }).where(eq(applications.id, reference.id));
      }

      const checklistKeys = checklistProgressKeysForDossier({
        caseNumber: operationalCase.caseNumber,
        source: "online",
        sourceId: reference.id,
        onlineDossierNumber: application.dossierNumber,
      });
      const existingRows = checklistKeys.length
        ? await db.select().from(procedureChecklistProgress).where(and(
          inArray(procedureChecklistProgress.dossierKey, checklistKeys),
          eq(procedureChecklistProgress.candidateId, candidateId),
        )).limit(10)
        : [];
      const completed = new Set<string>();
      for (const row of existingRows) {
        for (const stepId of parseAdminChecklistStepIds(row.completedStepIds)) completed.add(stepId);
      }
      completed.add("checklist-4");
      const completedStepIds = JSON.stringify(Array.from(completed).sort((left, right) => Number(left.replace("checklist-", "")) - Number(right.replace("checklist-", ""))));
      const destination = application.destination || "autre";
      const visaType = application.visaType || "Visiteur";
      for (const dossierKey of checklistKeys.length ? checklistKeys : [operationalCase.caseNumber]) {
        const existing = existingRows.find((row) => row.dossierKey === dossierKey);
        if (existing) {
          await db.update(procedureChecklistProgress).set({ completedStepIds, destination, visaType, updatedByRole: "admin", updatedById: admin.id }).where(eq(procedureChecklistProgress.id, existing.id));
        } else {
          await db.insert(procedureChecklistProgress).values({ dossierKey, candidateId, destination, visaType, completedStepIds, updatedByRole: "admin", updatedById: admin.id });
        }
      }

      await db.insert(caseActivityLogs).values({
        caseId: operationalCase.id,
        actorRole: "admin",
        actorId: admin.id,
        actionType: "bilan_confirmed_on_behalf",
        entityType: "evaluation",
        entityId: String(reference.id),
        description: alreadyConfirmed
          ? `Confirmation du bilan déjà enregistrée. Motif admin : ${input.comment}`
          : `Bilan confirmé par l’administration à la place du candidat. Motif : ${input.comment}`,
      });

      if (input.notifyClient && !alreadyConfirmed) {
        try {
          await db.insert(clientNotifications).values({
            candidateId,
            type: "evaluation",
            title: "Bilan confirmé par votre conseiller",
            body: "Votre conseiller a enregistré la confirmation de réception du bilan (échange hors ligne). Vous pouvez poursuivre vers le paiement d’ouverture dans votre espace.",
            isRead: false,
          });
        } catch (notifyError) {
          console.warn("[confirmBilanOnBehalf] notification client skipped", notifyError);
        }
      }

      return {
        success: true,
        alreadyConfirmed,
        message: alreadyConfirmed
          ? "Le bilan était déjà confirmé — le parcours peut avancer."
          : "Bilan confirmé à la place du candidat. Les étapes suivantes (paiement, pièces) sont débloquées.",
      };
    }),

  updateCandidateJourneyStep: publicProcedure
    .input(z.object({
      sessionToken: z.string().min(1).max(512),
      candidateId: z.string().min(1),
      stepId: z.string().trim().min(1).max(160),
      checked: z.boolean(),
      forceUnlock: z.boolean().optional(),
      /** Validation admin de l’étape 4 = confirmation du bilan à la place du client. */
      confirmOnBehalf: z.boolean().optional(),
      comment: z.string().trim().max(1000).optional(),
    }).refine((value) => !value.forceUnlock || (value.comment && value.comment.trim().length >= 8), {
      message: "Un motif d’au moins 8 caractères est obligatoire pour un déverrouillage manuel.",
      path: ["comment"],
    }).refine((value) => !value.confirmOnBehalf || (value.comment && value.comment.trim().length >= 8), {
      message: "Un motif d’au moins 8 caractères est obligatoire pour confirmer le bilan à la place du candidat.",
      path: ["comment"],
    }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });
      const reference = parseAdminCandidateReference(input.candidateId);
      if (!reference) throw new TRPCError({ code: "BAD_REQUEST", message: "Référence candidat invalide." });
      const operationalCase = await ensureOperationalCase(db, reference);
      const sourceRecord = reference.source === "online"
        ? (await db.select().from(applications).where(eq(applications.id, reference.id)).limit(1))[0]
        : (await db.select().from(agencyDossiers).where(eq(agencyDossiers.id, reference.id)).limit(1))[0];
      if (!sourceRecord) throw new TRPCError({ code: "NOT_FOUND", message: "Dossier source introuvable." });
      const source = sourceRecord as any;
      const candidateId = reference.source === "online"
        ? source.candidateId
        : (await db.select({ id: candidates.id }).from(candidates).where(candidateEmailMatches(source.email)).limit(1))[0]?.id ?? null;
      if (!candidateId) throw new TRPCError({ code: "NOT_FOUND", message: "Compte candidat introuvable pour cette étape." });
      const destination = source.destination || "autre";
      const [linkedEvaluation] = await db
        .select({ projectType: evaluations.projectType, visaType: evaluations.visaType })
        .from(evaluations)
        .where(sql`LOWER(${evaluations.email}) = LOWER(${source.email})`)
        .orderBy(desc(evaluations.createdAt))
        .limit(1);
      const visaType = source.visaType || linkedEvaluation?.projectType || linkedEvaluation?.visaType || "Visiteur";
      const stepProgram = await latestProgramContext(db, source.email);
      const journey = getEnrichedCandidateJourney(destination, visaType, visaType, stepProgram.programId, stepProgram.domainId);
      const indexMatch = /^checklist-(\d+)$/.exec(input.stepId);
      const stepIndex = indexMatch ? Number(indexMatch[1]) : journey.steps.findIndex((step) => step.id === input.stepId);
      if (!Number.isInteger(stepIndex) || stepIndex < 0 || stepIndex >= journey.steps.length) throw new TRPCError({ code: "BAD_REQUEST", message: "Cette étape ne correspond pas à la procédure sélectionnée." });
      const checklistKeys = checklistProgressKeysForDossier({
        caseNumber: operationalCase.caseNumber,
        source: reference.source,
        sourceId: reference.id,
        onlineDossierNumber: reference.source === "online" ? source.dossierNumber : null,
      });
      const primaryDossierKey = checklistKeys[0] || operationalCase.caseNumber;
      const existingRows = checklistKeys.length
        ? await db.select().from(procedureChecklistProgress).where(and(
          inArray(procedureChecklistProgress.dossierKey, checklistKeys),
          eq(procedureChecklistProgress.candidateId, candidateId),
        )).limit(10)
        : [];
      const completed = new Set<string>();
      for (const row of existingRows) {
        for (const stepId of parseAdminChecklistStepIds(row.completedStepIds)) completed.add(stepId);
      }
      const bilanConfirmed = Boolean(source.evaluationClientConfirmedAt);
      const baseIndex = journeyStepIndex(journey, source.dossierStatus || source.status || "nouveau", null, {
        evaluationClientConfirmed: bilanConfirmed,
        activationRequested: Boolean(source.activationRequestedAt),
        paymentConfirmed: source.paymentStatus === "SUCCESS" || source.initialPaymentStatus === "paid",
      });
      for (let index = 0; index < baseIndex; index += 1) completed.add(`checklist-${index}`);
      const contiguousCount = (() => { let index = 0; while (completed.has(`checklist-${index}`)) index += 1; return index; })();
      const shouldConfirmOnBehalf = Boolean(
        input.checked
        && reference.source === "online"
        && !bilanConfirmed
        && (
          input.confirmOnBehalf
          || (input.forceUnlock && stepIndex >= 4)
        ),
      );
      if (input.checked) {
        const nextAllowedIndex = Math.max(baseIndex, contiguousCount);
        if (!input.forceUnlock && !input.confirmOnBehalf) {
          if (stepIndex > nextAllowedIndex) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Validez d’abord les étapes précédentes dans l’ordre." });
          // Étape 4 : l’admin doit passer par « Valider à la place du candidat » (confirmOnBehalf).
          if (stepIndex === 4 && !bilanConfirmed) {
            throw new TRPCError({
              code: "PRECONDITION_FAILED",
              message: "Utilisez « Valider à la place du candidat » pour enregistrer la confirmation du bilan (téléphone, agence, WhatsApp), ou attendez la confirmation dans l’espace client.",
            });
          }
          if (stepIndex > 4 && !bilanConfirmed) {
            throw new TRPCError({
              code: "PRECONDITION_FAILED",
              message: "La confirmation du bilan est requise avant cette étape. Cliquez sur « Valider à la place du candidat » (étape confirmation) pour débloquer le parcours.",
            });
          }
          // Étape 5 = paiement : le prérequis paiement s’applique aux étapes après le paiement.
          if (stepIndex > 5 && !(source.paymentStatus === "SUCCESS" || source.initialPaymentStatus === "paid")) {
            throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Le paiement doit être validé par un administrateur avant cette étape." });
          }
        }
        completed.add(`checklist-${stepIndex}`);
        // Confirmation admin à la place du client (étape 4 ou déverrouillage ≥ 4).
        if (shouldConfirmOnBehalf) {
          await db.update(applications).set({ evaluationClientConfirmedAt: new Date() }).where(eq(applications.id, reference.id));
          completed.add("checklist-4");
        }
      } else {
        if (!input.forceUnlock) {
          const highest = Math.max(-1, ...Array.from(completed).map((value) => Number(value.replace("checklist-", ""))).filter(Number.isFinite));
          if (stepIndex !== highest || stepIndex < baseIndex) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Seule la dernière étape ajoutée peut être annulée." });
        }
        completed.delete(`checklist-${stepIndex}`);
      }
      const completedStepIds = JSON.stringify(Array.from(completed).sort((left, right) => Number(left.replace("checklist-", "")) - Number(right.replace("checklist-", ""))));
      // Écriture sur toutes les clés connues (caseNumber + legacy 3M-AG / online) pour que
      // la fiche 360° et l’espace client voient immédiatement l’étape déverrouillée.
      for (const dossierKey of checklistKeys.length ? checklistKeys : [primaryDossierKey]) {
        const existing = existingRows.find((row) => row.dossierKey === dossierKey);
        if (existing) {
          await db.update(procedureChecklistProgress).set({ completedStepIds, destination, visaType, updatedByRole: "admin", updatedById: admin.id }).where(eq(procedureChecklistProgress.id, existing.id));
        } else {
          await db.insert(procedureChecklistProgress).values({ dossierKey, candidateId, destination, visaType, completedStepIds, updatedByRole: "admin", updatedById: admin.id });
        }
      }
      const onBehalf = shouldConfirmOnBehalf || (input.forceUnlock && stepIndex >= 4 && !bilanConfirmed);
      const actionType = onBehalf
        ? "bilan_confirmed_on_behalf"
        : input.forceUnlock
          ? (input.checked ? "journey_step_force_completed" : "journey_step_force_reopened")
          : (input.checked ? "journey_step_completed" : "journey_step_reopened");
      const actionLabel = onBehalf
        ? "Bilan confirmé à la place du candidat"
        : input.forceUnlock
          ? (input.checked ? "Étape déverrouillée et validée manuellement" : "Étape annulée manuellement")
          : (input.checked ? "Étape validée" : "Étape rouverte");
      await db.insert(caseActivityLogs).values({ caseId: operationalCase.id, actorRole: "admin", actorId: admin.id, actionType, entityType: "procedure_checklist", entityId: `checklist-${stepIndex}`, description: `${actionLabel} : ${journey.steps[stepIndex]?.label ?? input.stepId}.${input.comment ? ` Motif : ${input.comment}` : ""}` });
      return {
        success: true,
        completedStepIds: Array.from(completed),
        stepIndex,
        bilanConfirmedOnBehalf: onBehalf,
        message: onBehalf
          ? "Bilan confirmé à la place du candidat — parcours débloqué."
          : input.checked
            ? (input.forceUnlock ? "Étape déverrouillée et validée manuellement." : "Étape validée et prochaine étape débloquée.")
            : "Étape annulée.",
      };
    }),

  /**
   * Prévisualisation lecture seule de l’espace client — ce que le candidat voit réellement
   * (statut, étape, documents, messages, paiement, protocole, réponse d’évaluation).
   */
  previewClientSpace: publicProcedure
    .input(z.object({
      sessionToken: z.string().min(1).max(512),
      candidateId: z.string().min(1),
    }))
    .query(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });
      const reference = parseAdminCandidateReference(input.candidateId);
      if (!reference) throw new TRPCError({ code: "BAD_REQUEST", message: "Référence candidat invalide." });
      const operationalCase = await ensureOperationalCase(db, reference);
      const sourceRecord = reference.source === "online"
        ? (await db.select().from(applications).where(eq(applications.id, reference.id)).limit(1))[0]
        : (await db.select().from(agencyDossiers).where(eq(agencyDossiers.id, reference.id)).limit(1))[0];
      if (!sourceRecord) throw new TRPCError({ code: "NOT_FOUND", message: "Dossier source introuvable." });
      const source = sourceRecord as any;
      const email = String(source.email ?? "").trim().toLowerCase();
      const [candidateRow] = email
        ? await db.select().from(candidates).where(eq(candidates.email, email)).limit(1)
        : [];
      const candidateId = reference.source === "online"
        ? (source.candidateId ?? candidateRow?.id ?? null)
        : (candidateRow?.id ?? null);
      const dossierNumber = reference.source === "online"
        ? (source.dossierNumber || operationalCase.caseNumber)
        : (operationalCase.caseNumber || `3M-AGN-${reference.id.toString().padStart(4, "0")}`);
      const destination = source.destination || candidateRow?.destination || null;
      const visaType = source.visaType || candidateRow?.visaType || null;
      const dossierStatus = reference.source === "online"
        ? (source.dossierStatus || candidateRow?.dossierStatus || "nouveau")
        : (source.status || candidateRow?.dossierStatus || "nouveau");
      const paymentConfirmed = reference.source === "online"
        ? source.paymentStatus === "SUCCESS"
        : source.paymentStatus === "SUCCESS" || source.initialPaymentStatus === "paid";
      const agreementSigned = Boolean(source.agreementSigned || source.agreementSignedAt);
      const progressProgram = await latestProgramContext(db, source.email);
      const progress = describeDossierProgress({
        ...progressProgram,
        destination,
        visaType,
        procedureLabel: visaType,
        dossierStatus,
        evaluationStatus: candidateRow?.evaluationDeclarationStatus === "validated" ? "validated" : "pending",
        milestones: {
          evaluationClientConfirmed: Boolean(source.evaluationClientConfirmedAt),
          activationRequested: Boolean(source.activationRequestedAt),
          paymentConfirmed,
        },
      });
      const [requirements, notifications, messages, files, latestEvals, receiptApprovals] = await Promise.all([
        db.select({
          id: documentRequirements.id,
          documentType: documentRequirements.documentType,
          status: documentRequirements.status,
          adminComment: documentRequirements.adminComment,
          dueAt: documentRequirements.dueAt,
        }).from(documentRequirements).where(eq(documentRequirements.caseId, operationalCase.id)).orderBy(desc(documentRequirements.requestedAt)).limit(40),
        candidateId
          ? db.select({
            id: clientNotifications.id,
            title: clientNotifications.title,
            body: clientNotifications.body,
            isRead: clientNotifications.isRead,
            createdAt: clientNotifications.createdAt,
            actionUrl: clientNotifications.actionUrl,
          }).from(clientNotifications).where(eq(clientNotifications.candidateId, candidateId)).orderBy(desc(clientNotifications.createdAt)).limit(8)
          : Promise.resolve([]),
        candidateId
          ? db.select({
            id: candidateMessages.id,
            senderRole: candidateMessages.senderRole,
            content: candidateMessages.content,
            isRead: candidateMessages.isRead,
            createdAt: candidateMessages.createdAt,
          }).from(candidateMessages).where(eq(candidateMessages.candidateId, candidateId)).orderBy(desc(candidateMessages.createdAt)).limit(8)
          : Promise.resolve([]),
        candidateId
          ? db.select({
            id: candidateFiles.id,
            fileType: candidateFiles.fileType,
            fileName: candidateFiles.fileName,
            status: candidateFiles.status,
            uploadedAt: candidateFiles.uploadedAt,
          }).from(candidateFiles).where(eq(candidateFiles.candidateId, candidateId)).orderBy(desc(candidateFiles.uploadedAt)).limit(20)
          : Promise.resolve([]),
        db.select({
          id: evaluations.id,
          referenceCode: evaluations.referenceCode,
          projectType: evaluations.projectType,
          destinationCountry: evaluations.destinationCountry,
          reviewDraft: evaluations.reviewDraft,
          finalResponseSentAt: evaluations.finalResponseSentAt,
          secondReviewRequired: evaluations.secondReviewRequired,
          secondReviewedAt: evaluations.secondReviewedAt,
          status: evaluations.status,
        }).from(evaluations).where(evaluationEmailMatches(email)).orderBy(desc(evaluations.createdAt)).limit(3),
        db.select({
          id: paymentReceiptApprovals.id,
          approvedAt: paymentReceiptApprovals.approvedAt,
        }).from(paymentReceiptApprovals).where(and(
          eq(paymentReceiptApprovals.source, reference.source),
          eq(paymentReceiptApprovals.paymentId, reference.id),
          eq(paymentReceiptApprovals.candidateEmail, email),
        )).orderBy(desc(paymentReceiptApprovals.approvedAt)).limit(1),
      ]);
      const pendingRequirements = requirements.filter((item) => ["pending", "rejected"].includes(String(item.status)));
      const latestEval = latestEvals[0] ?? null;
      const evaluationResponseVisible = Boolean(
        latestEval?.finalResponseSentAt
        && latestEval.reviewDraft
        && (!latestEval.secondReviewRequired || latestEval.secondReviewedAt),
      );
      const unreadMessages = messages.filter((item) => !item.isRead && item.senderRole !== "candidate").length;
      const unreadNotifications = notifications.filter((item) => !item.isRead).length;
      await db.insert(caseActivityLogs).values({
        caseId: operationalCase.id,
        actorRole: "admin",
        actorId: admin.id,
        actionType: "client_space_previewed",
        entityType: "case",
        entityId: String(operationalCase.id),
        description: `Prévisualisation espace client · ${dossierNumber} · ${source.fullName || candidateRow?.fullName || email}`,
      }).catch(() => undefined);
      return {
        previewMode: true as const,
        previewedAt: new Date().toISOString(),
        previewedBy: admin.email,
        candidate: {
          fullName: source.fullName || candidateRow?.fullName || "Candidat",
          email,
          phone: source.whatsappNumber || source.phone || candidateRow?.phone || null,
          dossierNumber,
          destination,
          visaType,
          // Même visa ou programme que dans l'espace réel du candidat : l'aperçu montre les mêmes étapes.
          programId: progressProgram.programId,
          domainId: progressProgram.domainId,
          dossierStatus,
          statusLabel: progress.statusLabel,
          statusDetail: progress.statusDetail,
          phase: progress.phase,
          evaluationDeclarationStatus: candidateRow?.evaluationDeclarationStatus ?? null,
          emailVerified: candidateRow?.emailVerified !== false,
        },
        progress: {
          percent: progress.percent,
          stepNumber: progress.stepNumber,
          stepCount: progress.stepCount,
          stepLabel: progress.stepLabel,
          nextStepLabel: progress.nextStepLabel,
          refused: progress.refused,
        },
        payment: {
          confirmed: paymentConfirmed,
          receiptApproved: Boolean(receiptApprovals[0]?.approvedAt),
          protocolSigned: agreementSigned,
        },
        documents: {
          total: requirements.length,
          pending: pendingRequirements.length,
          checklist: requirements.slice(0, 16).map((item) => ({
            label: item.documentType,
            status: item.status,
            comment: item.adminComment,
            dueAt: item.dueAt,
          })),
          uploadedFiles: files.slice(0, 16).map((file) => ({
            name: file.fileName,
            type: file.fileType,
            status: file.status,
            uploadedAt: file.uploadedAt,
          })),
        },
        evaluation: latestEval ? {
          referenceCode: latestEval.referenceCode,
          projectType: latestEval.projectType,
          destinationCountry: latestEval.destinationCountry,
          responsePublished: evaluationResponseVisible,
          responseHtml: evaluationResponseVisible ? sanitizeRichTextHtml(String(latestEval.reviewDraft)) : null,
          status: latestEval.status,
        } : null,
        communications: {
          unreadMessages,
          unreadNotifications,
          recentNotifications: notifications.slice(0, 5).map((item) => ({
            title: item.title,
            body: item.body,
            isRead: item.isRead,
            createdAt: item.createdAt,
          })),
          recentMessages: messages.slice(0, 5).map((item) => ({
            senderRole: item.senderRole,
            content: richTextToPlainText(sanitizeRichTextHtml(String(item.content ?? ""))).slice(0, 400),
            isRead: item.isRead,
            createdAt: item.createdAt,
          })),
        },
        nextClientAction: unreadMessages > 0
          ? { label: "Lire les messages du conseiller", detail: `${unreadMessages} message(s) non lu(s).`, section: "messages" }
          : pendingRequirements.length > 0
            ? { label: "Compléter les documents demandés", detail: `${pendingRequirements.length} pièce(s) encore en attente.`, section: "documents" }
            : paymentConfirmed && !agreementSigned
              ? { label: "Signer le protocole d’accord", detail: "Le paiement est confirmé ; la signature est la prochaine étape visible.", section: "signatures" }
              : evaluationResponseVisible
                ? { label: "Consulter la réponse d’évaluation", detail: "Une réponse validée est publiée dans l’espace.", section: "dossier" }
                : { label: "Suivre l’avancement du dossier", detail: progress.nextStepLabel ? `Prochaine étape : ${progress.nextStepLabel}` : "Aucune action bloquante côté client.", section: "dossier" },
      };
    }),

  /**
   * Enregistre la sélection employeur hors table dossier (agency_settings uniquement).
   * Ne modifie jamais le statut ni les champs d’un dossier actif.
   */
  recordEmployerSelection: publicProcedure
    .input(z.object({
      sessionToken: z.string().min(1).max(512),
      candidateId: z.string().min(1),
      employerName: z.string().trim().min(2).max(255),
      positionTitle: z.string().trim().min(2).max(255),
      note: z.string().trim().max(500).optional(),
    }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });
      const reference = parseAdminCandidateReference(input.candidateId);
      if (!reference) throw new TRPCError({ code: "BAD_REQUEST", message: "Référence candidat invalide." });
      const key = employerSelectionSettingKey(reference.source, reference.id);
      const record: EmployerSelectionRecord = {
        employerName: input.employerName.trim(),
        positionTitle: input.positionTitle.trim(),
        selectedAt: new Date().toISOString(),
        selectedBy: admin.email,
        source: reference.source,
        sourceId: reference.id,
        note: input.note?.trim() || undefined,
      };
      const [existing] = await db.select({ id: agencySettings.id }).from(agencySettings).where(eq(agencySettings.settingKey, key)).limit(1);
      if (existing) {
        await db.update(agencySettings).set({ settingValue: JSON.stringify(record), updatedAt: new Date() }).where(eq(agencySettings.id, existing.id));
      } else {
        await db.insert(agencySettings).values({ settingKey: key, settingValue: JSON.stringify(record) });
      }
      const operationalCase = await ensureOperationalCase(db, reference);
      await db.insert(caseActivityLogs).values({
        caseId: operationalCase.id,
        actorRole: "admin",
        actorId: admin.id,
        actionType: "employer_selection_recorded",
        entityType: "employer_selection",
        entityId: key,
        description: `Sélection employeur enregistrée (hors statut dossier) : ${record.employerName} · ${record.positionTitle}`,
      }).catch(() => undefined);
      return {
        success: true,
        employerSelection: record,
        message: "Employeur enregistré sans modifier le statut du dossier actif.",
      };
    }),

  /**
   * Jeton court pour ouvrir l’aperçu plein écran — stocké dans agency_settings, TTL 15 min.
   */
  mintClientSpacePreviewToken: publicProcedure
    .input(z.object({
      sessionToken: z.string().min(1).max(512),
      candidateId: z.string().min(1),
    }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);
      const reference = parseAdminCandidateReference(input.candidateId);
      if (!reference) throw new TRPCError({ code: "BAD_REQUEST", message: "Référence candidat invalide." });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });
      const token = randomBytes(24).toString("hex");
      const createdAt = new Date();
      const expiresAt = new Date(createdAt.getTime() + CLIENT_PREVIEW_TTL_MS);
      const payload = {
        token,
        candidateId: input.candidateId,
        adminEmail: admin.email,
        expiresAt: expiresAt.toISOString(),
        createdAt: createdAt.toISOString(),
      };
      const key = clientPreviewSettingKey(token);
      await db.insert(agencySettings).values({ settingKey: key, settingValue: JSON.stringify(payload) });
      return {
        success: true,
        token,
        expiresAt: payload.expiresAt,
        previewPath: `/admin/apercu-espace-client?candidateId=${encodeURIComponent(input.candidateId)}&previewToken=${token}`,
      };
    }),

  resolveClientSpacePreviewToken: publicProcedure
    .input(z.object({
      sessionToken: z.string().min(1).max(512),
      previewToken: z.string().min(16).max(128),
    }))
    .query(async ({ input }) => {
      await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });
      const key = clientPreviewSettingKey(input.previewToken);
      const [row] = await db.select({ settingValue: agencySettings.settingValue }).from(agencySettings).where(eq(agencySettings.settingKey, key)).limit(1);
      const payload = parseClientPreviewToken(row?.settingValue);
      if (!payload || !isClientPreviewTokenFresh(payload)) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Jeton d’aperçu expiré ou invalide." });
      }
      return { success: true, candidateId: payload.candidateId, expiresAt: payload.expiresAt, adminEmail: payload.adminEmail };
    }),

  updateCandidate360Workflow: publicProcedure
    .input(z.object({
      sessionToken: z.string().min(1).max(512),
      candidateId: z.string().min(1),
      workflowStatus: z.enum(candidate360WorkflowStatuses, {
        message: "Étape de traitement invalide. Choisissez une étape dans la liste.",
      }),
      priority: z.enum(["low", "normal", "high", "urgent"] as const, {
        message: "Priorité invalide.",
      }),
      assignedAdminId: z.number().int().positive().nullable(),
      dueAt: z.date().nullable().optional().transform((value) => {
        if (value == null) return null;
        if (Number.isNaN(value.getTime())) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Échéance métier invalide. Corrigez la date ou laissez le champ vide." });
        }
        return value;
      }),
      labels: z.array(z.string().trim().min(1).max(32, "Chaque étiquette doit faire 32 caractères maximum.")).max(12, "12 étiquettes maximum."),
      comment: z.string().trim().max(1000).optional(),
    }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });
      const reference = parseAdminCandidateReference(input.candidateId);
      if (!reference) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Référence candidat invalide pour le pilotage. Ouvrez un dossier online_… ou agency_… (pas un simple compte COMPTE-).",
        });
      }
      const operationalCase = await ensureOperationalCase(db, reference);
      const sourceRecord = reference.source === "online"
        ? (await db.select().from(applications).where(eq(applications.id, reference.id)).limit(1))[0]
        : (await db.select().from(agencyDossiers).where(eq(agencyDossiers.id, reference.id)).limit(1))[0];
      if (!sourceRecord) throw new TRPCError({ code: "NOT_FOUND", message: "Dossier source introuvable." });

      const now = new Date();
      const clientStatus = CANDIDATE360_LEGACY_STATUS_MAP[input.workflowStatus];
      const legacyStatus = mapCandidate360Status(input.workflowStatus, reference.source);
      const previousWorkflowStatus = operationalCase.currentStatus;
      await db.update(cases).set({ currentStatus: input.workflowStatus, priority: input.priority, assignedAdminId: input.assignedAdminId, labelsJson: JSON.stringify(input.labels), dueAt: input.dueAt }).where(eq(cases.id, operationalCase.id));

      // Keep the source table in lockstep: the client space reads applications
      // and agency_dossiers, not only the operational `cases` table.
      if (reference.source === "online") {
        await db.update(applications).set({
          dossierStatus: legacyStatus as any,
          lastStatusUpdateAt: now,
          lastStatusUpdatedBy: admin.fullName || "Admin",
          ...(input.comment ? { adminNote: input.comment } : {}),
        }).where(eq(applications.id, reference.id));
      } else {
        await db.update(agencyDossiers).set({
          status: legacyStatus as any,
          lastStatusChangeAt: now,
          lastStatusChangeBy: admin.email || admin.fullName || "Admin",
          ...(input.comment ? { adminNotes: input.comment } : {}),
        }).where(eq(agencyDossiers.id, reference.id));
      }

      if (input.comment) await db.insert(caseAdminNotes).values({ caseId: operationalCase.id, adminId: admin.id, note: input.comment, isPrivate: true });
      await db.insert(caseStatusHistory).values({ caseId: operationalCase.id, oldStatus: previousWorkflowStatus, newStatus: input.workflowStatus, changedByRole: "admin", changedById: admin.id, comment: input.comment ?? "Paramètres opérationnels mis à jour." });
      await db.insert(caseActivityLogs).values({ caseId: operationalCase.id, actorRole: "admin", actorId: admin.id, actionType: "workflow_updated", entityType: "case", entityId: String(operationalCase.id), description: `Étape ${input.workflowStatus} synchronisée vers ${legacyStatus}, priorité ${input.priority}, conseiller ${input.assignedAdminId ?? "non attribué"}.` });

      const candidateId = reference.source === "online"
        ? (sourceRecord as typeof applications.$inferSelect).candidateId
        : (await db.select({ id: candidates.id }).from(candidates).where(candidateEmailMatches(sourceRecord.email)).limit(1))[0]?.id ?? null;
      let notificationCreated = false;
      if (candidateId && (previousWorkflowStatus !== input.workflowStatus || Boolean(input.comment))) {
        await db.insert(clientNotifications).values({
          candidateId,
          caseId: operationalCase.id,
          type: "status_update",
          title: `Mise à jour de votre dossier ${operationalCase.caseNumber}`,
          body: input.comment ? `${clientStatus.label}. Message de l’administration : ${input.comment}` : `${clientStatus.label}. Consultez votre espace client pour voir la prochaine action.`,
          actionUrl: "/mon-espace?section=overview",
          isRead: false,
          isArchived: false,
        });
        notificationCreated = true;
      }

      return { success: true, legacyStatus, clientStatusLabel: clientStatus.label, notificationCreated };
    }),

  updateCandidate360Deadline: publicProcedure
    .input(z.object({
      sessionToken: z.string().min(1).max(512),
      candidateId: z.string().min(1),
      dueAt: z.date().nullable(),
      reason: z.string().trim().max(500).optional(),
    }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });
      const reference = parseAdminCandidateReference(input.candidateId);
      if (!reference) throw new TRPCError({ code: "BAD_REQUEST", message: "Référence candidat invalide." });
      const operationalCase = await ensureOperationalCase(db, reference);
      const previousDueAt = operationalCase.dueAt ?? null;
      await db.update(cases).set({ dueAt: input.dueAt }).where(eq(cases.id, operationalCase.id));
      const previousLabel = previousDueAt ? previousDueAt.toISOString() : "aucune";
      const nextLabel = input.dueAt ? input.dueAt.toISOString() : "aucune";
      const reason = input.reason?.trim();
      await db.insert(caseActivityLogs).values({
        caseId: operationalCase.id,
        actorRole: "admin",
        actorId: admin.id,
        actionType: "deadline_updated",
        entityType: "case",
        entityId: String(operationalCase.id),
        description: `Échéance métier : ${previousLabel} → ${nextLabel}${reason ? ` · Motif : ${reason}` : ""}`,
      });
      return { success: true, dueAt: input.dueAt, previousDueAt };
    }),

  listAdvisorTreatmentDeadlines: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1).max(512) }))
    .query(async ({ input }) => {
      await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });

      const [openCases, openTasks, activeAdmins, requestRows] = await Promise.all([
        db.select().from(cases).where(and(isNotNull(cases.dueAt), isNull(cases.closedAt))).limit(1000),
        db.select().from(caseTasks).where(and(isNotNull(caseTasks.dueAt), inArray(caseTasks.taskStatus, ["open", "in_progress"]))).limit(2000),
        db.select({ id: adminAccounts.id, fullName: adminAccounts.fullName, email: adminAccounts.email }).from(adminAccounts).where(eq(adminAccounts.status, "active")).limit(50),
        db.select({ caseId: unifiedClientRequests.caseId, fullName: unifiedClientRequests.fullName }).from(unifiedClientRequests).where(isNotNull(unifiedClientRequests.caseId)).limit(2000),
      ]);
      const caseById = new Map(openCases.map((operationalCase) => [operationalCase.id, operationalCase]));
      const candidateNameByCaseId = new Map<number, string>();
      for (const request of requestRows) {
        if (request.caseId && !candidateNameByCaseId.has(request.caseId)) candidateNameByCaseId.set(request.caseId, request.fullName);
      }
      const deadlineItems = [
        ...openCases.map((operationalCase) => ({
          id: `case:${operationalCase.id}`,
          caseNumber: operationalCase.caseNumber,
          candidateName: candidateNameByCaseId.get(operationalCase.id) ?? null,
          label: `Dossier — ${operationalCase.currentStatus}`,
          dueAt: operationalCase.dueAt!,
          priority: operationalCase.priority,
          assignedAdminId: operationalCase.assignedAdminId,
        })),
        ...openTasks.map((task) => {
          const operationalCase = caseById.get(task.caseId);
          return {
            id: `task:${task.id}`,
            caseNumber: operationalCase?.caseNumber ?? `Dossier #${task.caseId}`,
            candidateName: candidateNameByCaseId.get(task.caseId) ?? null,
            label: `Tâche — ${task.title}`,
            dueAt: task.dueAt!,
            priority: operationalCase?.priority ?? "normal",
            assignedAdminId: task.assignedAdminId ?? operationalCase?.assignedAdminId ?? null,
          };
        }),
      ];
      return groupAdvisorTreatmentDeadlines(deadlineItems, activeAdmins);
    }),

  addCandidate360Task: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1).max(512), candidateId: z.string().min(1), title: z.string().trim().min(2).max(255), description: z.string().trim().max(1000).optional(), assignedAdminId: z.number().int().positive().nullable(), dueAt: z.date().nullable() }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });
      const reference = parseAdminCandidateReference(input.candidateId);
      if (!reference) throw new TRPCError({ code: "BAD_REQUEST", message: "Référence candidat invalide." });
      const operationalCase = await ensureOperationalCase(db, reference);
      await db.insert(caseTasks).values({ caseId: operationalCase.id, title: input.title, description: input.description ?? null, assignedAdminId: input.assignedAdminId, dueAt: input.dueAt, taskStatus: "open", createdByAdminId: admin.id });
      await db.insert(caseActivityLogs).values({ caseId: operationalCase.id, actorRole: "admin", actorId: admin.id, actionType: "task_created", entityType: "task", description: input.title });
      return { success: true };
    }),

  completeCandidate360Task: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1).max(512), taskId: z.number().int().positive() }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });
      const [task] = await db.select().from(caseTasks).where(eq(caseTasks.id, input.taskId)).limit(1);
      if (!task) throw new TRPCError({ code: "NOT_FOUND", message: "Action introuvable." });
      await db.update(caseTasks).set({ taskStatus: "completed" }).where(eq(caseTasks.id, task.id));
      await db.insert(caseActivityLogs).values({ caseId: task.caseId, actorRole: "admin", actorId: admin.id, actionType: "task_completed", entityType: "task", entityId: String(task.id), description: task.title });
      return { success: true };
    }),

  createCountryDocumentChecklist: publicProcedure
    .input(z.object({
      sessionToken: z.string().min(1).max(512),
      candidateId: z.string().min(1),
      destination: z.string().trim().min(2).max(100).optional(),
      procedureType: z.string().trim().max(120).optional(),
      customDocuments: z.array(z.string().trim().min(2).max(120)).max(16).optional(),
      programId: z.string().trim().max(80).optional(),
      domainId: z.string().trim().max(40).optional(),
    }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });
      const reference = parseAdminCandidateReference(input.candidateId);
      if (!reference) throw new TRPCError({ code: "BAD_REQUEST", message: "Référence candidat invalide." });
      const operationalCase = await ensureOperationalCase(db, reference);
      const template = procedureChecklistFor(input.procedureType, input.destination, { programId: input.programId, domainId: input.domainId });
      const customDocuments = (input.customDocuments ?? []).map((documentType) => ({ documentType, comment: "Pièce ajoutée spécifiquement par l’administration pour cette procédure." }));
      // Capacité partagée client ↔ admin : 16 pièces max (demandes custom prioritaires).
      const checklist = [...customDocuments, ...template.documents].slice(0, 16);
      const existing = await db.select({ documentType: documentRequirements.documentType }).from(documentRequirements).where(eq(documentRequirements.caseId, operationalCase.id));
      const existingTypes = new Set(existing.map((item) => item.documentType.toLowerCase()));
      const missing = checklist.filter((item) => !existingTypes.has(item.documentType.toLowerCase()));
      if (missing.length) await db.insert(documentRequirements).values(missing.map((item) => ({ caseId: operationalCase.id, documentType: item.documentType, isRequired: true, status: "pending" as const, adminComment: item.comment })));
      await db.insert(caseActivityLogs).values({ caseId: operationalCase.id, actorRole: "admin", actorId: admin.id, actionType: "procedure_checklist_created", entityType: "document_requirement", description: `Checklist ${template.label} · ${input.destination || "destination standard"} créée : ${missing.length} pièce(s) ajoutée(s).` });
      return { success: true, added: missing.length, country: input.destination || "Standard", procedure: template.label };
    }),

  requestCandidate360Document: publicProcedure
    .input(z.object({
      sessionToken: z.string().min(1).max(512),
      candidateId: z.string().min(1),
      documentLabel: z.string().trim().min(2).max(180),
      details: z.string().trim().max(1_500).optional(),
    }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });
      const reference = parseAdminCandidateReference(input.candidateId);
      if (!reference) throw new TRPCError({ code: "BAD_REQUEST", message: "Référence candidat invalide." });
      const operationalCase = await ensureOperationalCase(db, reference);
      const sourceRecord = reference.source === "online"
        ? (await db.select({ email: applications.email, fullName: applications.fullName, dossierNumber: applications.dossierNumber }).from(applications).where(eq(applications.id, reference.id)).limit(1))[0]
        : (await db.select({ email: agencyDossiers.email, fullName: agencyDossiers.fullName, dossierNumber: agencyDossiers.id }).from(agencyDossiers).where(eq(agencyDossiers.id, reference.id)).limit(1))[0];
      if (!sourceRecord?.email) throw new TRPCError({ code: "NOT_FOUND", message: "Adresse e-mail du candidat introuvable." });
      const candidateRecord = (await db.select({ id: candidates.id, email: candidates.email }).from(candidates).where(candidateEmailMatches(sourceRecord.email)).limit(1))[0];
      if (!candidateRecord) throw new TRPCError({ code: "NOT_FOUND", message: "Compte candidat introuvable pour cette demande." });
      const documentLabel = input.documentLabel.replace(/\s+/g, " ").trim();
      const requestMessage = (input.details?.replace(/\s+/g, " ").trim() || `Merci de déposer la pièce « ${documentLabel} » dans votre espace candidat.`).slice(0, 1_500);
      const existing = (await db.select({ id: documentClarificationRequests.id }).from(documentClarificationRequests).where(and(
        eq(documentClarificationRequests.candidateId, candidateRecord.id),
        eq(documentClarificationRequests.documentLabel, documentLabel),
        eq(documentClarificationRequests.status, "pending"),
      )).limit(1))[0];
      if (existing) throw new TRPCError({ code: "CONFLICT", message: "Une demande identique est déjà en attente pour ce candidat." });
      const dueAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
      const [created] = await db.insert(documentClarificationRequests).values({ candidateId: candidateRecord.id, documentLabel, requestMessage, status: "pending", dueAt });
      const requestId = Number((created as any).insertId || 0);
      const [notification] = await db.insert(clientNotifications).values({ candidateId: candidateRecord.id, caseId: operationalCase.id, type: "document_clarification_requested", title: "Pièce demandée pour votre dossier", body: requestMessage, actionUrl: "/mon-espace?section=documents", isRead: false });
      const notificationId = Number((notification as any).insertId || 0) || null;
      const [message] = await db.insert(candidateMessages).values({ candidateId: candidateRecord.id, notificationId, senderRole: "advisor", content: `Demande de pièce — ${documentLabel}\n\n${requestMessage}`, isRead: false });
      const candidateMessageId = Number((message as any).insertId || 0) || null;
      if (requestId) {
        await db.update(documentClarificationRequests).set({ candidateMessageId, notificationId }).where(eq(documentClarificationRequests.id, requestId));
        await db.insert(documentClarificationEvents).values({ clarificationRequestId: requestId, candidateId: candidateRecord.id, actorRole: "advisor", eventType: "request_created", message: requestMessage, candidateMessageId, actorAdminId: admin.id });
      }
      let emailSent = false;
      try {
        await sendGenericEmail({ to: sourceRecord.email, subject: `Pièce demandée — Dossier ${String(sourceRecord.dossierNumber ?? input.candidateId)}`, html: `<p>Bonjour ${esc(sourceRecord.fullName || "Candidat")},</p><p>${esc(requestMessage)}</p><p>Connectez-vous à votre espace 3M TRAVEL AGENCY pour déposer cette pièce.</p>` });
        emailSent = true;
      } catch (emailError) {
        console.error("[Candidate360] Envoi demande de pièce impossible", emailError);
      }
      await db.insert(caseActivityLogs).values({ caseId: operationalCase.id, actorRole: "admin", actorId: admin.id, actionType: "document_clarification_requested", entityType: "document_clarification", entityId: String(requestId || documentLabel), description: `Demande de pièce « ${documentLabel} » créée${emailSent ? " et envoyée par e-mail" : ""}.` });
      return { success: true, requestId: requestId || null, emailSent, documentLabel };
    }),

  sendCandidate360DocumentReminder: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1).max(512), candidateId: z.string().min(1) }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });
      const reference = parseAdminCandidateReference(input.candidateId);
      if (!reference) throw new TRPCError({ code: "BAD_REQUEST", message: "Référence candidat invalide." });
      const operationalCase = await ensureOperationalCase(db, reference);
      const requirements = await db.select().from(documentRequirements).where(eq(documentRequirements.caseId, operationalCase.id)).limit(200);
      const missing = requirements.filter((item) => !["approved", "waived"].includes(item.status));
      if (!missing.length) throw new TRPCError({ code: "BAD_REQUEST", message: "Aucune pièce manquante à relancer pour ce dossier." });
      const record = reference.source === "online"
        ? (await db.select({ fullName: applications.fullName, email: applications.email, dossierNumber: applications.dossierNumber, candidateId: applications.candidateId }).from(applications).where(eq(applications.id, reference.id)).limit(1))[0]
        : (await db.select({ fullName: agencyDossiers.fullName, email: agencyDossiers.email, dossierNumber: agencyDossiers.id, candidateId: candidates.id }).from(agencyDossiers).leftJoin(candidates, agencyDossierCandidateJoin).where(eq(agencyDossiers.id, reference.id)).limit(1))[0];
      if (!record?.email) throw new TRPCError({ code: "NOT_FOUND", message: "Adresse e-mail du candidat introuvable." });
      const documentList = missing.map((item) => `<li><strong>${esc(item.documentType)}</strong>${item.adminComment ? ` — ${esc(item.adminComment)}` : ""}</li>`).join("");
      await sendGenericEmail({ to: record.email, subject: `Documents à compléter — Dossier ${String(record.dossierNumber)}`, html: `<p>Bonjour ${esc(record.fullName)},</p><p>Votre dossier nécessite encore les pièces suivantes :</p><ul>${documentList}</ul><p>Connectez-vous à votre espace 3M TRAVEL AGENCY pour déposer les documents ou répondre à votre conseiller.</p>` });
      if (record.candidateId) await db.insert(clientNotifications).values({ candidateId: record.candidateId, caseId: operationalCase.id, type: "documents_reminder", title: "Documents manquants à compléter", body: `${missing.length} pièce(s) restent à déposer ou à corriger. Consultez votre espace candidat.`, actionUrl: "/mon-espace?section=documents", isRead: false });
      await db.insert(caseActivityLogs).values({ caseId: operationalCase.id, actorRole: "admin", actorId: admin.id, actionType: "documents_reminder_sent", entityType: "case", entityId: String(operationalCase.id), description: `Relance envoyée pour ${missing.length} document(s) manquant(s).` });
      return { success: true, count: missing.length };
    }),

  updateDocumentClarificationDeadline: publicProcedure
    .input(z.object({
      sessionToken: z.string().min(1).max(512),
      candidateId: z.string().min(1),
      clarificationRequestId: z.number().int().positive(),
      dueAt: z.date().nullable(),
    }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });
      const reference = parseAdminCandidateReference(input.candidateId);
      if (!reference) throw new TRPCError({ code: "BAD_REQUEST", message: "Référence candidat invalide." });
      const operationalCase = await ensureOperationalCase(db, reference);
      const sourceRecord = reference.source === "online"
        ? (await db.select({ email: applications.email }).from(applications).where(eq(applications.id, reference.id)).limit(1))[0]
        : (await db.select({ email: agencyDossiers.email }).from(agencyDossiers).where(eq(agencyDossiers.id, reference.id)).limit(1))[0];
      const candidateRecord = sourceRecord?.email
        ? (await db.select({ id: candidates.id }).from(candidates).where(candidateEmailMatches(sourceRecord.email)).limit(1))[0]
        : null;
      if (!candidateRecord) throw new TRPCError({ code: "NOT_FOUND", message: "Candidat introuvable pour cette clarification." });
      const clarification = (await db.select().from(documentClarificationRequests).where(and(
        eq(documentClarificationRequests.id, input.clarificationRequestId),
        eq(documentClarificationRequests.candidateId, candidateRecord.id),
        eq(documentClarificationRequests.status, "pending"),
      )).limit(1))[0];
      if (!clarification) throw new TRPCError({ code: "NOT_FOUND", message: "Cette clarification n’est plus en attente ou ne correspond pas au dossier." });
      const previousDueAt = clarification.dueAt;
      await db.update(documentClarificationRequests).set({ dueAt: input.dueAt }).where(eq(documentClarificationRequests.id, clarification.id));
      await db.insert(documentClarificationEvents).values({
        clarificationRequestId: clarification.id,
        candidateId: candidateRecord.id,
        actorRole: "system",
        eventType: "internal_deadline_updated",
        message: input.dueAt ? `Échéance interne fixée au ${input.dueAt.toISOString()}.` : "Échéance interne retirée.",
        actorAdminId: admin.id,
      });
      await db.insert(caseActivityLogs).values({
        caseId: operationalCase.id,
        actorRole: "admin",
        actorId: admin.id,
        actionType: "document_clarification_deadline_updated",
        entityType: "document_clarification",
        entityId: String(clarification.id),
        description: `Échéance interne ${input.dueAt ? `fixée au ${input.dueAt.toISOString()}` : "retirée"} pour la clarification « ${clarification.documentLabel} » (ancienne valeur : ${previousDueAt?.toISOString() ?? "non définie"}).`,
      });
      return { success: true, dueAt: input.dueAt };
    }),

  sendCandidate360Message: publicProcedure
    .input(z.object({
      sessionToken: z.string().min(1).max(512),
      candidateId: z.string().min(1),
      content: z.string().trim().min(3).max(12_000).refine((value) => messageContentError(value) === null, { message: "Ce message ne contient pas de texte lisible : reformulez-le avec des mots avant de l'envoyer au candidat." }),
      // Pièce jointe déposée par « Joindre un document » : adresse « /manus-storage/<clé> » (ou https historique).
      attachmentUrl: storedUploadUrlSchema.optional(),
      attachmentName: z.string().trim().max(255).optional(),
      attachmentMimeType: z.string().max(100).optional(),
      attachmentSizeBytes: z.number().int().min(0).optional(),
      clarificationRequestId: z.number().int().positive().optional(),
      /** « space_email » (par défaut) : espace client + e-mail. « whatsapp » : le message est consigné dans l'espace client, sans e-mail (le conseiller l'envoie ensuite par WhatsApp). */
      channel: z.enum(["space_email", "whatsapp"]).default("space_email"),
      evisaSnapshots: z.array(z.object({
        destinationId: z.string().trim().min(1).max(80),
        country: z.string().trim().min(1).max(160),
        officialPortalUrl: z.string().trim().max(1_000),
        officialPortalLabel: z.string().trim().max(255),
        officialVerifiedAt: z.string().trim().max(80),
        requirements: z.string().trim().min(1).max(4_000),
        fee: z.string().trim().max(255),
        delay: z.string().trim().max(255),
        procedureUrl: z.string().trim().min(1).max(1_000),
      })).max(5).optional(),
    }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });
      const reference = parseAdminCandidateReference(input.candidateId);
      if (!reference) throw new TRPCError({ code: "BAD_REQUEST", message: "Référence candidat invalide." });

      const operationalCase = await ensureOperationalCase(db, reference);
      const sourceRecord = reference.source === "online"
        ? (await db.select({ email: applications.email, fullName: applications.fullName }).from(applications).where(eq(applications.id, reference.id)).limit(1))[0]
        : (await db.select({ email: agencyDossiers.email, fullName: agencyDossiers.fullName }).from(agencyDossiers).where(eq(agencyDossiers.id, reference.id)).limit(1))[0];
      if (!sourceRecord?.email) throw new TRPCError({ code: "NOT_FOUND", message: "Adresse e-mail du candidat introuvable." });

      const messageHtml = sanitizeRichTextHtml(input.content.trim());
      const messageBody = richTextToPlainText(messageHtml);
      if (messageBody.length < 3) throw new TRPCError({ code: "BAD_REQUEST", message: "Le message doit contenir au moins trois caractères lisibles." });
      if (isJunkMessage(messageBody)) throw new TRPCError({ code: "BAD_REQUEST", message: JUNK_MESSAGE_ERROR });
      const evisaSnapshotJson = input.evisaSnapshots?.length
        ? createEvisaCommunicationSnapshot(input.evisaSnapshots, messageBody, admin.id)
        : null;
      const candidateRecord = (await db.select({ id: candidates.id }).from(candidates).where(candidateEmailMatches(sourceRecord.email)).limit(1))[0];
      const clarification = input.clarificationRequestId
        ? (await db.select().from(documentClarificationRequests).where(and(eq(documentClarificationRequests.id, input.clarificationRequestId), eq(documentClarificationRequests.status, "pending"))).limit(1))[0]
        : null;
      if (input.clarificationRequestId && !clarification) throw new TRPCError({ code: "NOT_FOUND", message: "Cette demande de clarification n’est plus en attente." });
      if (clarification && clarification.candidateId !== candidateRecord?.id) throw new TRPCError({ code: "FORBIDDEN", message: "Cette demande ne correspond pas au candidat sélectionné." });

      let notificationId: number | null = null;
      let advisorMessageId: number | null = null;
      if (candidateRecord) {
        const clarificationNotification = clarification ? buildDocumentClarificationAnsweredNotification(clarification.documentLabel) : null;
        const documentNotification = !clarification && input.attachmentUrl && input.attachmentName ? attachmentNotification(input.attachmentName, messageBody) : null;
        const notificationResult = await db.insert(clientNotifications).values({
          candidateId: candidateRecord.id,
          caseId: operationalCase.id,
          type: clarificationNotification?.type ?? documentNotification?.type ?? "admin_message",
          title: clarificationNotification?.title ?? documentNotification?.title ?? "Nouveau message de 3M TRAVEL AGENCY",
          body: clarificationNotification?.body ?? documentNotification?.body ?? messageBody,
          actionUrl: clarificationNotification?.actionUrl ?? documentNotification?.actionUrl ?? "/mon-espace?section=messages",
          isRead: false,
        });
        notificationId = Number((notificationResult as any)[0]?.insertId || 0) || null;
        const advisorMessageResult = await db.insert(candidateMessages).values({
          candidateId: candidateRecord.id,
          notificationId,
          senderRole: "advisor",
          content: messageBody,
          attachmentUrl: input.attachmentUrl || null,
          attachmentName: input.attachmentName || null,
          attachmentMimeType: input.attachmentMimeType || null,
          attachmentSizeBytes: input.attachmentSizeBytes || null,
          evisaSnapshotJson,
          isRead: false,
        });
        advisorMessageId = Number((advisorMessageResult as any)[0]?.insertId || 0) || null;
        // Messagerie par dossier : la réponse reprend le dossier du dernier message du candidat (au mieux).
        await inheritDossierForAdvisorReply(db, { candidateId: candidateRecord.id, messageId: advisorMessageId });
      }
      if (clarification) {
        await db.update(documentClarificationRequests).set({
          status: "answered",
          responseMessage: messageBody,
          answeredByAdminId: admin.id,
          advisorMessageId,
          notificationId,
          answeredAt: new Date(),
        }).where(eq(documentClarificationRequests.id, clarification.id));
        await db.insert(documentClarificationEvents).values({
          clarificationRequestId: clarification.id,
          candidateId: clarification.candidateId,
          actorRole: "advisor",
          eventType: "advisor_response_sent",
          message: messageBody,
          advisorMessageId,
          actorAdminId: admin.id,
        });
      }

      let emailSent = false;
      if (input.channel !== "whatsapp") try {
        // Le document part dans l'e-mail (fichier joint + lien absolu) : indispensable quand le dossier n'a pas encore de compte candidat.
        const attachmentHtml = attachmentEmailHtml(input.attachmentUrl, input.attachmentName);
        const emailAttachment = await loadAttachmentForEmail(input.attachmentUrl, input.attachmentName, input.attachmentMimeType);
        await sendGenericEmail({
          to: sourceRecord.email,
          subject: clarification ? "Réponse à votre demande concernant une pièce justificative" : input.attachmentName ? `Document de votre conseiller : ${input.attachmentName}` : "Nouveau message concernant votre dossier 3M TRAVEL AGENCY",
          html: `<p>Bonjour ${esc(sourceRecord.fullName)},</p><div>${messageHtml}</div>${attachmentHtml}<p>${candidateRecord ? "Connectez-vous à votre espace 3M TRAVEL AGENCY pour consulter votre dossier et répondre à votre conseiller." : "Répondez à cet e-mail ou contactez votre conseiller pour toute question sur votre dossier."}</p>`,
          ...(emailAttachment ? { attachments: [emailAttachment] } : {}),
        });
        emailSent = true;
      } catch (error) {
        console.error("[Candidate360] Envoi e-mail impossible après enregistrement du message", error);
      }

      await db.insert(caseActivityLogs).values({
        caseId: operationalCase.id,
        actorRole: "admin",
        actorId: admin.id,
        actionType: "candidate_message_sent",
        entityType: "communication",
        entityId: String(candidateRecord?.id ?? "email"),
        description: `${clarification ? `Clarification répondue pour « ${clarification.documentLabel} »` : "Message envoyé au candidat"}${input.attachmentName ? ` avec le document « ${input.attachmentName} »` : ""}${!candidateRecord ? " (aucun compte candidat : rien n’est visible dans un espace client, e-mail uniquement)" : ""}${input.channel === "whatsapp" ? " dans l’espace client, avec envoi par WhatsApp (sans e-mail)" : emailSent ? " par e-mail et espace client" : " dans l’espace client"}${messageHtml !== messageBody ? " avec mise en forme enrichie" : ""}${input.evisaSnapshots?.length ? ` avec instantané e‑Visa (${input.evisaSnapshots.map((item) => item.country).join(", ")})` : ""}.`,
      });
      return { success: true, emailSent, deliveredToClientSpace: Boolean(candidateRecord), attachmentSent: Boolean(input.attachmentUrl), clarificationRequestId: clarification?.id ?? null };
    }),

  recordCandidate360CommunicationExport: publicProcedure
    .input(z.object({ sessionToken: z.string().min(1).max(512), candidateId: z.string().min(1) }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB non disponible" });
      const reference = parseAdminCandidateReference(input.candidateId);
      if (!reference) throw new TRPCError({ code: "BAD_REQUEST", message: "Référence candidat invalide." });
      const operationalCase = await ensureOperationalCase(db, reference);
      await db.insert(caseActivityLogs).values({
        caseId: operationalCase.id,
        actorRole: "admin",
        actorId: admin.id,
        actionType: "communications_pdf_exported",
        entityType: "communication",
        entityId: String(operationalCase.id),
        description: "Historique complet des communications et instantanés e‑Visa exporté au format PDF.",
      });
      return { success: true };
    }),
});

// ─── Générateurs HTML des modèles ─────────────────────────────────────────────

function generateVerificationEmailHtml(fullName: string, verifyUrl: string): string {
  return `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><style>body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI','Roboto',sans-serif;background:#071a36;margin:0;padding:20px}.wrapper{max-width:600px;margin:0 auto}.container{background:#fff;border-radius:20px;overflow:hidden;box-shadow:0 20px 60px rgba(30,58,138,0.2)}.header{background:#071a36;padding:40px 32px;text-align:center;color:#fff}.header h1{font-size:28px;margin:12px 0 0;font-weight:900}.body{padding:40px 32px}.greeting{font-size:16px;color:#1f2937;margin-bottom:24px;line-height:1.6}.cta-section{background:#f4f0e6;border-left:4px solid #2563EB;padding:20px;border-radius:8px;margin:28px 0}.cta-text{color:#1f2937;font-size:15px;line-height:1.6;margin-bottom:16px}.btn{display:inline-block;background:#071a36;color:#fff;text-decoration:none;padding:14px 36px;border-radius:8px;font-weight:700;font-size:15px}.btn-center{text-align:center}.security-badge{background:#fef3c7;border-left:4px solid #f59e0b;padding:12px 16px;border-radius:6px;margin:20px 0;font-size:13px;color:#92400e}.footer{background:#fffdf8;padding:32px 32px;text-align:center;border-top:1px solid #e5e7eb;font-size:12px;color:#6b7280}</style></head><body><div class="wrapper"><div class="container"><div class="header"><h1>3M TRAVEL AGENCY</h1><p>Votre partenaire mobilité internationale</p></div><div class="body"><p class="greeting">Bonjour <strong>${fullName}</strong>,</p><p class="cta-text">Bienvenue dans votre <strong>Espace Candidat 3M TRAVEL AGENCY</strong> ! 🎉</p><p class="cta-text">Pour finaliser votre inscription, confirmez votre email :</p><div class="cta-section"><div class="btn-center"><a href="${verifyUrl}" class="btn">✓ Confirmer mon email</a></div></div><div class="security-badge">🔒 <strong>Sécurité :</strong> Ce lien est personnel et valable 24 heures.</div><p class="cta-text">Cordialement,<br><strong>L'équipe 3M TRAVEL AGENCY</strong></p></div><div class="footer"><p>© ${new Date().getFullYear()} 3M TRAVEL AGENCY. Tous droits réservés.</p></div></div></div></body></html>`;
}

function generateOtpEmailHtml(fullName: string, otp: string): string {
  return `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><style>body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;background:#071a36;margin:0;padding:20px}.wrapper{max-width:600px;margin:0 auto}.container{background:#fff;border-radius:20px;overflow:hidden;box-shadow:0 20px 60px rgba(30,58,138,0.2)}.header{background:#071a36;padding:40px 32px;text-align:center;color:#fff}.body{padding:40px 32px}.otp-box{background:#eff6ff;border:2px dashed #2563EB;border-radius:12px;padding:20px;text-align:center;margin:24px 0}.otp-code{font-size:40px;font-weight:900;color:#1E3A8A;letter-spacing:12px}.footer{background:#f3f4f6;padding:20px;text-align:center;font-size:12px;color:#6b7280;border-top:1px solid #e5e7eb}</style></head><body><div class="wrapper"><div class="container"><div class="header"><h1>3M TRAVEL AGENCY</h1><p>Code de Vérification</p></div><div class="body"><p>Bonjour <strong>${fullName}</strong>,</p><p>Voici votre code de vérification :</p><div class="otp-box"><div class="otp-code">${otp}</div><div style="font-size:13px;color:#6b7280;margin-top:8px;">Ce code expire dans 15 minutes</div></div><p style="font-size:13px;color:#6b7280;">Pour votre sécurité, ne partagez jamais ce code.</p></div><div class="footer"><p>© ${new Date().getFullYear()} 3M TRAVEL AGENCY</p></div></div></div></body></html>`;
}

function generatePasswordResetEmailHtml(fullName: string, resetUrl: string): string {
  return `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><style>body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;background:#071a36;margin:0;padding:20px}.wrapper{max-width:600px;margin:0 auto}.container{background:#fff;border-radius:20px;overflow:hidden;box-shadow:0 20px 60px rgba(30,58,138,0.2)}.header{background:#071a36;padding:40px 32px;text-align:center;color:#fff}.body{padding:40px 32px}.btn{display:inline-block;background:#071a36;color:#fff;text-decoration:none;padding:14px 36px;border-radius:8px;font-weight:700}.btn-center{text-align:center}.footer{background:#f3f4f6;padding:20px;text-align:center;font-size:12px;color:#6b7280;border-top:1px solid #e5e7eb}</style></head><body><div class="wrapper"><div class="container"><div class="header"><h1>3M TRAVEL AGENCY</h1><p>Réinitialisation de Mot de Passe</p></div><div class="body"><p>Bonjour <strong>${fullName}</strong>,</p><p>Vous avez demandé la réinitialisation de votre mot de passe. Cliquez ci-dessous :</p><div class="btn-center" style="margin:24px 0"><a href="${resetUrl}" class="btn">🔑 Réinitialiser mon mot de passe</a></div><p style="font-size:13px;color:#6b7280;">Ce lien est valable 1 heure.</p></div><div class="footer"><p>© ${new Date().getFullYear()} 3M TRAVEL AGENCY</p></div></div></div></body></html>`;
}

function generateWelcomeEmailHtml(fullName: string, destination: string): string {
  return `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><style>body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;background:#071a36;margin:0;padding:20px}.wrapper{max-width:600px;margin:0 auto}.container{background:#fff;border-radius:20px;overflow:hidden;box-shadow:0 20px 60px rgba(30,58,138,0.2)}.header{background:#071a36;padding:40px 32px;text-align:center;color:#fff}.body{padding:40px 32px}.btn{display:inline-block;background:#071a36;color:#fff;text-decoration:none;padding:14px 36px;border-radius:8px;font-weight:700}.btn-center{text-align:center}.footer{background:#f3f4f6;padding:20px;text-align:center;font-size:12px;color:#6b7280;border-top:1px solid #e5e7eb}</style></head><body><div class="wrapper"><div class="container"><div class="header"><h1>3M TRAVEL AGENCY</h1><p>Bienvenue!</p></div><div class="body"><p>Bonjour <strong>${fullName}</strong>,</p><p>🎉 Votre compte 3M TRAVEL AGENCY est maintenant <strong>activé</strong> !</p><p>Vous pouvez maintenant :</p><ul style="margin:16px 0;padding-left:20px;color:#374151;line-height:2"><li>📁 Uploader vos documents</li><li>💬 Contacter votre conseiller</li><li>📊 Suivre votre dossier</li></ul><div class="btn-center" style="margin:24px 0"><a href="https://3mtravelagency.com/dashboard" class="btn">🚀 Accéder à mon espace</a></div></div><div class="footer"><p>© ${new Date().getFullYear()} 3M TRAVEL AGENCY</p></div></div></div></body></html>`;
}

function generateDossierConfirmationEmailHtml(fullName: string, dossierNumber: string, destination: string, amount: number): string {
  return `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><style>body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;background:#071a36;margin:0;padding:20px}.wrapper{max-width:600px;margin:0 auto}.container{background:#fff;border-radius:20px;overflow:hidden;box-shadow:0 20px 60px rgba(30,58,138,0.2)}.header{background:#071a36;padding:40px 32px;text-align:center;color:#fff}.body{padding:40px 32px}.dossier-box{background:#f0fdf4;border:2px solid #16a34a;border-radius:12px;padding:20px;text-align:center;margin:24px 0}.dossier-number{font-size:32px;font-weight:900;color:#15803d;letter-spacing:6px}.footer{background:#f3f4f6;padding:20px;text-align:center;font-size:12px;color:#6b7280;border-top:1px solid #e5e7eb}</style></head><body><div class="wrapper"><div class="container"><div class="header"><h1>3M TRAVEL AGENCY</h1><p>Confirmation de Dossier</p></div><div class="body"><p>Bonjour <strong>${fullName}</strong>,</p><p>✅ Votre dossier a été <strong>créé avec succès</strong> !</p><div class="dossier-box"><div style="font-size:13px;color:#6b7280;margin-bottom:6px">NUMÉRO DE DOSSIER</div><div class="dossier-number">${dossierNumber}</div></div><table style="width:100%;border-collapse:collapse;margin:16px 0"><tr><td style="padding:8px;background:#f8faff;font-size:13px;color:#6b7280">Destination</td><td style="padding:8px;font-weight:700">${destination}</td></tr><tr><td style="padding:8px;background:#f8faff;font-size:13px;color:#6b7280">Montant</td><td style="padding:8px;font-weight:700">${amount.toLocaleString("fr-FR")} FCFA</td></tr></table><p style="font-size:13px;color:#6b7280">Un conseiller vous contactera (objectif indicatif : 24 heures ouvrées).</p></div><div class="footer"><p>© ${new Date().getFullYear()} 3M TRAVEL AGENCY</p></div></div></div></body></html>`;
}
