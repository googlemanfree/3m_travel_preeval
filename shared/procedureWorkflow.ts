/**
 * Circuit de traitement propre à la procédure (pays + type de visa) : étape grossière du dossier, tâches internes à faire à chaque étape,
 * complétude des pièces avant transmission, durée de validité du passeport exigée.
 * Module pur : les services chargent les données, ce module décide. Aucune règle d'éligibilité ni aucun délai officiel n'est inventé.
 */

import { resolveProcedureKind, type ProcedureKind } from "./procedureKind";
import type { ChecklistProgressSnapshot } from "./countryProcedureChecklist";
import { REQUIRED_VALIDITY_MONTHS } from "./passportIdentity";

// ── Étape grossière, quel que soit le vocabulaire de statut ─────────────────
export type CoarseStage = "evaluation" | "payment" | "documents" | "traitement" | "soumis" | "decided";

/** Les dossiers en ligne et les comptes n'ont pas les mêmes mots de statut : une seule table les ramène aux mêmes étapes. */
const STAGE_OF_STATUS: Record<string, CoarseStage> = {
  nouveau: "evaluation", en_evaluation: "evaluation", evaluation: "evaluation", bilan_envoye: "evaluation",
  en_attente_paiement: "payment",
  paye: "documents", en_attente_documents: "documents", documents_recus: "documents", documents: "documents",
  soumis_agences: "traitement", en_cours_recrutement: "traitement", traitement: "traitement",
  soumis: "soumis",
  contrat_obtenu: "decided", visa_approuve: "decided", approuve: "decided", refuse: "decided",
};

export function coarseStage(status: string | null | undefined): CoarseStage | null {
  return STAGE_OF_STATUS[String(status ?? "").trim()] ?? null;
}

// ── Tâches internes par procédure et par étape ──────────────────────────────
export type TaskTemplate = { key: string; title: string; description: string; dueInDays: number };
type WorkflowStage = "documents" | "traitement" | "soumis";

export const TASK_TEMPLATES: Partial<Record<ProcedureKind, Record<WorkflowStage, TaskTemplate[]>>> = {
  travail: {
    documents: [
      { key: "verify_cv", title: "Contrôler le CV, les diplômes et les expériences", description: "Vérifier la cohérence du parcours et demander les pièces manquantes ou à remplacer.", dueInDays: 2 },
      { key: "prepare_profile", title: "Préparer le profil pour les employeurs et agences partenaires", description: "Fiche de présentation fidèle aux pièces validées, avec le consentement du candidat.", dueInDays: 4 },
    ],
    traitement: [
      { key: "match_partners", title: "Identifier les employeurs ou agences partenaires adaptés au pays visé", description: "Selon le métier, le niveau et la destination du dossier.", dueInDays: 3 },
      { key: "send_profile", title: "Transmettre le profil aux partenaires", description: "Enregistrer à qui et quand le profil a été envoyé.", dueInDays: 5 },
    ],
    soumis: [{ key: "follow_partners", title: "Relancer les partenaires sans retour et informer le candidat", description: "Faire le point des retours reçus et des relances à prévoir.", dueInDays: 14 }],
  },
  etudes: {
    documents: [
      { key: "verify_academic", title: "Contrôler diplômes, relevés et projet d'études", description: "Vérifier le parcours scolaire, le cycle visé et les traductions éventuelles.", dueInDays: 2 },
      { key: "funding_plan", title: "Faire le point sur le financement et le logement", description: "Budget, justificatifs de ressources, hébergement.", dueInDays: 5 },
    ],
    traitement: [
      { key: "choose_institutions", title: "Choisir les établissements avec le candidat", description: "Selon le projet, le budget et les conditions d'admission.", dueInDays: 4 },
      { key: "send_applications", title: "Déposer les candidatures d'admission", description: "Suivre les dates limites de chaque établissement.", dueInDays: 7 },
    ],
    soumis: [{ key: "follow_admissions", title: "Suivre les réponses des établissements", description: "Relancer si besoin et préparer la suite (acceptation, demande de visa d'études).", dueInDays: 14 }],
  },
  visiteur: {
    documents: [
      { key: "verify_stay_docs", title: "Contrôler les justificatifs de séjour", description: "Motif, hébergement, ressources, attaches, assurance.", dueInDays: 2 },
    ],
    traitement: [
      { key: "prepare_application", title: "Préparer la demande de visa et le rendez-vous", description: "Formulaires, rendez-vous, biométrie si demandée.", dueInDays: 3 },
    ],
    soumis: [{ key: "follow_decision", title: "Suivre la décision de l'autorité et informer le candidat", description: "Consulter uniquement les notifications du portail ou du poste compétent.", dueInDays: 10 }],
  },
  famille: {
    documents: [{ key: "verify_civil", title: "Contrôler les pièces d'état civil et les preuves du lien familial", description: "Actes, traductions, légalisations, garanties du membre de famille.", dueInDays: 3 }],
    traitement: [{ key: "prepare_family_file", title: "Préparer le dossier de regroupement familial", description: "Assembler le dossier et vérifier qu'aucune pièce ne manque.", dueInDays: 5 }],
    soumis: [{ key: "follow_family_file", title: "Suivre le dossier déposé et informer le candidat", description: "Notifications de l'autorité uniquement.", dueInDays: 21 }],
  },
  residence: {
    documents: [{ key: "verify_residence_docs", title: "Contrôler diplômes, langue et état civil", description: "Pièces exigées par le programme de résidence retenu.", dueInDays: 3 }],
    traitement: [{ key: "prepare_selection_profile", title: "Préparer le profil de sélection ou le dossier de résidence", description: "Selon le programme choisi ; aucune promesse d'invitation.", dueInDays: 5 }],
    soumis: [{ key: "follow_invitation", title: "Suivre l'invitation ou la décision de l'autorité", description: "Notifications du portail officiel uniquement.", dueInDays: 21 }],
  },
  evisa: {
    documents: [{ key: "check_passport_evisa", title: "Vérifier le passeport et les informations de la demande en ligne", description: "Identité, validité du passeport, itinéraire, photo.", dueInDays: 1 }],
    traitement: [{ key: "file_evisa", title: "Remplir et déposer la demande d'e-Visa", description: "Les droits du portail sont payés par le candidat sur le portail officiel.", dueInDays: 2 }],
    soumis: [{ key: "send_evisa", title: "Transmettre l'autorisation reçue au candidat", description: "Vérifier l'exactitude des informations de l'autorisation avant envoi.", dueInDays: 3 }],
  },
};

