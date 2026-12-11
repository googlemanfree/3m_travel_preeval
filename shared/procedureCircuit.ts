/**
 * Circuit d'étapes MÉTIER propre à chaque procédure (travail, études, visiteur, famille, résidence, e-Visa), posé SUR les statuts existants.
 *
 * Les statuts stockés (nouveau, évaluation, pièces, traitement, soumis, décision…) restent la grande étape du dossier : filtres, listes et
 * notifications continuent de fonctionner. Le circuit en précise le détail pour CETTE procédure (candidatures et admission pour les études,
 * employeur et autorisation pour le travail, invitation pour la résidence…), avec ses conditions de passage, ses échéances et ses
 * contrôles de cohérence. Module pur : les services chargent les données, ce module décide.
 */

import { officialDeadlineState, type OfficialDeadlineKind } from "./officialDeadlines";
import { resolveProcedureKind, type ProcedureKind } from "./procedureKind";
import { coarseStage, type CoarseStage } from "./procedureWorkflow";

export type CircuitStage = CoarseStage | "after";
export type GateKey = "payment" | "protocol" | "documents" | "admission" | "accommodation" | "evaluations" | `marker:${string}`;

export type CircuitStep = {
  key: string;
  label: { fr: string; en: string };
  /** Grande étape du dossier à laquelle ce détail appartient (le statut stocké doit y correspondre). */
  stage: CircuitStage;
  /** Conditions à remplir pour ENTRER dans cette étape. */
  requires?: Array<{ gate: GateKey; label: string }>;
  /** Éléments que l'administrateur coche à la main (preuve, droit payé…). */
  markers?: Array<{ key: string; label: string }>;
};

const s = (key: string, fr: string, en: string, stage: CircuitStage, extra: Partial<CircuitStep> = {}): CircuitStep => ({ key, label: { fr, en }, stage, ...extra });

const OPENING = [
  s("evaluation", "Évaluation du profil", "Profile assessment", "evaluation"),
  s("opening", "Ouverture du dossier (bilan, paiement, protocole)", "File opening (assessment, payment, protocol)", "payment"),
];
const DOCS = (label = "Collecte et contrôle des pièces", en = "Collecting and checking documents") => s("documents", label, en, "documents", { requires: [{ gate: "payment", label: "Paiement d'ouverture confirmé" }, { gate: "protocol", label: "Protocole d'accord N°01 signé" }] });

