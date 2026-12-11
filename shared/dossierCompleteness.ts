/**
 * Score de complétude d'un dossier : part des pièces de la checklist pays + procédure qui sont déposées (reçues ou validées).
 * Même grille que la fiche 360 (summarizeCountryProcedureChecklist) : aucun chiffre inventé, le score se recalcule à partir des pièces réelles.
 * Fonctions pures, partagées par le serveur (liste des candidats) et le navigateur (affichage).
 */
import { summarizeCountryProcedureChecklist, type ChecklistDocumentMatch } from "./countryProcedureChecklist";

export type CompletenessSources = {
  /** Pièces du dossier opérationnel (case_documents). */
  caseDocuments?: Array<{ documentType: string | null; fileName: string | null; reviewStatus: string | null }>;
  /** Pièces de la checklist du dossier (document_requirements). Une pièce « à fournir » (pending) n'est PAS une pièce reçue. */
  requirements?: Array<{ documentType: string | null; status: string | null }>;
  /** Documents déposés sur le dossier en ligne (client_documents). */
  clientDocuments?: Array<{ documentType: string | null; documentName: string | null; verificationStatus: string | null; status: string | null }>;
  /** Documents du dossier agence (agency_dossier_documents). */
  agencyDocuments?: Array<{ documentType: string | null; documentName: string | null; verificationStatus: string | null }>;
  /** Fichiers de l'espace candidat (candidate_files). */
  candidateFiles?: Array<{ fileType: string | null; fileName: string | null; status: string | null }>;
};

/** Toutes les pièces connues d'un dossier, au format attendu par la checklist. Les pièces seulement demandées (pending) sont écartées. */
export function completenessDocumentMatches(sources: CompletenessSources): ChecklistDocumentMatch[] {
  return [
    ...(sources.caseDocuments ?? []).map((document) => ({ documentType: document.documentType, documentName: document.fileName, verificationStatus: document.reviewStatus === "correction_required" ? "rejected" : document.reviewStatus, status: document.reviewStatus })),
    ...(sources.requirements ?? []).filter((requirement) => requirement.status && requirement.status !== "pending").map((requirement) => ({ documentType: requirement.documentType, documentName: requirement.documentType, verificationStatus: requirement.status, status: requirement.status })),
    ...(sources.clientDocuments ?? []).map((document) => ({ documentType: document.documentType, documentName: document.documentName, verificationStatus: document.verificationStatus === "pending" ? null : document.verificationStatus, status: document.status })),
    ...(sources.agencyDocuments ?? []).map((document) => ({ documentType: document.documentType, documentName: document.documentName, verificationStatus: document.verificationStatus, status: document.verificationStatus })),
    ...(sources.candidateFiles ?? []).map((file) => ({ documentType: file.fileType, documentName: file.fileName, verificationStatus: file.status, status: file.status })),
  ];
}

export type CompletenessTone = "complete" | "advanced" | "partial" | "low";

export type DossierCompleteness = {
  /** Pièces reçues ou validées / pièces de la checklist, arrondi à l'entier. */
  percent: number;
  done: number;
  verified: number;
  total: number;
  missing: string[];
  toReplace: string[];
  tone: CompletenessTone;
  /** Libellé de la procédure retenue pour la grille (ex. « Visa de travail »). */
  procedure: string;
};

export function completenessTone(percent: number, toReplace = 0): CompletenessTone {
  if (percent >= 100 && toReplace === 0) return "complete";
  if (percent >= 70) return "advanced";
  if (percent >= 35) return "partial";
  return "low";
}

/** Complétude d'un dossier à partir de sa destination, de son type de procédure et de ses pièces. null si la grille est vide. */
export function computeDossierCompleteness(input: { destination?: string | null; procedureType?: string | null } & CompletenessSources): DossierCompleteness | null {
  const destination = input.destination && !/non sp[ée]cifi/i.test(input.destination) ? input.destination : null;
  const procedureType = input.procedureType && !/non sp[ée]cifi/i.test(input.procedureType) ? input.procedureType : null;
  const snapshot = summarizeCountryProcedureChecklist({ destination, procedureType, documents: completenessDocumentMatches(input) });
  if (!snapshot.total) return null;
  const missing = snapshot.lines.filter((line) => line.state === "missing").map((line) => line.documentType);
  const toReplace = snapshot.lines.filter((line) => line.state === "replace").map((line) => line.documentType);
  const done = snapshot.received + snapshot.verified;
  return { percent: snapshot.percent, done, verified: snapshot.verified, total: snapshot.total, missing, toReplace, tone: completenessTone(snapshot.percent, toReplace.length), procedure: snapshot.procedure };
}

export const COMPLETENESS_TONE_CLASSES: Record<CompletenessTone, { bar: string; text: string }> = {
  complete: { bar: "bg-emerald-600", text: "text-emerald-800" },
  advanced: { bar: "bg-sky-600", text: "text-sky-900" },
  partial: { bar: "bg-amber-500", text: "text-amber-900" },
  low: { bar: "bg-rose-500", text: "text-rose-800" },
};

/** Infobulle : ce qui est compté et ce qui manque, sans jargon. */
export function completenessTitle(value: DossierCompleteness): string {
  const parts = [`${value.done} pièce(s) déposée(s) sur ${value.total} (grille ${value.procedure}), dont ${value.verified} validée(s).`];
  if (value.missing.length) parts.push(`Manquantes : ${value.missing.slice(0, 6).join(", ")}${value.missing.length > 6 ? "…" : ""}.`);
  if (value.toReplace.length) parts.push(`À remplacer : ${value.toReplace.join(", ")}.`);
  return parts.join(" ");
}
