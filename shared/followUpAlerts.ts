/**
 * Alertes de relance (administration) : dossiers bloqués depuis N jours, avec la raison du blocage et la relance prête.
 *
 * Deux raisons, calculées uniquement à partir des données réelles du dossier :
 *  - « pièces manquantes » : dossier ouvert qui attend des pièces du candidat (pièces « à fournir » ou « à corriger » dans la
 *    checklist du dossier, ou statut « documents attendus »), sans mouvement depuis N jours ;
 *  - « réponse université en attente » : candidature études déposée auprès de l'établissement, sans nouvelle depuis N jours.
 *
 * Le calcul est ici (fonctions pures, testées sans base) ; le serveur charge les lignes (server/routers/followUpAlerts.ts).
 * Les messages ne contiennent jamais de mot de passe, de montant ni de coordonnées d'une autre personne.
 */
import { buildMessageVariables, buildMissingDocumentsMessage } from "./messageVariables";
import { CLOSED_STAGES, lastActionAt } from "./adminTracking";
import { dossierStageOf, dossierStatusLabel } from "./dossierStages";

const DAY = 24 * 60 * 60 * 1000;

/** Seuils proposés (jours sans mouvement). 7 jours = seuil du rapport hebdomadaire et du tableau de suivi. */
export const FOLLOW_UP_DAY_OPTIONS = [3, 7, 14, 30] as const;
export const DEFAULT_FOLLOW_UP_DAYS = 7;

/** Statuts qui veulent dire « on attend des pièces du candidat ». */
export const DOCUMENTS_AWAITED_STATUSES = ["en_attente_documents", "documents_requis", "paye"] as const;

export type FollowUpKind = "missing_documents" | "university_pending";
export const FOLLOW_UP_KIND_LABELS: Record<FollowUpKind, string> = {
  missing_documents: "Pièces manquantes",
  university_pending: "Réponse université en attente",
};

type DateLike = Date | string | null | undefined;
const time = (value: DateLike): number | null => {
  if (!value) return null;
  const ms = new Date(value).getTime();
  return Number.isFinite(ms) ? ms : null;
};

export type FollowUpDossierInput = {
  ref: string;
  reference: string;
  fullName: string;
  status: string;
  destination: string | null;
  createdAt: DateLike;
  lastStatusAt: DateLike;
  updatedAt: DateLike;
  /** Pièces « à fournir » ou « à corriger » de la checklist du dossier (document_requirements). */
  missingDocuments: string[];
  /** Dernière activité sur ces pièces (demande, dépôt, décision) : un dépôt récent du candidat n'est pas un blocage. */
  lastDocumentActivityAt?: DateLike;
};

export type FollowUpStudyInput = {
  applicationId: number;
  candidateId: number;
  candidateName: string;
  institutionName: string;
  programName: string;
  intakeLabel: string;
  institutionReference: string | null;
  status: string;
  lastStatusAt: DateLike;
  submittedAt: DateLike;
};

export type FollowUpAlert = {
  id: string;
  kind: FollowUpKind;
  /** Référence de la fiche 360 (« online_12 », « agency_4 », « account_7 »). */
  ref: string;
  /** Clé du journal des relances (« online_12 », « study_5 »). */
  relanceKey: string;
  reference: string;
  fullName: string;
  destination: string | null;
  statusLabel: string;
  idleDays: number;
  missingDocuments: string[];
  study: { applicationId: number; institutionName: string; programName: string; intakeLabel: string; institutionReference: string | null } | null;
};