export const CIRCUITS: Record<Exclude<ProcedureKind, "autre">, CircuitStep[]> = {
  travail: [
    ...OPENING,
    DOCS("Collecte et contrôle des pièces (CV, diplômes)", "Collecting and checking documents (CV, diplomas)"),
    s("profile", "Profil prêt pour les partenaires", "Profile ready for partners", "traitement", { requires: [{ gate: "documents", label: "Pièces exigées complètes" }] }),
    s("partners", "Mise en relation avec employeurs et agences", "Matching with employers and agencies", "soumis"),
    s("employer", "Employeur ou offre trouvé", "Employer or offer found", "soumis", { markers: [{ key: "employer_selected", label: "Employeur / partenaire sélectionné" }] }),
    s("authorization", "Autorisation de travail et visa", "Work authorisation and visa", "soumis", { requires: [{ gate: "marker:employer_selected", label: "Employeur / partenaire sélectionné" }] }),
    s("decision", "Décision de l'autorité", "Authority decision", "decided"),
    s("departure", "Départ et installation", "Departure and settling in", "after"),
  ],
  etudes: [
    ...OPENING,
    DOCS("Collecte et contrôle des pièces scolaires", "Collecting and checking academic documents"),
    s("institutions", "Choix des établissements", "Choosing institutions", "traitement", { requires: [{ gate: "documents", label: "Pièces exigées complètes" }] }),
    s("applications", "Candidatures déposées", "Applications filed", "soumis"),
    s("admission", "Admission obtenue", "Admission obtained", "soumis", { markers: [{ key: "admission_letter", label: "Lettre d'admission reçue" }] }),
    s("visa_request", "Demande de visa d'études", "Study visa application", "soumis", { requires: [{ gate: "admission", label: "Lettre d'admission ou équivalent au dossier" }], markers: [{ key: "funds_proof", label: "Preuve de fonds validée" }] }),
    s("decision", "Décision de l'autorité", "Authority decision", "decided"),
    s("departure", "Départ et installation", "Departure and settling in", "after"),
  ],
  visiteur: [
    ...OPENING,
    DOCS("Collecte et contrôle des justificatifs de séjour", "Collecting and checking stay documents"),
    s("application", "Demande préparée", "Application prepared", "traitement", { requires: [{ gate: "documents", label: "Pièces exigées complètes" }, { gate: "accommodation", label: "Justificatif d'hébergement ou de séjour au dossier" }] }),
    s("filed", "Demande déposée", "Application filed", "soumis"),
    s("decision", "Décision de l'autorité", "Authority decision", "decided"),
    s("departure", "Voyage", "Trip", "after"),
  ],
  famille: [
    ...OPENING,
    DOCS("Collecte et contrôle des pièces d'état civil", "Collecting and checking civil-status documents"),
    s("family_file", "Dossier de regroupement préparé", "Family file prepared", "traitement", { requires: [{ gate: "documents", label: "Pièces exigées complètes" }] }),
    s("filed", "Dossier déposé", "File filed", "soumis"),
    s("decision", "Décision de l'autorité", "Authority decision", "decided"),
    s("departure", "Voyage et arrivée", "Travel and arrival", "after"),
  ],
  residence: [
    ...OPENING,
    DOCS("Collecte et contrôle des pièces (diplômes, langue)", "Collecting and checking documents (diplomas, language)"),
    s("profile", "Profil de sélection prêt", "Selection profile ready", "traitement", { requires: [{ gate: "documents", label: "Pièces exigées complètes" }] }),
    s("invitation", "Invitation ou nomination", "Invitation or nomination", "soumis", { markers: [{ key: "invitation_received", label: "Invitation ou nomination reçue" }] }),
    s("application", "Demande de résidence déposée", "Residence application filed", "soumis", { requires: [{ gate: "marker:invitation_received", label: "Invitation ou nomination reçue" }] }),
    s("decision", "Décision de l'autorité", "Authority decision", "decided"),
    s("departure", "Arrivée et installation", "Arrival and settling in", "after"),
  ],
  evisa: [
    s("evaluation", "Évaluation de l'éligibilité", "Eligibility assessment", "evaluation"),
    s("opening", "Ouverture du dossier (paiement)", "File opening (payment)", "payment"),
    s("check", "Vérification du passeport et des informations", "Passport and information check", "documents", { requires: [{ gate: "payment", label: "Paiement d'ouverture confirmé" }] }),
    s("filed", "Demande déposée sur le portail", "Portal application filed", "traitement", { requires: [{ gate: "documents", label: "Pièces exigées complètes" }], markers: [{ key: "portal_fees_paid", label: "Droits du portail réglés par le candidat" }] }),
    s("authorization", "Autorisation reçue", "Authorisation received", "decided", { requires: [{ gate: "marker:portal_fees_paid", label: "Droits du portail réglés" }] }),
    s("departure", "Autorisation transmise et voyage", "Authorisation sent and trip", "after"),
  ],
};

export const stepsForProcedure = (procedureLabel?: string | null): CircuitStep[] | null => {
  const kind = resolveProcedureKind(procedureLabel);
  return kind === "autre" ? null : CIRCUITS[kind];
};

// ── Enregistrement par dossier ──────────────────────────────────────────────
export type CircuitRecord = {
  /** Étape métier courante (absente : déduite du statut). */
  currentStep?: string | null;
  enteredAt?: string | null;
  history: Array<{ step: string; at: string; by: string; note?: string | null; override?: boolean }>;
  /** Éléments cochés à la main (clé → date, auteur). */
  markers: Record<string, { at: string; by: string }>;
  /** Étapes du pays (parcours du catalogue) validées : identifiant → date, auteur, preuve. */
  countrySteps: Record<string, { at: string; by: string; proof?: string | null }>;
  /**
   * Échéances du dossier. `kind` : délai officiel typé (shared/officialDeadlines.ts : invitation, visite médicale, biométrie,
   * test de langue) ; absent = échéance libre. `noticeStage` / `teamNoticeStage` : dernière alerte envoyée (candidat / équipe).
   * `notifiedAt` : ancien marqueur (une seule alerte), lu comme l'étape « soon ».
   */
  deadlines: Array<{ id: string; label: string; dueOn: string; doneAt?: string | null; notifiedAt?: string | null; kind?: OfficialDeadlineKind | null; eventOn?: string | null; noticeStage?: string | null; teamNoticeStage?: string | null; addedBy?: string | null }>;
};

