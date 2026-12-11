/**
 * Publie les documents scannés / remis en agence vers le dossier opérationnel
 * (case_documents) pour qu’ils soient visibles dans l’espace client
 * (CaseDocumentsPanel + checklist dynamique pays × visa).
 */

import { desc, eq, sql } from "drizzle-orm";
import {
  agencyDossierDocuments,
  agencyDossiers,
  agencyDossierHistory,
  candidates,
} from "../../drizzle/schema";
import {
  caseActivityLogs,
  caseDocuments,
  cases,
  clientNotifications,
  documentRequirements,
} from "../../drizzle/caseTrackingSchema";
import { agencyDossierReference } from "../../shared/caseReference";
import { buildCountryProcedureDocumentChecklist } from "../../shared/countryProcedureChecklist";
import type { getDb } from "../db";
import { notifyAgencyDocumentsPublishedWhatsApp } from "./clientWhatsAppNotify";
import { seedCountryProcedureChecklist } from "./seedCountryProcedureCase";
import { ADMIN_AUTO_VALIDATION_NOTE, isAgencyDepositedSource } from "../../shared/adminDeposit";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

const AGENCY_TYPE_LABELS: Record<string, string> = {
  passport: "Passeport",
  passeport: "Passeport",
  cv: "CV",
  diploma: "Diplôme",
  diplome: "Diplôme",
  birth_certificate: "Acte de naissance",
  extrait_naissance: "Acte de naissance",
  employment_contract: "Contrat de travail",
  bank_statement: "Relevé bancaire",
  proof_of_residence: "Justificatif de domicile",
  justificatif_domicile: "Justificatif de domicile",
  insurance: "Assurance",
  photo: "Photo d’identité",
  releve_notes: "Relevés de notes",
  casier_judiciaire: "Casier judiciaire",
  justificatif_paiement: "Justificatif de paiement",
  document_remis_main_propre: "Document remis en main propre",
  decharge_remise_main_propre: "Décharge de remise",
  other: "Autre pièce",
  autre: "Autre pièce",
};

