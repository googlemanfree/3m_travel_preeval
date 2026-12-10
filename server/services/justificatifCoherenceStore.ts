/**
 * Collecte, pour un candidat, ce qu'il faut au contrôle « déclaré ↔ justificatifs » (shared/justificatifCoherence.ts).
 * Lecture seule ; chaque source est facultative : une table absente ou une requête en échec n'empêche jamais d'ouvrir la fiche.
 * Aucune donnée n'est envoyée à un service externe.
 */
import { and, desc, eq, sql } from "drizzle-orm";
import { agencyDossierDocuments, agencyDossiers, candidateFiles, caseDocuments, cases, clientDocuments, documentRequirements } from "../../drizzle/schema";
import { buildCoherenceReport, type CoherenceDocument, type CoherenceInput, type CoherenceReport } from "../../shared/justificatifCoherence";
import { parsePassportIdentity } from "../../shared/passportIdentity";
import { logger } from "../_core/logger";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyDb = any;

async function optional<T>(label: string, run: () => PromiseLike<T>, fallback: T): Promise<T> {
  try { return (await run()) ?? fallback; } catch (error) {
    logger.warn("[justificatifCoherence] source indisponible", { source: label, error: error instanceof Error ? error.message : String(error) });
    return fallback;
  }
}

/** Dates et titulaire extraits au classement (`{ expiryDate, issueDate, holderName }`), quelle que soit la forme stockée. */
export function extractedDocumentFacts(raw: unknown): Pick<CoherenceDocument, "expiryDate" | "issueDate" | "holderName"> {
  let value: unknown = raw;
  if (typeof raw === "string") { try { value = JSON.parse(raw); } catch { return {}; } }
  if (!value || typeof value !== "object") return {};
  const record = value as Record<string, unknown>;
  const text = (key: string) => (typeof record[key] === "string" && String(record[key]).trim() ? String(record[key]).trim() : null);
  return { expiryDate: text("expiryDate"), issueDate: text("issueDate"), holderName: text("holderName") };
}

export type CoherenceSubject = {
  candidate: { id: number; email: string; fullName?: string | null; dateOfBirth?: string | null };
  evaluation?: CoherenceInput["evaluation"];
  draft?: CoherenceInput["draft"];
  /** Injection pour les tests : verdict « CV au nom du candidat ». */
  cvOwner?: CoherenceInput["cvOwner"];
  now?: Date;
};

export async function loadCoherenceReport(db: AnyDb, subject: CoherenceSubject): Promise<CoherenceReport> {
  const { candidate } = subject;
  const email = String(candidate.email || "").trim().toLowerCase();
  const [files, agencyDocs, caseDocs, clientDocs, requested] = await Promise.all([
    optional("candidate_files", () => db.select({ type: candidateFiles.fileType, name: candidateFiles.fileName, status: candidateFiles.status, extractedData: candidateFiles.extractedData, uploadedAt: candidateFiles.uploadedAt }).from(candidateFiles).where(eq(candidateFiles.candidateId, candidate.id)).orderBy(desc(candidateFiles.uploadedAt)).limit(200), [] as any[]),
    optional("agency_dossier_documents", () => db.select({ type: agencyDossierDocuments.documentType, name: agencyDossierDocuments.documentName, status: agencyDossierDocuments.verificationStatus }).from(agencyDossierDocuments).innerJoin(agencyDossiers, eq(agencyDossierDocuments.dossierId, agencyDossiers.id)).where(sql`LOWER(${agencyDossiers.email}) = ${email}`).limit(200), [] as any[]),
    optional("case_documents", () => db.select({ type: caseDocuments.documentType, name: caseDocuments.fileName, status: caseDocuments.reviewStatus }).from(caseDocuments).where(eq(caseDocuments.candidateId, candidate.id)).limit(200), [] as any[]),
    optional("client_documents", () => db.select({ type: clientDocuments.documentType, name: clientDocuments.documentName, status: clientDocuments.verificationStatus, extractedData: clientDocuments.extractedData }).from(clientDocuments).where(sql`LOWER(${clientDocuments.candidateEmail}) = ${email}`).limit(200), [] as any[]),
    optional("document_requirements", () => db.select({ documentType: documentRequirements.documentType, status: documentRequirements.status }).from(documentRequirements).innerJoin(cases, eq(documentRequirements.caseId, cases.id)).where(and(eq(cases.candidateId, candidate.id), eq(documentRequirements.isRequired, true))).limit(100), [] as any[]),
  ]);

  // Identité du passeport : saisie par un agent sur le passeport le plus récent non refusé.
  const passportFile = (files as any[]).find((file) => file.type === "passeport" && file.status !== "rejected" && parsePassportIdentity(file.extractedData));
  const passportIdentity = passportFile ? parsePassportIdentity(passportFile.extractedData) : null;

  const documents: CoherenceDocument[] = [
    ...(files as any[]).map((file) => ({ type: file.type, name: file.name, status: file.status, ...(parsePassportIdentity(file.extractedData) ? {} : extractedDocumentFacts(file.extractedData)) })),
    ...(agencyDocs as any[]).map((doc) => ({ type: doc.type, name: doc.name, status: doc.status })),
    ...(caseDocs as any[]).map((doc) => ({ type: doc.type, name: doc.name, status: doc.status })),
    ...(clientDocs as any[]).map((doc) => ({ type: doc.type, name: doc.name, status: doc.status, ...extractedDocumentFacts(doc.extractedData) })),
  ];

  // Verdict « le CV est celui du candidat » (déjà affiché dans la 360, mis en cache 30 jours par fichier).
  const cvOwner = subject.cvOwner !== undefined
    ? subject.cvOwner
    : await optional("cv_owner", async () => {
      if (!email || !candidate.fullName) return null;
      const { checkCvOwner } = await import("./cvOwnerCheck");
      const result = await checkCvOwner(db, { email, fullName: candidate.fullName });
      return { status: result.status, headerName: result.headerName };
    }, null as CoherenceInput["cvOwner"]);

  return buildCoherenceReport({
    account: { fullName: candidate.fullName, dateOfBirth: candidate.dateOfBirth },
    evaluation: subject.evaluation ?? null,
    draft: subject.draft ?? null,
    documents,
    passportIdentity,
    cvOwner,
    requested: requested as Array<{ documentType: string; status: string }>,
    today: subject.now ?? new Date(),
  });
}