export function buildFollowUpAlerts(input: { now: Date; staleDays: number; dossiers: FollowUpDossierInput[]; studyApplications: FollowUpStudyInput[]; limit?: number }): { alerts: FollowUpAlert[]; counts: Record<FollowUpKind, number> } {
  const now = input.now.getTime();
  const staleBefore = now - input.staleDays * DAY;
  const alerts: FollowUpAlert[] = [];

  for (const dossier of input.dossiers) {
    const stage = dossierStageOf(dossier.status);
    if (CLOSED_STAGES.includes(stage)) continue;
    const awaited = (DOCUMENTS_AWAITED_STATUSES as readonly string[]).includes(String(dossier.status ?? "").trim());
    const missing = Array.from(new Set(dossier.missingDocuments.map((name) => name.trim()).filter(Boolean)));
    if (!missing.length && !awaited) continue;
    const last = Math.max(lastActionAt(dossier) ?? 0, time(dossier.lastDocumentActivityAt) ?? 0);
    if (!last || last > staleBefore) continue;
    alerts.push({
      id: `docs:${dossier.ref}`, kind: "missing_documents", ref: dossier.ref, relanceKey: dossier.ref, reference: dossier.reference, fullName: dossier.fullName,
      destination: dossier.destination, statusLabel: dossierStatusLabel(dossier.status), idleDays: Math.floor((now - last) / DAY), missingDocuments: missing, study: null,
    });
  }

  for (const application of input.studyApplications) {
    if (application.status !== "submitted_to_institution") continue;
    const last = time(application.lastStatusAt) ?? time(application.submittedAt);
    if (last === null || last > staleBefore) continue;
    alerts.push({
      id: `study:${application.applicationId}`, kind: "university_pending", ref: `account_${application.candidateId}`, relanceKey: `study_${application.applicationId}`,
      reference: application.institutionReference ? `Réf. établissement ${application.institutionReference}` : `Candidature études n° ${application.applicationId}`,
      fullName: application.candidateName, destination: null, statusLabel: "Déposée auprès de l'établissement", idleDays: Math.floor((now - last) / DAY), missingDocuments: [],
      study: { applicationId: application.applicationId, institutionName: application.institutionName, programName: application.programName, intakeLabel: application.intakeLabel, institutionReference: application.institutionReference },
    });
  }

  alerts.sort((a, b) => b.idleDays - a.idleDays);
  const counts: Record<FollowUpKind, number> = { missing_documents: 0, university_pending: 0 };
  for (const alert of alerts) counts[alert.kind] += 1;
  return { alerts: alerts.slice(0, input.limit ?? 100), counts };
}

/** Relance WhatsApp « pièces manquantes » : liste réelle des pièces si elle existe, sinon rappel général de déposer les pièces. */
export function buildDocumentsRelanceMessage(alert: Pick<FollowUpAlert, "fullName" | "reference" | "destination" | "missingDocuments">, spaceUrl?: string): string {
  const variables = buildMessageVariables({ fullName: alert.fullName, dossier: /^3M-/.test(alert.reference) ? alert.reference : "", destination: alert.destination, missingDocuments: alert.missingDocuments });
  const link = spaceUrl ? `\nVotre espace : ${spaceUrl}` : "";
  const listed = buildMissingDocumentsMessage(variables);
  if (listed) return `${listed}${link}\n\nMerci, l’équipe 3M TRAVEL AGENCY.`;
  const greeting = variables.nom_complet ? `Bonjour ${variables.nom_complet},` : "Bonjour,";
  return `${greeting}\n\nVotre dossier attend encore des pièces pour avancer. Pouvez-vous les déposer dans votre espace candidat, ou nous dire si vous avez besoin d’aide ?${link}\n\nMerci, l’équipe 3M TRAVEL AGENCY.`;
}

export type UniversityRelanceLanguage = "fr" | "en";

/** E-mail de relance à l'établissement : nom du candidat, programme, rentrée, référence. Jamais de téléphone ni d'e-mail du candidat. */
export function buildUniversityRelanceEmail(alert: Pick<FollowUpAlert, "fullName" | "idleDays" | "study">, language: UniversityRelanceLanguage): { subject: string; body: string } {
  const study = alert.study;
  const program = study ? `${study.programName} (${study.intakeLabel})` : "";
  const reference = study?.institutionReference ? (language === "en" ? ` — your reference ${study.institutionReference}` : ` — votre référence ${study.institutionReference}`) : "";
  if (language === "en") {
    return {
      subject: `Application follow-up: ${alert.fullName}${program ? ` — ${program}` : ""}`,
      body: `Dear Admissions Team,\n\nWe submitted the application of ${alert.fullName} for ${program || "your programme"}${reference} on behalf of 3M TRAVEL AGENCY.\nCould you let us know the current status of this application and whether any additional document is required?\n\nThank you for your help.\n\nKind regards,\nThe 3M TRAVEL AGENCY admissions team`,
    };
  }
  return {
    subject: `Suivi de candidature : ${alert.fullName}${program ? ` — ${program}` : ""}`,
    body: `Madame, Monsieur,\n\nNous avons déposé la candidature de ${alert.fullName} pour ${program || "votre programme"}${reference} pour le compte de 3M TRAVEL AGENCY.\nPourriez-vous nous indiquer où en est son examen et si une pièce complémentaire est nécessaire ?\n\nNous vous remercions par avance.\n\nCordialement,\nL’équipe admissions de 3M TRAVEL AGENCY`,
  };
}

/** Lien mailto (adresse de l'établissement si connue, sinon à saisir). */
export function mailtoLink(to: string | null | undefined, subject: string, body: string): string {
  const address = to && /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(to.trim()) ? encodeURIComponent(to.trim()).replace(/%40/g, "@") : "";
  return `mailto:${address}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
