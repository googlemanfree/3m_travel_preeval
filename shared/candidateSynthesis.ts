import { buildClientPlan, sameExpectedPiece } from "./dynamicForm/clientPlan";
import { COLUMN_FIELD_KEYS, type ColumnFieldKey } from "./dynamicForm/types";
import { ageAt, canonicalCountry, checkRecordCoherence, projectKindOf, type ProjectKind } from "./dataCoherence";
import { comparePassportWithCandidate, parseIsoDate, passportExpiryStatus, type PassportIdentity } from "./passportIdentity";
import type { ChecklistProgressSnapshot } from "./countryProcedureChecklist";
import type { OfficialSource } from "./officialSourceCatalog";

/**
 * Synthèse d'un candidat : croise (1) ce qu'il a DÉCLARÉ, (2) ce que demande le PAYS pour CE type de visa (liste de pièces, sources
 * officielles) et (3) les PIÈCES réellement reçues. Fonction pure : aucune base, aucune IA, aucun envoi.
 *
 * Règles de contenu : chaque ligne vient d'une donnée précise du dossier. La synthèse mesure la PRÉPARATION du dossier ; elle ne dit jamais
 * qu'un visa, un emploi ou une admission sera obtenu, n'annonce aucun seuil, délai ou montant (ceux-ci viennent de la source officielle) et
 * ne remplace pas la décision du conseiller. Les points signalés sont des questions à clarifier, jamais des accusations.
 */

export type SynthesisDocument = { documentType?: string | null; documentName?: string | null; reviewStatus?: string | null; uploadedAt?: Date | string | null };

export type SynthesisInput = {
  now: Date;
  candidate: { fullName?: string | null; dateOfBirth?: string | null; age?: number | string | null; email?: string | null; phone?: string | null };
  destination: string | null;
  visaType: string | null;
  procedureLabel: string | null;
  procedureKindLabel?: string | null;
  projectType: string | null;
  /** Zone enregistrée sur le dossier (schengen / canada / autre), contrôlée contre le pays. */
  destinationCategory?: string | null;
  /** Réponses du formulaire dynamique (déjà nettoyées côté serveur). */
  details: Record<string, unknown> | null;
  /** Champs enregistrés en colonnes de l'évaluation (niveau d'études, expérience, langues…). */
  columns: Partial<Record<ColumnFieldKey, string | null | undefined>>;
  checklist: ChecklistProgressSnapshot | null;
  documents: SynthesisDocument[];
  officialSources: OfficialSource[];
  /** Identité lue sur le passeport par un agent (jamais déduite automatiquement). */
  passportIdentity?: PassportIdentity | null;
  pendingClarifications?: number;
};

export type ReadinessLevel = "a_completer" | "en_verification" | "pret_revue";
export type SynthesisProfileRow = { label: string; value: string | null };
export type SynthesisPieceState = "missing" | "received" | "verified" | "replace";
export type SynthesisPiece = { label: string; comment: string; state: SynthesisPieceState; stateLabel: string };
export type SynthesisIssue = { code: string; severity: "erreur" | "avertissement" | "info"; message: string };
export type SynthesisAction = { priority: number; label: string; reason: string };

export type CandidateSynthesis = {
  title: string;
  country: string;
  visaLabel: string;
  procedureKindLabel: string | null;
  readiness: { level: ReadinessLevel; label: string; detail: string };
  profile: { rows: SynthesisProfileRow[]; answers: Array<{ question: string; answer: string }>; missing: string[]; percent: number };
  documents: { total: number; verified: number; received: number; missing: number; replace: number; percent: number; pieces: SynthesisPiece[] };
  issues: SynthesisIssue[];
  actions: SynthesisAction[];
  officialSources: OfficialSource[];
  disclaimer: string;
};

/** Ce que le candidat verrait : uniquement l'état de ses pièces et de ses informations, sans appréciation interne ni point de vigilance. */
export type CandidateSynthesisView = {
  headline: string;
  received: string[];
  toProvide: Array<{ label: string; comment: string }>;
  toUpdate: string[];
  infoToComplete: string[];
  nextStep: string;
  disclaimer: string;
};

export const SYNTHESIS_DISCLAIMER =
  "Cette synthèse mesure la préparation du dossier à partir des informations et des pièces transmises. Elle ne garantit aucune décision : seule l'autorité compétente décide, et chaque exigence se confirme sur la source officielle du pays.";