export const EMPTY_CIRCUIT: CircuitRecord = { currentStep: null, enteredAt: null, history: [], markers: {}, countrySteps: {}, deadlines: [] };

/** Étape déduite d'un statut stocké quand le circuit n'a pas encore été renseigné : la première étape de la grande étape correspondante. */
export function deriveStepFromStatus(steps: CircuitStep[], status: string | null | undefined): CircuitStep {
  const stage = coarseStage(status);
  if (status === "refuse") return steps.find((step) => step.stage === "decided") ?? steps[steps.length - 1];
  return steps.find((step) => step.stage === stage) ?? steps[0];
}

export type DossierFacts = {
  status: string | null;
  paymentConfirmed: boolean;
  protocolSigned: boolean;
  documentsComplete: boolean;
  /** Pièces déposées dont le nom ou le type évoque une admission / un hébergement (détection prudente par mots-clés). */
  hasAdmissionDocument: boolean;
  hasAccommodationDocument: boolean;
  /** Évaluations obligatoires de l'agence (équivalence du diplôme, évaluation WES…) pas encore remises au candidat. */
  pendingRequiredEvaluations?: string[];
  /** Anomalies relevées sur les fichiers du candidat (doublons, mauvais type, pièce refusée non remplacée). */
  fileIssues?: string[];
};

const ADMISSION_WORDS = /admission|acceptation|accept(?:ance)?\b|offre d.?(?:admission|inscription)|inscription d|\bcas\b|i-?20|\bcaq\b|lettre d.?(?:admission|acceptation)/i;
const ACCOMMODATION_WORDS = /h[eé]bergement|logement|accommodation|r[eé]servation|hotel|h[oô]tel|invitation d|attestation d.?accueil/i;
export const looksLikeAdmissionDocument = (name: string): boolean => ADMISSION_WORDS.test(name);
export const looksLikeAccommodationDocument = (name: string): boolean => ACCOMMODATION_WORDS.test(name);

export type GateResult = { gate: GateKey; label: string; ok: boolean };

export function gatesForStep(step: CircuitStep, facts: DossierFacts, record: CircuitRecord): GateResult[] {
  const results = gatesFromRequirements(step, facts, record);
  // Entrer dans la préparation du dossier (profil, établissements…) exige que les évaluations obligatoires de l'agence aient été remises au candidat.
  if (step.stage === "traitement" && (facts.pendingRequiredEvaluations?.length ?? 0) > 0) {
    results.push({ gate: "evaluations", label: `Évaluation à remettre au candidat : ${facts.pendingRequiredEvaluations!.join(" ; ")}`, ok: false });
  }
  return results;
}

function gatesFromRequirements(step: CircuitStep, facts: DossierFacts, record: CircuitRecord): GateResult[] {
  return (step.requires ?? []).map((requirement) => {
    const gate = requirement.gate;
    const ok = gate === "payment" ? facts.paymentConfirmed
      : gate === "protocol" ? facts.protocolSigned
      : gate === "documents" ? facts.documentsComplete
      : gate === "admission" ? facts.hasAdmissionDocument || Boolean(record.markers.admission_letter)
      : gate === "accommodation" ? facts.hasAccommodationDocument
      : Boolean(record.markers[gate.slice("marker:".length)]);
    return { gate, label: requirement.label, ok };
  });
}

export const OVERRIDE_MIN_LENGTH = 10;

export type CircuitView = {
  kind: ProcedureKind;
  steps: Array<{ key: string; label: string; stage: CircuitStage; state: "done" | "current" | "todo"; markers: Array<{ key: string; label: string; done: boolean }> }>;
  currentKey: string;
  currentIndex: number;
  total: number;
  next: { key: string; label: string; gates: GateResult[]; blocked: boolean } | null;
  /** Grande étape que le statut stocké devrait avoir pour cette étape métier (null si déjà cohérent). */
  expectedStage: CircuitStage | null;
};

