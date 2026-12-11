/**
 * Jalons documentaires de la procédure officielle (pays × type de procédure).
 *
 * Le parcours d'un dossier a deux volets (voir candidateJourneyCatalog) : les 13 étapes de traitement de l'agence, qui avancent avec le
 * statut du dossier, puis les étapes officielles du pays (langue, évaluation des diplômes, profil de sélection, invitation, examen médical,
 * biométrie, décision…). Avant ce module, ces étapes officielles ne bougeaient jamais avant la décision finale : un examen médical ou des
 * attestations d'expérience validés ne changeaient ni la barre d'avancement, ni la prochaine action.
 *
 * Ici, chaque pièce reçue ou émise (déposée par le candidat, remise en agence, validée par l'équipe) est rattachée à un jalon
 * (« Examen médical », « Attestations d'expérience »…), et chaque étape officielle sait de quels jalons elle dépend. Une étape est franchie
 * quand toutes ses pièces obligatoires sont validées : l'avancement, la prochaine action et la fiche 360 se mettent à jour d'eux-mêmes.
 * Fonctions pures, partagées par l'espace candidat, la fiche 360 et les notifications ; aucun résultat n'est promis.
 */
import type { CandidateJourney, JourneyStep } from "./candidateJourneyCatalog";
import { procedureKindLabel, resolveProcedureKind, type ProcedureKind } from "./procedureKind";

export type ProcedureMilestoneId =
  | "decision"
  | "medical_exam"
  | "biometrics"
  | "police_certificate"
  | "credential_assessment"
  | "language_test"
  | "experience_letters"
  | "selection_profile"
  | "host_invitation"
  | "invitation_to_apply"
  | "nomination"
  | "caq"
  | "job_offer"
  | "admission"
  | "funds"
  | "civil_status"
  | "submission_proof"
  | "diplomas"
  | "cv"
  | "passport";

type MilestoneRule = { id: ProcedureMilestoneId; label: string; pattern: RegExp };

/**
 * Ordre = priorité : le plus spécifique d'abord (« Évaluation des diplômes » est une évaluation, pas un diplôme ; « lettre d'invitation »
 * d'un hôte n'est pas l'invitation à présenter une demande de résidence). Les textes sont comparés sans accents ni ponctuation.
 */