export function agencyDocumentDisplayType(documentType: string, documentName?: string | null): string {
  const key = String(documentType || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");
  const fromName = String(documentName || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  if (fromName.includes("passeport") || fromName.includes("passport")) return "Passeport";
  if (/(^|[^a-z])cv([^a-z]|$)/.test(fromName) || fromName.includes("curriculum")) return "CV";
  if (fromName.includes("diplome") || fromName.includes("diploma") || fromName.includes("licence")) return "Diplôme";
  if (key && key !== "other" && key !== "autre" && AGENCY_TYPE_LABELS[key]) return AGENCY_TYPE_LABELS[key];
  if (AGENCY_TYPE_LABELS[key]) return AGENCY_TYPE_LABELS[key];
  const cleaned = String(documentType || "").replace(/[_-]+/g, " ").trim();
  return cleaned ? cleaned.charAt(0).toUpperCase() + cleaned.slice(1) : "Pièce agence";
}

/** Extrait la clé de stockage depuis une URL `/manus-storage/...` ou un chemin relatif. */
export function fileKeyFromDocumentUrl(documentUrl: string | null | undefined): string | null {
  const raw = String(documentUrl || "").trim();
  if (!raw) return null;
  const marker = "/manus-storage/";
  const idx = raw.indexOf(marker);
  if (idx >= 0) return decodeURIComponent(raw.slice(idx + marker.length).split("?")[0] || "").trim() || null;
  if (raw.startsWith("agency-dossiers/") || raw.startsWith("case-documents/") || raw.startsWith("admin-documents/")) {
    return raw.split("?")[0];
  }
  return null;
}

export function mapAgencyVerificationToReviewStatus(
  status: string | null | undefined,
): "received" | "pending" | "approved" | "rejected" {
  const value = String(status || "").toLowerCase();
  if (value === "verified" || value === "approved") return "approved";
  if (value === "rejected" || value === "refuse") return "rejected";
  if (value === "pending") return "pending";
  return "received";
}

function fold(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function requirementMatchesDocument(requirementType: string, documentType: string): boolean {
  const left = fold(requirementType);
  const right = fold(documentType);
  if (!left || !right) return false;
  if (left === right) return true;
  if (left.includes(right) || right.includes(left)) return true;
  const tokens = right.split(" ").filter((token) => token.length >= 3);
  return tokens.length > 0 && tokens.every((token) => left.includes(token));
}

export function parseDocumentsReceivedList(raw?: string | null): string[] {
  if (!raw?.trim()) return [];
  return Array.from(
    new Set(
      raw
        .split(/[,;\n|/]+/)
        .map((item) => item.replace(/\s+/g, " ").trim())
        .filter((item) => item.length >= 2 && item.length <= 100),
    ),
  ).slice(0, 30);
}

type AgencyOperationalCase = {
  id: number;
  caseNumber: string;
  candidateId: number | null;
  destination: string | null;
  visaType: string | null;
  fullName: string;
  phone: string | null;
  email: string;
};

async function ensureAgencyCaseWithCandidate(
  db: Db,
  agencyDossierId: number,
  options?: { createCaseIfMissing?: boolean },
): Promise<AgencyOperationalCase | null> {
  const createCaseIfMissing = options?.createCaseIfMissing !== false;
  const [dossier] = await db.select().from(agencyDossiers).where(eq(agencyDossiers.id, agencyDossierId)).limit(1);
  if (!dossier) throw new Error(`Dossier agence #${agencyDossierId} introuvable.`);

  const [candidate] = await db
    .select({ id: candidates.id, phone: candidates.phone })
    .from(candidates)
    .where(sql`LOWER(TRIM(${candidates.email})) = LOWER(TRIM(${dossier.email}))`)
    .limit(1);

  let [operational] = await db
    .select()
    .from(cases)
    .where(eq(cases.legacyAgencyDossierId, agencyDossierId))
    .limit(1);

  if (!operational) {
    if (!createCaseIfMissing) return null;
    const caseNumber = agencyDossierReference(agencyDossierId);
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
    [operational] = await db
      .select()
      .from(cases)
      .where(eq(cases.legacyAgencyDossierId, agencyDossierId))
      .limit(1);
    if (!operational) throw new Error(`Création du dossier opérationnel impossible pour agence #${agencyDossierId}.`);
  } else if (candidate?.id && operational.candidateId !== candidate.id) {
    await db.update(cases).set({ candidateId: candidate.id }).where(eq(cases.id, operational.id));
    operational = { ...operational, candidateId: candidate.id };
  }

  return {
    id: operational.id,
    caseNumber: operational.caseNumber,
    candidateId: operational.candidateId ?? candidate?.id ?? null,
    destination: dossier.destination,
    visaType: dossier.visaType,
    fullName: dossier.fullName,
    phone: dossier.phone || candidate?.phone || null,
    email: dossier.email,
  };
}

export type PublishAgencyDocumentsResult = {
  caseId: number | null;
  caseNumber: string | null;
  candidateId: number | null;
  published: number;
  /** Pièces déjà présentes dont le reviewStatus / exigence a été rafraîchi. */
  updated: number;
  skipped: number;
  totalScanned: number;
  checklistAdded: number;
  checklistLabel: string;
  whatsappSent: boolean;
  reason?: "ok" | "no_case" | "no_files";
};

/**
 * Miroir des pièces agency_dossier_documents → case_documents + alignement checklist.
 * Idempotent : ne republie pas un fichier déjà présent (même fileKey ou même nom+type),
 * mais rafraîchit le reviewStatus si la vérification admin a changé.
 * Avec createCaseIfMissing:false : no-op si aucun dossier ops (n’écrit pas le statut dossier).
 */
export async function publishAgencyDocumentsToCase(
  db: Db,
  input: {
    agencyDossierId: number;
    actorAdminId?: number | null;
    actorEmail?: string | null;
    documentIds?: number[];
    notify?: boolean;
    /** Défaut true (upload / publication manuelle). false = sync statut sans créer de case. */
    createCaseIfMissing?: boolean;
  },
): Promise<PublishAgencyDocumentsResult> {
  const createCaseIfMissing = input.createCaseIfMissing !== false;
  const operational = await ensureAgencyCaseWithCandidate(db, input.agencyDossierId, { createCaseIfMissing });
  if (!operational) {
    return {
      caseId: null,
      caseNumber: null,
      candidateId: null,
      published: 0,
      updated: 0,
      skipped: 0,
      totalScanned: 0,
      checklistAdded: 0,
      checklistLabel: "Procédure standard",
      whatsappSent: false,
      reason: "no_case",
    };
  }

  let checklistAdded = 0;
  let checklistLabel = "Procédure standard";
  try {
    const seeded = await seedCountryProcedureChecklist(db, {
      source: "agency",
      id: input.agencyDossierId,
      destination: operational.destination || "Général",
      visaType: operational.visaType || "Autre",
      actorAdminId: input.actorAdminId ?? null,
    });
    checklistAdded = seeded.added;
    checklistLabel = seeded.label;
  } catch (error) {
    console.error("[publishAgencyDocumentsToCase] seed checklist:", error);
  }

  const scanned = await db
    .select()
    .from(agencyDossierDocuments)
    .where(eq(agencyDossierDocuments.dossierId, input.agencyDossierId))
    .orderBy(desc(agencyDossierDocuments.createdAt));

  const selected = input.documentIds?.length
    ? scanned.filter((doc) => input.documentIds!.includes(doc.id))
    : scanned;

  if (!selected.length) {
    return {
      caseId: operational.id,
      caseNumber: operational.caseNumber,
      candidateId: operational.candidateId,
      published: 0,
      updated: 0,
      skipped: 0,
      totalScanned: 0,
      checklistAdded,
      checklistLabel,
      whatsappSent: false,
      reason: "no_files",
    };
  }

  const existing = await db
    .select({
      id: caseDocuments.id,
      fileName: caseDocuments.fileName,
      fileKey: caseDocuments.fileKey,
      documentType: caseDocuments.documentType,
      reviewStatus: caseDocuments.reviewStatus,
    })
    .from(caseDocuments)
    .where(eq(caseDocuments.caseId, operational.id));

  const existingKeys = new Map<string, (typeof existing)[number]>();
  for (const item of existing) {
    const key = String(item.fileKey || "").trim();
    if (key) existingKeys.set(key, item);
  }
  const existingNames = new Map<string, (typeof existing)[number]>(
    existing.map((item) => [`${fold(item.documentType)}::${fold(item.fileName)}`, item] as const),
  );

  const requirements = await db
    .select()
    .from(documentRequirements)
    .where(eq(documentRequirements.caseId, operational.id));

  let published = 0;
  let updated = 0;
  let skipped = 0;

  for (const doc of selected) {
    const displayType = agencyDocumentDisplayType(doc.documentType, doc.documentName);
    const fileKey = fileKeyFromDocumentUrl(doc.documentUrl);
    const nameKey = `${fold(displayType)}::${fold(doc.documentName)}`;
    const matchedExisting = (fileKey && existingKeys.get(fileKey)) || existingNames.get(nameKey) || null;
    // Remise ou scannée par l'agence : validée d'office (sauf refus d'un conseiller), y compris les pièces déposées avant cette règle.
    if (isAgencyDepositedSource(doc.source) && String(doc.verificationStatus ?? "").toLowerCase() === "pending") {
      await db.update(agencyDossierDocuments).set({ verificationStatus: "verified", verificationComment: doc.verificationComment || ADMIN_AUTO_VALIDATION_NOTE }).where(eq(agencyDossierDocuments.id, doc.id));
      doc.verificationStatus = "verified";
    }
    const reviewStatus = mapAgencyVerificationToReviewStatus(doc.verificationStatus);

    if (matchedExisting) {
      const needsReviewRefresh = matchedExisting.reviewStatus !== reviewStatus
        && (reviewStatus === "approved" || reviewStatus === "rejected" || reviewStatus === "pending");
      if (needsReviewRefresh && matchedExisting.id > 0) {
        const statusNote = doc.verificationComment
          || (reviewStatus === "approved"
            ? "Document validé en agence et aligné dans le coffre."
            : reviewStatus === "rejected"
              ? "Document refusé en agence et aligné dans le coffre."
              : "Statut documentaire aligné depuis la pièce agence.");
        await db
          .update(caseDocuments)
          .set({
            reviewStatus,
            reviewNote: statusNote,
            reviewedAt: reviewStatus === "approved" || reviewStatus === "rejected" ? new Date() : null,
          })
          .where(eq(caseDocuments.id, matchedExisting.id));
        matchedExisting.reviewStatus = reviewStatus;
        updated += 1;

        const matchedRequirement = requirements.find(
          (requirement) =>
            requirement.status !== "waived"
            && requirementMatchesDocument(requirement.documentType, displayType),
        );
        if (matchedRequirement) {
          const nextStatus = reviewStatus === "approved"
            ? "approved"
            : reviewStatus === "rejected"
              ? "rejected"
              : reviewStatus === "pending"
                ? "pending"
                : "received";
          if (matchedRequirement.status !== nextStatus) {
            await db
              .update(documentRequirements)
              .set({
                status: nextStatus,
                validatedAt: nextStatus === "approved" ? new Date() : null,
                rejectedAt: nextStatus === "rejected" ? new Date() : null,
              })
              .where(eq(documentRequirements.id, matchedRequirement.id));
            matchedRequirement.status = nextStatus;
          }
        }
      } else {
        skipped += 1;
      }
      continue;
    }

    const versionRows = existing.filter((item) => fold(item.documentType) === fold(displayType));
    await db.insert(caseDocuments).values({
      caseId: operational.id,
      candidateId: operational.candidateId,
      documentType: displayType,
      fileName: doc.documentName,
      fileKey,
      mimeType: null,
      fileSizeBytes: doc.fileSize ?? null,
      uploadedByRole: doc.source === "admin_upload" ? "admin" : "agency",
      reviewStatus,
      reviewNote: doc.verificationComment
        || (doc.source === "agency_scan"
          ? "Document scanné en agence et publié dans l’espace client."
          : "Document remis en agence et publié dans l’espace client."),
      versionNo: versionRows.length + 1,
      uploadedAt: doc.createdAt ?? new Date(),
      reviewedAt: reviewStatus === "approved" || reviewStatus === "rejected" ? new Date() : null,
    });

    const inserted = {
      id: 0,
      fileName: doc.documentName,
      fileKey,
      documentType: displayType,
      reviewStatus,
    };
    if (fileKey) existingKeys.set(fileKey, inserted);
    existingNames.set(nameKey, inserted);
    existing.push(inserted);
    published += 1;

    const matchedRequirement = requirements.find(
      (requirement) =>
        requirement.status !== "approved"
        && requirement.status !== "waived"
        && requirementMatchesDocument(requirement.documentType, displayType),
    );
    if (matchedRequirement) {
      const nextStatus = reviewStatus === "approved" ? "approved" : reviewStatus === "rejected" ? "rejected" : "received";
      await db
        .update(documentRequirements)
        .set({
          status: nextStatus,
          validatedAt: nextStatus === "approved" ? new Date() : null,
          rejectedAt: nextStatus === "rejected" ? new Date() : null,
        })
        .where(eq(documentRequirements.id, matchedRequirement.id));
      matchedRequirement.status = nextStatus;
    }
  }

  // Chaque pièce remise en agence apparaît dans la liste des pièces du dossier (et dans le suivi du candidat), sans validation préalable.
  try {
    const { ensureRequirementsForDocuments } = await import("./caseDocumentRequirements");
    await ensureRequirementsForDocuments(db, operational.id);
  } catch (error) {
    console.warn("[publishAgencyDocumentsToCase] lignes de pièces non créées", error instanceof Error ? error.message : error);
  }

  let whatsappSent = false;
  if (published > 0 || updated > 0) {
    const parts: string[] = [];
    if (published > 0) parts.push(`${published} publié(s)`);
    if (updated > 0) parts.push(`${updated} statut(s) aligné(s)`);
    await db.insert(caseActivityLogs).values({
      caseId: operational.id,
      actorRole: "admin",
      actorId: input.actorAdminId ?? null,
      actionType: updated > 0 && published === 0
        ? "agency_documents_status_synced_to_client"
        : "agency_documents_published_to_client",
      entityType: "agency_dossier",
      entityId: String(input.agencyDossierId),
      description: `Espace client ${operational.caseNumber} : ${parts.join(", ")} · checklist ${checklistLabel}.`,
    });
    if (published > 0) {
      await db.insert(agencyDossierHistory).values({
        dossierId: input.agencyDossierId,
        action: "documents_published_to_client",
        changedBy: input.actorEmail || "admin",
        oldValue: null,
        newValue: JSON.stringify({ published, updated, skipped, caseNumber: operational.caseNumber }),
        details: "Documents scannés envoyés vers l’espace client",
      });
    }

    if (published > 0 && input.notify !== false) {
      if (operational.candidateId) {
        try {
          await db.insert(clientNotifications).values({
            candidateId: operational.candidateId,
            caseId: operational.id,
            type: "agency_documents_published",
            title: published === 1
              ? "Un document remis en agence est disponible"
              : `${published} documents remis en agence sont disponibles`,
            body: published === 1
              ? "Votre conseiller a publié dans votre espace un document scanné lors de votre passage en agence. Consultez l’onglet Documents."
              : `Votre conseiller a publié ${published} documents scannés lors de votre passage en agence. Consultez l’onglet Documents.`,
            actionUrl: "/mon-espace?section=documents",
            isRead: false,
          });
        } catch (error) {
          console.warn("[publishAgencyDocumentsToCase] notification:", error instanceof Error ? error.message : error);
        }
      }

      // E-mail en plus de la cloche et du WhatsApp : le candidat qui ne se connecte pas apprend qu'un document l'attend.
      if (operational.candidateId && operational.email) {
        try {
          const { sendEmail } = await import("../_core/email");
          const siteUrl = (process.env.SITE_URL || "https://www.3mtravelagency.com").replace(/\/+$/, "");
          const safeName = operational.fullName.replace(/[&<>"']/g, "");
          await sendEmail({
            to: operational.email,
            subject: published === 1 ? `Un document est disponible dans votre espace — ${operational.caseNumber}` : `${published} documents sont disponibles dans votre espace — ${operational.caseNumber}`,
            html: `<p>Bonjour ${safeName},</p><p>${published === 1 ? "Votre conseiller a publié un document dans votre espace 3M TRAVEL AGENCY." : `Votre conseiller a publié ${published} documents dans votre espace 3M TRAVEL AGENCY.`}</p><p><a href="${siteUrl}/mon-espace?section=documents">Ouvrir l’onglet Documents de mon espace</a></p>`,
          });
        } catch (error) {
          console.warn("[publishAgencyDocumentsToCase] e-mail:", error instanceof Error ? error.message : error);
        }
      }

      const whatsapp = await notifyAgencyDocumentsPublishedWhatsApp({
        phone: operational.phone,
        candidateName: operational.fullName,
        documentCount: published,
        dossierNumber: operational.caseNumber,
      });
      whatsappSent = whatsapp.sent;
      if (whatsapp.attempted && !whatsapp.sent) {
        console.warn("[publishAgencyDocumentsToCase] WhatsApp:", whatsapp.error);
      } else if (whatsapp.sent) {
        try {
          await db.insert(caseActivityLogs).values({
            caseId: operational.id,
            actorRole: "system",
            actorId: null,
            actionType: "whatsapp_documents_published",
            entityType: "agency_dossier",
            entityId: String(input.agencyDossierId),
            description: `WhatsApp envoyé (${whatsapp.phoneE164}) : documents publiés dans l’espace client.`,
          });
        } catch {
          /* journal non bloquant */
        }
      }
    }
  }

  return {
    caseId: operational.id,
    caseNumber: operational.caseNumber,
    candidateId: operational.candidateId,
    published,
    updated,
    skipped,
    totalScanned: selected.length,
    checklistAdded,
    checklistLabel,
    whatsappSent,
    reason: "ok",
  };
}

/** Aperçu checklist pays × visa pour l’UI admin (sans I/O). */
export function previewCountryVisaChecklist(input: {
  destination?: string | null;
  visaType?: string | null;
  documentsReceived?: string | null;
}) {
  return buildCountryProcedureDocumentChecklist({
    destination: input.destination,
    procedureType: input.visaType,
    customDocuments: parseDocumentsReceivedList(input.documentsReceived),
  });
}