/** Espace client : la version candidat reste désactivée tant que les formulations n'ont pas été validées par la direction. */
export const CANDIDATE_SYNTHESIS_VALIDATED = false;

const PIECE_STATE_LABELS: Record<SynthesisPieceState, string> = { missing: "À fournir", received: "Reçue — à vérifier", verified: "Vérifiée par l'agence", replace: "À remplacer" };

const fold = (value: string | null | undefined) => (value ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

/** Informations utiles au traitement selon le type de projet (jamais des conditions d'admissibilité). */
const PROFILE_FIELDS: Record<ProjectKind, Array<{ key: ColumnFieldKey; label: string }>> = {
  etudes: [
    { key: "educationLevel", label: "Niveau d'études" }, { key: "diplomaTitle", label: "Dernier diplôme" }, { key: "fieldOfStudy", label: "Domaine d'études" },
    { key: "graduationYear", label: "Année d'obtention" }, { key: "frenchLevel", label: "Niveau de français" }, { key: "englishLevel", label: "Niveau d'anglais" },
  ],
  travail: [
    { key: "educationLevel", label: "Niveau d'études" }, { key: "currentJobTitle", label: "Poste actuel ou visé" }, { key: "employmentStatus", label: "Situation professionnelle" },
    { key: "yearsOfExperience", label: "Années d'expérience" }, { key: "industrySector", label: "Secteur" }, { key: "frenchLevel", label: "Niveau de français" }, { key: "englishLevel", label: "Niveau d'anglais" },
  ],
  residence: [
    { key: "educationLevel", label: "Niveau d'études" }, { key: "yearsOfExperience", label: "Années d'expérience" }, { key: "frenchLevel", label: "Niveau de français" }, { key: "englishLevel", label: "Niveau d'anglais" },
  ],
  famille: [], tourisme: [], evisa: [], affaires: [{ key: "currentJobTitle", label: "Activité" }], autre: [],
};
/** Champs dont l'absence est signalée (les niveaux de langue : au moins un des deux). */
const REQUIRED_KEYS: Record<ProjectKind, ColumnFieldKey[]> = {
  etudes: ["educationLevel", "diplomaTitle", "graduationYear"], travail: ["educationLevel", "yearsOfExperience"], residence: ["educationLevel", "yearsOfExperience"],
  famille: [], tourisme: [], evisa: [], affaires: [], autre: [],
};

const anyDocument = (documents: SynthesisDocument[], pattern: RegExp) => documents.some((document) => pattern.test(fold(`${document.documentType ?? ""} ${document.documentName ?? ""}`)));

export function buildCandidateSynthesis(input: SynthesisInput): CandidateSynthesis {
  const country = canonicalCountry(input.destination)?.name ?? (input.destination?.trim() || "Destination à préciser");
  const visaLabel = input.procedureLabel?.trim() || input.visaType?.trim() || "Procédure à qualifier";
  const kind = projectKindOf(input.projectType, input.visaType, input.procedureLabel);
  const columns: Record<string, string> = {};
  for (const key of COLUMN_FIELD_KEYS) columns[key] = text(input.columns[key]);

  // 1) Profil déclaré
  const rows: SynthesisProfileRow[] = PROFILE_FIELDS[kind].map((field) => ({ label: field.label, value: columns[field.key] || null }));
  const missing = REQUIRED_KEYS[kind].filter((key) => !columns[key]).map((key) => PROFILE_FIELDS[kind].find((field) => field.key === key)?.label ?? key);
  const languageNeeded = PROFILE_FIELDS[kind].some((field) => field.key === "frenchLevel");
  if (languageNeeded && !columns.frenchLevel && !columns.englishLevel) missing.push("Niveau de langue");
  const plan = buildClientPlan({ projectType: input.projectType, country: input.destination, details: input.details ?? null, columns: columns as Record<string, string> });
  const answers = plan ? plan.answers.map((item) => ({ question: item.question, answer: item.answer })) : [];
  for (const label of plan?.completeness.missingRequired ?? []) if (!missing.includes(label)) missing.push(label);
  const requiredTotal = REQUIRED_KEYS[kind].length + (languageNeeded ? 1 : 0) + (plan?.completeness.total ?? 0);
  const answeredTotal = requiredTotal - missing.length;
  const profilePercent = requiredTotal > 0 ? Math.max(0, Math.min(100, Math.round((answeredTotal / requiredTotal) * 100))) : 100;

  // 2) Pièces attendues pour CE pays et CE type de visa
  const checklist = input.checklist;
  // Une même pièce demandée sous deux libellés (« CV actualisé » / « CV exploitable », « Diplômes » / « Diplômes et attestations ») compte une fois ;
  // une pièce reçue sous un autre nom que celui de la liste (« CV du candidat ») est reconnue par son mot-clé (passeport, CV, diplôme…).
  const rank: Record<SynthesisPieceState, number> = { missing: 0, received: 1, verified: 2, replace: 3 };
  const pieces: SynthesisPiece[] = [];
  // Les lignes issues des étapes du parcours (rendez-vous, notification officielle…) sont des étapes ultérieures, pas des pièces à fournir d'emblée.
  for (const line of (checklist?.lines ?? []).filter((item) => item.source !== "journey")) {
    let state: SynthesisPieceState = line.state;
    if (state === "missing") {
      const matches = input.documents.filter((document) => sameExpectedPiece(line.documentType, `${document.documentType ?? ""} ${document.documentName ?? ""}`));
      if (matches.length) {
        const statuses = matches.map((document) => fold(document.reviewStatus));
        state = statuses.some((status) => /reject|refus/.test(status)) ? "replace" : statuses.some((status) => /verif|approv|valid/.test(status)) ? "verified" : "received";
      }
    }
    const twin = pieces.find((piece) => sameExpectedPiece(piece.label, line.documentType));
    if (twin) {
      if (rank[state] > rank[twin.state]) { twin.state = state; twin.stateLabel = PIECE_STATE_LABELS[state]; }
      continue;
    }
    pieces.push({ label: line.documentType, comment: line.comment, state, stateLabel: PIECE_STATE_LABELS[state] });
  }
  const countOf = (state: SynthesisPieceState) => pieces.filter((piece) => piece.state === state).length;
  const documents = {
    total: pieces.length,
    verified: pieces.filter((piece) => piece.state === "verified").length,
    received: pieces.filter((piece) => piece.state === "received").length,
    missing: pieces.filter((piece) => piece.state === "missing").length,
    replace: pieces.filter((piece) => piece.state === "replace").length,
    percent: pieces.length ? Math.round(((countOf("verified") + countOf("received")) / pieces.length) * 100) : 0,
    pieces,
  };

  // 3) Points à clarifier (déclaré ↔ pièces ↔ pays)
  const issues: SynthesisIssue[] = [];
  const addIssue = (code: string, severity: SynthesisIssue["severity"], message: string) => { if (!issues.some((issue) => issue.code === code)) issues.push({ code, severity, message }); };
  const coherence = checkRecordCoherence({
    destinationCategory: input.destinationCategory, destinationCountry: input.destination, projectType: input.projectType,
    dateOfBirth: input.candidate.dateOfBirth, age: input.candidate.age, yearsOfExperience: columns.yearsOfExperience, graduationYear: columns.graduationYear,
    email: input.candidate.email, phone: input.candidate.phone,
  }, input.now);
  for (const issue of coherence) if (issue.severity !== "info") addIssue(issue.code, issue.severity, issue.message);

  const hasPassportDoc = anyDocument(input.documents, /passeport|passport/);
  const identity = input.passportIdentity ?? null;
  if (identity) {
    const expiry = passportExpiryStatus(identity.expiryDate, input.now, identity.plannedTravelDate);
    if (expiry.status === "expired") addIssue("PASSEPORT_EXPIRE", "erreur", expiry.message);
    else if (expiry.status === "too_short") addIssue("PASSEPORT_COURT", "avertissement", expiry.message);
    for (const gap of comparePassportWithCandidate({ fullName: input.candidate.fullName, dateOfBirth: input.candidate.dateOfBirth }, identity)) addIssue(`PASSEPORT_${gap.field.toUpperCase()}`, "avertissement", gap.message);
  }
  const languageLevel = `${columns.frenchLevel} ${columns.englishLevel}`.toLowerCase();
  const declaredLanguage = /\b(b2|c1|c2)\b/.exec(languageLevel)?.[1]?.toUpperCase();
  if (declaredLanguage && !anyDocument(input.documents, /langue|tcf|tef|delf|dalf|ielts|toefl|toeic|goethe|language/)) {
    addIssue("LANGUE_SANS_JUSTIFICATIF", "info", `Niveau de langue déclaré (${declaredLanguage}) sans résultat de test reçu : à demander si la procédure l'exige.`);
  }
  if (columns.educationLevel && !/aucun|sans/.test(fold(columns.educationLevel)) && !anyDocument(input.documents, /diplom|attestation de reussite|releve|transcript|licence|master|bac/)) {
    addIssue("DIPLOME_SANS_COPIE", "info", `Niveau d'études déclaré (${columns.educationLevel}) sans copie de diplôme ou de relevé reçue.`);
  }
  const years = Number(/(\d+(?:[.,]\d+)?)/.exec(columns.yearsOfExperience)?.[1]?.replace(",", ".") ?? 0);
  if (years > 0 && !anyDocument(input.documents, /cv|curriculum|attestation|employ|contrat|travail/)) {
    addIssue("EXPERIENCE_SANS_JUSTIFICATIF", "info", `${years} an(s) d'expérience déclaré(s) sans CV ni attestation reçus.`);
  }
  for (const flag of plan?.flags ?? []) addIssue(`FORM_${flag.code}`, "avertissement", flag.message);
  const fundsMissing = pieces.some((piece) => piece.state === "missing" && /ressource|fonds|financ|bancaire/.test(fold(piece.label)));
  if (fundsMissing && /(financ|fonds|ressource)/.test(fold(JSON.stringify(input.details ?? {})))) addIssue("FONDS_SANS_JUSTIFICATIF", "info", "Un financement ou des ressources sont mentionnés dans le formulaire, mais aucun justificatif n'est encore reçu.");

  // 4) Niveau de préparation (qualitatif, jamais une probabilité)
  const hasError = issues.some((issue) => issue.severity === "erreur");
  let level: ReadinessLevel;
  let detail: string;
  if (documents.total === 0) {
    level = "a_completer";
    detail = "La liste de pièces de cette procédure n'est pas encore définie : à qualifier avec le candidat.";
  } else if (documents.missing > 0 || documents.replace > 0 || missing.length > 0 || hasError) {
    level = "a_completer";
    const parts = [documents.missing ? `${documents.missing} pièce(s) à fournir` : "", documents.replace ? `${documents.replace} à remplacer` : "", missing.length ? `${missing.length} information(s) à compléter` : "", hasError ? "incohérence à corriger" : ""].filter(Boolean);
    detail = `Dossier à compléter : ${parts.join(", ")}.`;
  } else if (documents.received > 0 || (input.pendingClarifications ?? 0) > 0) {
    level = "en_verification";
    detail = `Toutes les pièces attendues sont reçues ; ${documents.received} reste(nt) à vérifier par le conseiller.`;
  } else {
    level = "pret_revue";
    detail = "Pièces vérifiées et informations renseignées : prêt pour la revue finale du conseiller (sans présumer de la décision de l'autorité).";
  }
  const readiness = { level, label: level === "a_completer" ? "À compléter" : level === "en_verification" ? "En vérification" : "Prêt pour la revue finale", detail };

  // 5) Actions ordonnées pour le conseiller
  const actions: SynthesisAction[] = [];
  const addAction = (label: string, reason: string) => actions.push({ priority: actions.length + 1, label, reason });
  for (const issue of issues.filter((item) => item.severity === "erreur")) addAction("Corriger l'incohérence signalée", issue.message);
  for (const piece of pieces.filter((item) => item.state === "replace")) addAction(`Demander le remplacement : ${piece.label}`, "La pièce reçue a été refusée ou doit être mise à jour.");
  const missingPieces = pieces.filter((item) => item.state === "missing");
  if (missingPieces.length) addAction(`Demander ${missingPieces.length} pièce(s) manquante(s)`, missingPieces.slice(0, 5).map((item) => item.label).join(", ") + (missingPieces.length > 5 ? "…" : ""));
  if (missing.length) addAction("Compléter les informations du formulaire", missing.slice(0, 5).join(", "));
  if (hasPassportDoc && !identity) addAction("Saisir l'identité lue sur le passeport", "Permet le contrôle automatique de la validité et de la cohérence du nom et de la date de naissance.");
  const toVerify = pieces.filter((item) => item.state === "received");
  if (toVerify.length) addAction(`Vérifier ${toVerify.length} pièce(s) reçue(s)`, toVerify.slice(0, 5).map((item) => item.label).join(", "));
  for (const item of plan?.staffActions.slice(0, 3) ?? []) if (item.id !== "review") addAction(item.text, "Selon les réponses du formulaire.");
  for (const issue of issues.filter((item) => item.severity !== "erreur").slice(0, 4)) addAction("Clarifier avec le candidat", issue.message);
  if ((input.pendingClarifications ?? 0) > 0) addAction("Répondre aux clarifications documentaires en attente", `${input.pendingClarifications} demande(s) en attente.`);
  addAction(`Vérifier les exigences à jour pour ${country}`, input.officialSources.length ? `Source officielle : ${input.officialSources[0].label}.` : "Aucune source officielle enregistrée pour cette procédure : à ajouter.");

  return {
    title: `Synthèse du dossier — ${country} · ${visaLabel}`,
    country,
    visaLabel,
    procedureKindLabel: input.procedureKindLabel ?? null,
    readiness,
    profile: { rows, answers, missing, percent: profilePercent },
    documents,
    issues,
    actions,
    officialSources: input.officialSources,
    disclaimer: SYNTHESIS_DISCLAIMER,
  };
}

/** Version candidat : mêmes données, sans point de vigilance ni appréciation interne ; formulée comme une préparation. */
export function candidateViewOf(synthesis: CandidateSynthesis): CandidateSynthesisView {
  const received = synthesis.documents.pieces.filter((piece) => piece.state === "received" || piece.state === "verified").map((piece) => piece.label);
  const toProvide = synthesis.documents.pieces.filter((piece) => piece.state === "missing").map((piece) => ({ label: piece.label, comment: piece.comment }));
  const toUpdate = synthesis.documents.pieces.filter((piece) => piece.state === "replace").map((piece) => piece.label);
  const infoToComplete = synthesis.profile.missing;
  const nextStep = toUpdate.length ? "Remplacer les pièces signalées ci-dessus : votre conseiller vous indique ce qui doit être corrigé."
    : toProvide.length ? "Déposer les pièces à fournir : votre conseiller vérifie chacune d'elles avant tout dépôt."
    : infoToComplete.length ? "Compléter les informations manquantes de votre formulaire."
    : "Votre conseiller vérifie vos pièces et vous indique la suite.";
  return {
    headline: `Votre dossier ${synthesis.country} · ${synthesis.visaLabel}`,
    received, toProvide, toUpdate, infoToComplete, nextStep,
    disclaimer: synthesis.disclaimer,
  };
}

/** Texte brut de la synthèse (impression, copie dans une note) : une ligne par donnée, sans mise en forme. */
export function synthesisToText(synthesis: CandidateSynthesis): string {
  const lines: string[] = [synthesis.title, `Niveau de préparation : ${synthesis.readiness.label} — ${synthesis.readiness.detail}`, ""];
  lines.push("PROFIL DÉCLARÉ");
  for (const row of synthesis.profile.rows) lines.push(`- ${row.label} : ${row.value ?? "non renseigné"}`);
  for (const answer of synthesis.profile.answers) lines.push(`- ${answer.question} : ${answer.answer}`);
  lines.push("", `PIÈCES (${synthesis.documents.verified} vérifiée(s), ${synthesis.documents.received} reçue(s), ${synthesis.documents.missing} à fournir, ${synthesis.documents.replace} à remplacer)`);
  for (const piece of synthesis.documents.pieces) lines.push(`- ${piece.label} : ${piece.stateLabel}`);
  if (synthesis.issues.length) { lines.push("", "POINTS À CLARIFIER"); for (const issue of synthesis.issues) lines.push(`- ${issue.message}`); }
  lines.push("", "ACTIONS");
  for (const action of synthesis.actions) lines.push(`${action.priority}. ${action.label} — ${action.reason}`);
  if (synthesis.officialSources.length) { lines.push("", "SOURCES OFFICIELLES"); for (const source of synthesis.officialSources) lines.push(`- ${source.label} : ${source.url}`); }
  lines.push("", synthesis.disclaimer);
  return lines.join("\n");
}

/** Âge calculé à la date donnée, pour l'affichage (null si la date de naissance est absente ou illisible). */
export function synthesisAge(dateOfBirth: string | null | undefined, now: Date): number | null {
  const birth = parseIsoDate(dateOfBirth);
  return birth ? ageAt(birth, now) : null;
}