const MILESTONE_RULES: MilestoneRule[] = [
  { id: "decision", label: "Décision officielle", pattern: /lettre de decision|(^| )copr( |$)|confirmation de (la )?residence permanente|(^| )crp( |$)|visa (accorde|delivre|approuve)|visa grant|grant letter|autorisation (electronique|si recue)|decision( |$)/ },
  { id: "medical_exam", label: "Examen médical", pattern: /medic|visite de sante|examens? de sante|health (exam|check)|(^| )ime( |$)|panel physician/ },
  { id: "biometrics", label: "Biométrie", pattern: /biometr|empreintes/ },
  { id: "police_certificate", label: "Certificat de police", pattern: /police|casier|judiciaire|criminal record|antecedents judiciaires/ },
  { id: "credential_assessment", label: "Évaluation des diplômes ou des compétences", pattern: /(^| )ede( |$)|(^| )wes( |$)|(^| )nzqa( |$)|evaluation des (diplomes|competences|qualifications|etudes)|equivalence|skills? assessment|reconnaissance (des diplomes|si requise|du diplome)/ },
  { id: "language_test", label: "Test de langue", pattern: /ielts|celpip|(^| )tef|(^| )tcf|toefl|(^| )pte( |$)|delf|dalf|goethe|test (de langue|d anglais|de francais)|resultats? de langue|niveau de langue|(^| )langues?( |$)/ },
  { id: "experience_letters", label: "Attestations d’expérience", pattern: /attestations? (d |de )?(experience|travail|emploi)|certificats? de travail|lettres? de reference|reference letters?|preuves? d experience|historique professionnel|(^| )experiences?( |$)|bulletins? de (paie|salaire)|fiches? de paie/ },
  { id: "selection_profile", label: "Profil de sélection", pattern: /profil (en ligne|federal|provincial|de selection|arrima|entree express|eoi)|(^| )eoi( |$)|expression of interest|declaration d interet|skillselect|(^| )arrima( |$)/ },
  { id: "host_invitation", label: "Invitation ou hébergement", pattern: /lettre d invitation|invitation (d un|de l hote|familiale|privee)|hebergement|accommodation|reservation d hotel/ },
  { id: "invitation_to_apply", label: "Invitation à présenter une demande", pattern: /invitation a presenter|invitation to apply|(^| )ita( |$)|(^| )invitation( |$)/ },
  { id: "nomination", label: "Nomination ou certificat de sélection", pattern: /nomination|certificat (de selection|provincial)|(^| )csq( |$)|state nomination/ },
  { id: "caq", label: "CAQ", pattern: /(^| )caq( |$)/ },
  { id: "job_offer", label: "Offre d’emploi ou contrat", pattern: /contrat|offre d emploi|job offer|(^| )lmia( |$)|(^| )eimt( |$)|lettre employeur|promesse d embauche/ },
  { id: "admission", label: "Lettre d’admission", pattern: /admission|lettre d acceptation|confirmation of enrolment|(^| )coe( |$)/ },
  { id: "funds", label: "Preuve de fonds", pattern: /fonds|ressources|releves? bancaires?|bank statement|solvabilite|garant financier/ },
  { id: "civil_status", label: "État civil", pattern: /etat civil|acte de naissance|acte de mariage|preuve de l union|vie commune/ },
  { id: "submission_proof", label: "Preuve de dépôt de la demande", pattern: /accuse de (depot|reception)|preuve de (soumission|depot)|recepisse|numero de (demande|dossier)|reference de (la )?demande|(^| )aor( |$)/ },
  { id: "diplomas", label: "Diplômes", pattern: /diplome|releves? de notes|transcript|parcours academique|parcours scolaire/ },
  { id: "cv", label: "CV", pattern: /(^| )cv( |$)|curriculum/ },
  { id: "passport", label: "Passeport", pattern: /passeport|passport/ },
];

const LABEL_BY_ID = new Map(MILESTONE_RULES.map((rule) => [rule.id, rule.label]));
export const milestoneLabel = (id: ProcedureMilestoneId): string => LABEL_BY_ID.get(id) ?? id;
/** Tous les libellés de jalons (traduction anglaise de l'espace candidat : chacun doit figurer au dictionnaire). */
export const MILESTONE_LABELS: readonly string[] = MILESTONE_RULES.map((rule) => rule.label);