export function buildCircuitView(input: { procedureLabel: string | null | undefined; facts: DossierFacts; record: CircuitRecord; language?: "fr" | "en" }): CircuitView | null {
  const steps = stepsForProcedure(input.procedureLabel);
  if (!steps) return null;
  const language = input.language ?? "fr";
  const current = steps.find((step) => step.key === input.record.currentStep) ?? deriveStepFromStatus(steps, input.facts.status);
  const currentIndex = steps.findIndex((step) => step.key === current.key);
  const nextStep = steps[currentIndex + 1] ?? null;
  const gates = nextStep ? gatesForStep(nextStep, input.facts, input.record) : [];
  const stage = coarseStage(input.facts.status);
  const expected = current.stage === "after" ? "decided" : current.stage;
  return {
    kind: resolveProcedureKind(input.procedureLabel),
    steps: steps.map((step, index) => ({
      key: step.key, label: step.label[language], stage: step.stage,
      state: index < currentIndex ? "done" : index === currentIndex ? "current" : "todo",
      markers: (step.markers ?? []).map((marker) => ({ key: marker.key, label: marker.label, done: Boolean(input.record.markers[marker.key]) })),
    })),
    currentKey: current.key, currentIndex, total: steps.length,
    next: nextStep ? { key: nextStep.key, label: nextStep.label[language], gates, blocked: gates.some((gate) => !gate.ok) } : null,
    expectedStage: stage === expected || (current.stage === "payment" && (stage === "evaluation" || stage === "payment")) ? null : (expected as CircuitStage),
  };
}

// ── Échéances ───────────────────────────────────────────────────────────────
export const DEADLINE_SOON_DAYS = 7;
/** « soon » dépend du type d'échéance (délai d'anticipation propre à chaque délai officiel) ; sans type : DEADLINE_SOON_DAYS. */
export function deadlineState(deadline: { dueOn: string; doneAt?: string | null; kind?: string | null }, now: Date = new Date()): "done" | "overdue" | "soon" | "later" {
  const { state } = officialDeadlineState(deadline, now);
  return state === "early" ? "later" : state;
}
export function validateDeadline(input: { label: string; dueOn: string }): string | null {
  if (input.label.trim().length < 3) return "Indiquez l'objet de l'échéance (3 caractères minimum).";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.dueOn) || !Number.isFinite(new Date(`${input.dueOn}T00:00:00Z`).getTime())) return "La date d'échéance est invalide.";
  return null;
}

// ── Cohérence statut ↔ circuit ↔ dossier ────────────────────────────────────
export type CoherenceFinding = { code: "file_coherence" | "required_evaluation_not_delivered" | "placement_status_on_other_procedure" | "submitted_without_protocol" | "documents_without_payment" | "decided_without_decision_step" | "step_ahead_of_status" | "step_behind_status" | "unknown_procedure"; severity: "high" | "medium" | "low"; message: string };

const PLACEMENT_ONLY_STATUSES = new Set(["en_cours_recrutement", "contrat_obtenu", "recherche_employeur", "validation_adem"]);

export function checkWorkflowCoherence(input: { procedureLabel: string | null | undefined; facts: DossierFacts; record: CircuitRecord }): CoherenceFinding[] {
  const findings: CoherenceFinding[] = [];
  const kind = resolveProcedureKind(input.procedureLabel);
  const status = input.facts.status ?? "";
  const stage = coarseStage(status);
  if (kind === "autre") {
    findings.push({ code: "unknown_procedure", severity: "low", message: "Procédure non qualifiée : étapes et contrôles adaptés impossibles. Précisez le pays et le type de visa." });
    return findings;
  }
  if (kind !== "travail" && PLACEMENT_ONLY_STATUSES.has(status)) findings.push({ code: "placement_status_on_other_procedure", severity: "high", message: `Statut « ${status} » propre au placement sur une procédure ${kind} : le passer à l'étape correspondante.` });
  if ((stage === "soumis" || stage === "decided") && !input.facts.protocolSigned && status !== "refuse") findings.push({ code: "submitted_without_protocol", severity: "high", message: "Dossier transmis ou décidé sans protocole d'accord N°01 signé." });
  if ((stage === "documents" || stage === "traitement" || stage === "soumis" || stage === "decided") && !input.facts.paymentConfirmed && status !== "refuse") findings.push({ code: "documents_without_payment", severity: "high", message: "Dossier au-delà de l'ouverture sans paiement d'ouverture confirmé." });
  if ((stage === "soumis" || stage === "decided") && (input.facts.pendingRequiredEvaluations?.length ?? 0) > 0 && status !== "refuse") {
    findings.push({ code: "required_evaluation_not_delivered", severity: "high", message: `Dossier transmis ou décidé alors que l'évaluation obligatoire n'a pas été remise au candidat : ${input.facts.pendingRequiredEvaluations!.join(" ; ")}.` });
  }
  for (const issue of input.facts.fileIssues ?? []) findings.push({ code: "file_coherence", severity: "low", message: issue });
  const view = buildCircuitView({ procedureLabel: input.procedureLabel, facts: input.facts, record: input.record });
  if (view && input.record.currentStep) {
    const expectedStage = view.expectedStage;
    if (expectedStage && stage) {
      const order: CircuitStage[] = ["evaluation", "payment", "documents", "traitement", "soumis", "decided", "after"];
      const delta = order.indexOf(expectedStage) - order.indexOf(stage);
      if (delta > 0) findings.push({ code: "step_ahead_of_status", severity: "medium", message: `L'étape métier est plus avancée que le statut du dossier (attendu : « ${expectedStage} »).` });
      if (delta < 0) findings.push({ code: "step_behind_status", severity: "medium", message: `Le statut du dossier est plus avancé que l'étape métier (attendu : « ${expectedStage} »).` });
    }
  }
  if (stage === "decided" && status !== "refuse" && view && !view.steps.some((step) => step.state === "done" && step.stage === "decided") && view.steps[view.currentIndex]?.stage !== "decided" && view.steps[view.currentIndex]?.stage !== "after" && input.record.currentStep) {
    findings.push({ code: "decided_without_decision_step", severity: "medium", message: "Statut de décision enregistré alors que l'étape « décision » du circuit n'a pas été atteinte." });
  }
  return findings;
}