export type PlannedTask = TaskTemplate & { stage: WorkflowStage; tag: string };

/** Tâches que le dossier devrait avoir à son étape actuelle (vide si l'étape n'a pas de tâche ou la procédure est inconnue). */
export function tasksForDossier(procedureLabel: string | null | undefined, status: string | null | undefined): PlannedTask[] {
  const stage = coarseStage(status);
  if (stage !== "documents" && stage !== "traitement" && stage !== "soumis") return [];
  const templates = TASK_TEMPLATES[resolveProcedureKind(procedureLabel)]?.[stage] ?? [];
  return templates.map((template) => ({ ...template, stage, tag: `[auto:${stage}:${template.key}]` }));
}

export const AUTO_TASK_PREFIX = "[auto:";

// ── Complétude avant transmission ───────────────────────────────────────────
export type Completeness = { complete: boolean; missing: string[]; toReplace: string[]; total: number };

export function completenessFromChecklist(snapshot: Pick<ChecklistProgressSnapshot, "lines" | "total">): Completeness {
  const missing = snapshot.lines.filter((line) => line.state === "missing").map((line) => line.documentType);
  const toReplace = snapshot.lines.filter((line) => line.state === "replace").map((line) => line.documentType);
  return { complete: missing.length === 0 && toReplace.length === 0, missing, toReplace, total: snapshot.total };
}

export const INCOMPLETE_PREFIX = "PIECES_INCOMPLETES:";
export const OVERRIDE_REASON_MIN_LENGTH = 10;

export function incompleteMessage(completeness: Completeness): string {
  const parts: string[] = [];
  if (completeness.missing.length) parts.push(`manquantes : ${completeness.missing.join(", ")}`);
  if (completeness.toReplace.length) parts.push(`à remplacer : ${completeness.toReplace.join(", ")}`);
  return `${INCOMPLETE_PREFIX} pièces ${parts.join(" ; ")}.`;
}

// ── Validité du passeport selon le pays et la procédure ─────────────────────
export type ValidityRule = { country: string | null; kind: ProcedureKind | null; months: number };

const fold = (value: string | null | undefined): string => String(value ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

export function validateValidityRules(rules: ValidityRule[]): string | null {
  const seen = new Set<string>();
  for (const rule of rules) {
    if (!Number.isInteger(rule.months) || rule.months < 0 || rule.months > 24) return "La durée de validité doit être un nombre entier de mois entre 0 et 24.";
    if (!rule.country && !rule.kind) return "Une ligne doit préciser un pays, une procédure, ou les deux.";
    const key = `${fold(rule.country)}|${rule.kind ?? ""}`;
    if (seen.has(key)) return `Deux lignes pour « ${rule.country ?? "tous pays"} · ${rule.kind ?? "toutes procédures"} ».`;
    seen.add(key);
  }
  return null;
}

/** Durée exigée : règle de l'agence la plus précise (pays + procédure, pays, procédure), sinon 6 mois (valeur prudente par défaut). */
export function requiredPassportMonths(input: { destination?: string | null; procedureLabel?: string | null; rules: ValidityRule[] }): { months: number; source: "country_kind" | "country" | "kind" | "default" } {
  const kind = resolveProcedureKind(input.procedureLabel);
  const country = fold(input.destination);
  const pick = (byCountry: boolean, byKind: boolean) => input.rules.find((rule) => {
    const countryOk = byCountry ? Boolean(rule.country) && country !== "" && fold(rule.country) === country : !rule.country;
    const kindOk = byKind ? Boolean(rule.kind) && kind !== "autre" && rule.kind === kind : !rule.kind;
    return countryOk && kindOk;
  });
  const exact = pick(true, true);
  if (exact) return { months: exact.months, source: "country_kind" };
  const byCountry = pick(true, false);
  if (byCountry) return { months: byCountry.months, source: "country" };
  const byKind = pick(false, true);
  if (byKind) return { months: byKind.months, source: "kind" };
  return { months: REQUIRED_VALIDITY_MONTHS, source: "default" };
}