function fold(value: string | null | undefined): string {
  return (value || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[_'’]+/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Jalon d'un texte (type ou nom de pièce, élément requis d'une étape) : le premier qui correspond, ou null. */
export function detectMilestone(...texts: Array<string | null | undefined>): ProcedureMilestoneId | null {
  const key = fold(texts.filter(Boolean).join(" "));
  if (!key) return null;
  return MILESTONE_RULES.find((rule) => rule.pattern.test(key))?.id ?? null;
}

const OPTIONAL_INPUT = /si (demande|demandee|demandes|applicable|disponible|requis|requise|recue|necessaire|accompagne)|le cas echeant|eventuel/;

export type StepMilestone = { id: ProcedureMilestoneId; label: string; optional: boolean };

/** Jalons d'une étape officielle, lus dans ses éléments requis (« … si demandé » = facultatif). */
export function stepMilestones(step: Pick<JourneyStep, "requiredInputs">): StepMilestone[] {
  const found = new Map<ProcedureMilestoneId, StepMilestone>();
  for (const input of step.requiredInputs) {
    const id = detectMilestone(input);
    if (!id) continue;
    const optional = OPTIONAL_INPUT.test(fold(input));
    const existing = found.get(id);
    // Un même jalon obligatoire dans un élément et facultatif dans un autre reste obligatoire.
    found.set(id, { id, label: milestoneLabel(id), optional: existing ? existing.optional && optional : optional });
  }
  return Array.from(found.values());
}

/** Pièce telle que la lisent la checklist, le parcours et la fiche 360 (dépôts candidat, pièces agence, demandes de pièces). */
export type MilestoneDocument = {
  documentType?: string | null;
  documentName?: string | null;
  verificationStatus?: string | null;
  status?: string | null;
  /** Pièce émise ou remise par l'agence : comptée validée sauf refus explicite. */
  issuedByAgency?: boolean;
};

export type MilestoneEvidence = "validated" | "received" | "to_fix" | "waived";

const VALIDATED = new Set(["verified", "approved", "validated", "valide", "validee", "accepted", "complete", "completed"]);
const TO_FIX = new Set(["rejected", "correction_required", "to_fix", "refused", "refuse"]);
const WAIVED = new Set(["waived", "not_required"]);
const MISSING = new Set(["pending", "requested", "missing", ""]);

function evidenceOf(document: MilestoneDocument): MilestoneEvidence | null {
  const statuses = [document.verificationStatus, document.status].map((value) => String(value ?? "").trim().toLowerCase());
  if (statuses.some((value) => TO_FIX.has(value))) return "to_fix";
  if (statuses.some((value) => VALIDATED.has(value))) return "validated";
  if (statuses.some((value) => WAIVED.has(value))) return "waived";
  if (document.issuedByAgency) return "validated";
  // Une demande de pièce encore « en attente » sans fichier n'est pas une preuve.
  if (statuses.every((value) => MISSING.has(value))) return document.documentName && document.documentName !== document.documentType ? "received" : null;
  return "received";
}

const EVIDENCE_RANK: Record<MilestoneEvidence, number> = { to_fix: 1, received: 2, waived: 3, validated: 4 };

/** Meilleure preuve connue pour chaque jalon (une pièce validée l'emporte sur une version refusée plus ancienne). */
export function collectMilestoneEvidence(documents: MilestoneDocument[]): Map<ProcedureMilestoneId, MilestoneEvidence> {
  const evidence = new Map<ProcedureMilestoneId, MilestoneEvidence>();
  for (const document of documents) {
    const id = detectMilestone(document.documentType, document.documentName);
    if (!id) continue;
    const state = evidenceOf(document);
    if (!state) continue;
    const previous = evidence.get(id);
    if (!previous || EVIDENCE_RANK[state] > EVIDENCE_RANK[previous]) evidence.set(id, state);
  }
  return evidence;
}

export type TrackMilestoneState = "validated" | "received" | "to_fix" | "missing";
export type TrackStepState = "done" | "review" | "to_fix" | "current" | "todo";

export type ProcedureTrackStep = {
  id: string;
  label: string;
  /** Explication courte de l'étape officielle (ce qu'elle demande), affichée sous son titre dans l'espace candidat et la fiche 360. */
  description: string;
  /** Position de l'étape dans le parcours complet (pour la barre « Étape N sur M »). */
  journeyIndex: number;
  state: TrackStepState;
  milestones: Array<StepMilestone & { state: TrackMilestoneState }>;
};

export type ProcedureTrack = {
  /** « Résidence permanente / installation · Canada » : le type choisi est toujours rappelé. */
  title: string;
  kind: ProcedureKind;
  kindLabel: string;
  steps: ProcedureTrackStep[];
  total: number;
  done: number;
  /** Étape officielle à mener maintenant (première non franchie). */
  currentLabel: string | null;
  /** Phrase d'action pour la carte « prochaine étape » et la fiche 360. */
  nextAction: string | null;
  /** Nombre de jalons appuyés par une pièce (validée ou en vérification). */
  evidenceCount: number;
};

/** Index des étapes officielles du pays dans le parcours (après les 13 étapes de traitement de l'agence). */
export function officialStepIndexes(journey: Pick<CandidateJourney, "steps" | "stepOrigins">): number[] {
  const origins = journey.stepOrigins;
  return journey.steps.map((_, index) => index).filter((index) => (origins ? origins[index] >= 13 : index >= 13));
}

function milestoneState(evidence: MilestoneEvidence | undefined): TrackMilestoneState {
  if (evidence === "validated" || evidence === "waived") return "validated";
  if (evidence === "received") return "received";
  if (evidence === "to_fix") return "to_fix";
  return "missing";
}

const joinLabels = (labels: string[]) => labels.slice(0, 3).join(", ") + (labels.length > 3 ? "…" : "");

export function buildProcedureTrack(input: {
  journey: Pick<CandidateJourney, "steps" | "stepOrigins" | "country" | "visaType">;
  documents: MilestoneDocument[];
  /** Décision favorable enregistrée : toutes les étapes officielles sont franchies. */
  approved?: boolean;
  procedureLabel?: string | null;
}): ProcedureTrack {
  const { journey } = input;
  const evidence = collectMilestoneEvidence(input.documents);
  const kind = resolveProcedureKind(input.procedureLabel, journey.visaType);
  const kindLabel = procedureKindLabel(kind);
  const steps: ProcedureTrackStep[] = officialStepIndexes(journey).map((journeyIndex) => {
    const step = journey.steps[journeyIndex];
    const milestones = stepMilestones(step).map((milestone) => ({ ...milestone, state: milestoneState(evidence.get(milestone.id)) }));
    const required = milestones.filter((milestone) => !milestone.optional);
    const decisive = required.length ? required : milestones.filter((milestone) => milestone.state !== "missing");
    let state: TrackStepState = "todo";
    if (input.approved) state = "done";
    else if (decisive.length && decisive.every((milestone) => milestone.state === "validated")) state = "done";
    else if (milestones.some((milestone) => milestone.state === "to_fix")) state = "to_fix";
    else if (decisive.length && decisive.every((milestone) => milestone.state !== "missing")) state = "review";
    return { id: step.id, label: step.label, description: step.description, journeyIndex, state, milestones };
  });
  // Étape sans pièce identifiable (objet du séjour, choix du programme…) : franchie dès qu'une étape suivante a avancé par ses pièces.
  for (let index = steps.length - 1, laterMoved = false; index >= 0; index -= 1) {
    const item = steps[index];
    if (!item.milestones.length && laterMoved && item.state === "todo") item.state = "done";
    if (item.state === "done" || item.state === "review") laterMoved = true;
  }
  const current = steps.find((step) => step.state !== "done") ?? null;
  if (current && current.state === "todo") current.state = "current";
  const nextAction = (() => {
    if (!current) return steps.length ? "Toutes les étapes officielles sont franchies : suivez les consignes de votre conseiller pour la suite." : null;
    const missing = current.milestones.filter((milestone) => milestone.state === "missing" && !milestone.optional).map((milestone) => milestone.label);
    const toFix = current.milestones.filter((milestone) => milestone.state === "to_fix").map((milestone) => milestone.label);
    const inReview = current.milestones.filter((milestone) => milestone.state === "received").map((milestone) => milestone.label);
    if (toFix.length) return `${current.label} : pièce à corriger (${joinLabels(toFix)}).`;
    if (missing.length) return `${current.label} : à fournir dès que vous l’avez (${joinLabels(missing)}).`;
    if (inReview.length) return `${current.label} : vérification en cours par votre conseiller (${joinLabels(inReview)}).`;
    return `${current.label} : votre conseiller vous indique les pièces à préparer.`;
  })();
  return {
    title: `${kindLabel} · ${journey.country}`,
    kind,
    kindLabel,
    steps,
    total: steps.length,
    done: steps.filter((step) => step.state === "done").length,
    currentLabel: current?.label ?? null,
    nextAction,
    evidenceCount: steps.reduce((sum, step) => sum + step.milestones.filter((milestone) => milestone.state === "validated" || milestone.state === "received").length, 0),
  };
}

/**
 * Phrase ajoutée à la notification « Document validé » quand la pièce correspond à un jalon de procédure : le candidat comprend
 * que son dossier a avancé. Null quand la pièce n'est pas un jalon (aucune promesse, aucune étape inventée).
 */
export function milestoneNotificationLine(documentType: string | null | undefined): string | null {
  const id = detectMilestone(documentType);
  if (!id || id === "passport" || id === "cv") return null;
  return `Jalon de votre procédure enregistré : ${milestoneLabel(id)}. L’avancement de votre dossier est mis à jour dans votre espace.`;
}