// ── Après une décision favorable : billet, assurance, logement, formalités d'arrivée ─────────────────────────────────────────────
export type AfterDecisionTask = { tag: string; title: string; description: string };

const TRAVEL = { tag: "ticket", title: "Billet d'avion", description: "Accompagner le candidat dans l'achat de son billet une fois la décision favorable notifiée : dates compatibles avec la validité du visa, réservation modifiable si possible." };
const INSURANCE = (detail: string): AfterDecisionTask => ({ tag: "insurance", title: "Assurance", description: `Vérifier que le candidat dispose de l'assurance exigée : ${detail}.` });
const LODGING = (detail: string): AfterDecisionTask => ({ tag: "lodging", title: "Logement", description: detail });
const ARRIVAL = (detail: string): AfterDecisionTask => ({ tag: "arrival", title: "Formalités d'arrivée", description: detail });

/** Tâches de l'après-décision, propres à chaque procédure (jamais d'employeur hors travail, jamais de logement d'études pour un e-Visa). */
export const AFTER_DECISION_TASKS: Record<Exclude<ProcedureKind, "autre">, AfterDecisionTask[]> = {
  travail: [TRAVEL, INSURANCE("santé et rapatriement selon le pays et le contrat"), LODGING("Confirmer le logement prévu à l'arrivée (employeur, location ou hébergement temporaire)."), ARRIVAL("Rappeler les démarches à l'arrivée : déclaration de résidence, titre de séjour, début de contrat et premiers justificatifs demandés par l'employeur.")],
  etudes: [TRAVEL, INSURANCE("santé étudiant et, si exigée, assurance responsabilité"), LODGING("Confirmer le logement (résidence étudiante, location) et sa date de disponibilité."), ARRIVAL("Rappeler les démarches à l'arrivée : inscription auprès de l'établissement, déclaration de résidence ou titre de séjour étudiant, ouverture du compte bancaire.")],
  visiteur: [TRAVEL, INSURANCE("assurance voyage couvrant la durée du séjour et les frais médicaux"), LODGING("Confirmer l'hébergement indiqué dans la demande pour toute la durée du séjour.")],
  famille: [TRAVEL, INSURANCE("couverture santé à l'arrivée"), LODGING("Confirmer le logement qui accueille la famille et son adresse."), ARRIVAL("Rappeler les démarches à l'arrivée : déclaration de résidence, titre de séjour, inscription scolaire ou sociale le cas échéant.")],
  residence: [TRAVEL, INSURANCE("couverture santé pendant le délai de carence éventuel"), LODGING("Confirmer le logement prévu à l'arrivée."), ARRIVAL("Rappeler les démarches à l'arrivée : confirmation de résidence permanente, cartes et numéros administratifs, ouverture du compte bancaire.")],
  evisa: [{ tag: "authorization", title: "Autorisation électronique", description: "Transmettre l'autorisation au candidat et lui rappeler de l'imprimer ou de la conserver hors ligne." }, TRAVEL, INSURANCE("assurance voyage si elle est exigée")],
};

export function afterDecisionTasksFor(procedureLabel: string | null | undefined): AfterDecisionTask[] {
  const kind = resolveProcedureKind(procedureLabel);
  return kind === "autre" ? [] : AFTER_DECISION_TASKS[kind];
}
