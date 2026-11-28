/**
 * Étapes du dossier propres à la procédure choisie (pays + type de visa).
 *
 * Le statut interne d'un dossier (nouveau, évaluation, pièces, traitement, soumis, décision) est le même pour tous, mais ce que le client
 * lit et ce que l'agence attend à chaque étape dépend de la procédure : chercher un employeur, candidater à un établissement, déposer une
 * demande de résidence ou remplir un e-Visa ne se racontent pas pareil. Aucun résultat n'est promis : on décrit ce qui est en cours.
 */

import { resolveProcedureKind, type ProcedureKind } from "./procedureKind";
import { DOSSIER_CLIENT_LABELS, type ClientLanguage } from "./clientCase";

type Bilingual = { fr: string; en: string };
export type DossierStage = "documents" | "traitement" | "soumis";

export const PROCEDURE_STAGE_LABELS: Partial<Record<ProcedureKind, Record<DossierStage, Bilingual>>> = {
  travail: {
    documents: { fr: "Dossier ouvert : collecte et contrôle de vos pièces (CV, diplômes, expériences) pour la recherche d'un employeur.", en: "File open: collecting and checking your documents (CV, diplomas, experience) for the employer search." },
    traitement: { fr: "Dossier en traitement : préparation de votre profil et mise en relation avec des employeurs ou agences partenaires.", en: "File being processed: preparing your profile and connecting you with partner employers or agencies." },
    soumis: { fr: "Profil transmis aux partenaires : en attente de leurs retours (offre ou contrat éventuel).", en: "Profile sent to partners: waiting for their replies (possible offer or contract)." },
  },
  etudes: {
    documents: { fr: "Dossier ouvert : collecte et contrôle de vos pièces scolaires (diplômes, relevés, projet d'études).", en: "File open: collecting and checking your academic documents (diplomas, transcripts, study project)." },
    traitement: { fr: "Dossier en traitement : choix des établissements et préparation des candidatures d'admission.", en: "File being processed: choosing institutions and preparing admission applications." },
    soumis: { fr: "Candidatures transmises : en attente de la réponse des établissements.", en: "Applications sent: waiting for the institutions' replies." },
  },
  visiteur: {
    documents: { fr: "Dossier ouvert : collecte et contrôle de vos justificatifs de séjour (motif, hébergement, ressources, attaches).", en: "File open: collecting and checking your stay documents (purpose, accommodation, funds, ties)." },
    traitement: { fr: "Dossier en traitement : préparation de votre demande de visa ou d'autorisation de séjour.", en: "File being processed: preparing your visa or stay authorisation application." },
    soumis: { fr: "Demande déposée : en attente de la décision de l'autorité.", en: "Application filed: waiting for the authority's decision." },
  },
  famille: {
    documents: { fr: "Dossier ouvert : collecte et contrôle des pièces d'état civil et des preuves du lien familial.", en: "File open: collecting and checking civil-status documents and proof of the family link." },
    traitement: { fr: "Dossier en traitement : préparation du dossier de regroupement familial.", en: "File being processed: preparing the family reunification application." },
    soumis: { fr: "Dossier de regroupement déposé : en attente de la décision de l'autorité.", en: "Family reunification file filed: waiting for the authority's decision." },
  },
  residence: {
    documents: { fr: "Dossier ouvert : collecte et contrôle de vos pièces (diplômes, langue, état civil) pour le programme de résidence.", en: "File open: collecting and checking your documents (diplomas, language, civil status) for the residence programme." },
    traitement: { fr: "Dossier en traitement : préparation du profil de sélection et du dossier de résidence permanente.", en: "File being processed: preparing the selection profile and the permanent residence application." },
    soumis: { fr: "Profil ou demande transmis : en attente de l'invitation ou de la décision de l'autorité.", en: "Profile or application sent: waiting for the invitation or the authority's decision." },
  },
  evisa: {
    documents: { fr: "Dossier ouvert : vérification de votre passeport et des informations de la demande en ligne.", en: "File open: checking your passport and the online application details." },
    traitement: { fr: "Dossier en traitement : remplissage et dépôt de votre demande d'e-Visa.", en: "File being processed: completing and filing your e-Visa application." },
    soumis: { fr: "Demande d'e-Visa déposée : en attente de la réponse du portail officiel.", en: "e-Visa application filed: waiting for the official portal's reply." },
  },
};

/** Étape lisible par le client : propre à la procédure quand elle est connue, sinon le libellé général. */
export function procedureStageLabel(procedureLabel: string | null | undefined, status: string | null | undefined, language: ClientLanguage): string {
  const kind = resolveProcedureKind(procedureLabel);
  const stage = status as DossierStage;
  const specific = PROCEDURE_STAGE_LABELS[kind]?.[stage];
  if (specific) return specific[language];
  return (DOSSIER_CLIENT_LABELS[status ?? "nouveau"] ?? DOSSIER_CLIENT_LABELS.nouveau)[language];
}

/**
 * Délai (en jours) après lequel un client sans nouvelle de l'agence doit en recevoir. Cible interne de cadence, pas un engagement :
 * une procédure rapide (e-Visa) se suit de plus près, une attente longue chez des tiers (employeurs, autorité de résidence) de moins près.
 */
const BASE_SILENCE: Record<string, number> = { nouveau: 3, evaluation: 4, documents: 7, traitement: 10, soumis: 14 };
const SILENCE_OVERRIDES: Partial<Record<ProcedureKind, Partial<Record<string, number>>>> = {
  evisa: { documents: 2, traitement: 2, soumis: 3 },
  visiteur: { soumis: 10 },
  travail: { soumis: 21 },
  residence: { soumis: 21 },
  famille: { soumis: 21 },
};

export function silenceTargetDays(status: string | null | undefined, procedureLabel: string | null | undefined): number | null {
  const stage = status ?? "";
  if (!(stage in BASE_SILENCE)) return null;
  const kind = resolveProcedureKind(procedureLabel);
  return SILENCE_OVERRIDES[kind]?.[stage] ?? BASE_SILENCE[stage];
}
