/**
 * Questions propres à une offre d'emploi (posées par l'employeur ou par l'agence) et réponses des candidats.
 *
 * Principes :
 * - les questions complètent le formulaire de candidature existant (directe sans compte, ou depuis l'espace candidat) : elles ne le remplacent pas ;
 * - une réponse n'écarte jamais un candidat : la « réponse attendue » est une information réservée à l'agence, jamais montrée au candidat ;
 * - le texte des questions passe la même modération que l'offre (pas de coordonnées, pas de demande d'argent) et ne peut pas porter
 *   sur un motif de discrimination (âge, religion, origine, situation familiale, santé, grossesse, opinions) ;
 * - l'employeur ne voit jamais les réponses : l'agence présente le candidat, avec son accord.
 */
import { scanOfferText } from "./jobOffers";

export const JOB_QUESTION_TYPES = ["yes_no", "single_choice", "short_text", "long_text", "number"] as const;
export type JobQuestionType = (typeof JOB_QUESTION_TYPES)[number];
export const JOB_QUESTION_TYPE_LABELS: Record<JobQuestionType, string> = {
  yes_no: "Oui / Non",
  single_choice: "Choix dans une liste",
  short_text: "Réponse courte",
  long_text: "Réponse détaillée",
  number: "Nombre",
};

export const MAX_JOB_OFFER_QUESTIONS = 8;
export const MAX_QUESTION_LABEL = 200;
export const MAX_QUESTION_HELP = 200;
export const MAX_CHOICE_OPTIONS = 8;
export const MAX_CHOICE_OPTION = 80;
export const ANSWER_MAX_LENGTH: Record<JobQuestionType, number> = { yes_no: 3, single_choice: MAX_CHOICE_OPTION, short_text: 300, long_text: 1500, number: 12 };
export const YES = "Oui";
export const NO = "Non";

export type JobOfferQuestion = {
  id: string;
  label: string;
  type: JobQuestionType;
  required: boolean;
  help: string | null;
  /** Choix proposés (type « single_choice » uniquement). */
  options: string[];
  /** Réponse attendue (oui/non ou choix) : visible de l'agence seulement, ne bloque jamais la candidature. */
  expected: string | null;
};

/** Question telle que la voit le candidat : sans la réponse attendue. */
export type PublicJobOfferQuestion = Omit<JobOfferQuestion, "expected">;

export type JobOfferAnswer = {
  questionId: string;
  label: string;
  type: JobQuestionType;
  value: string;
  /** true/false si l'agence a indiqué une réponse attendue, null sinon. Information, jamais un refus. */
  matchesExpected: boolean | null;
};

const clean = (value: unknown, max: number) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/** Lecture tolérante (JSON stocké, saisie du formulaire) : ignore les entrées vides ou invalides, borne tout, attribue des identifiants stables. */
export function normalizeJobOfferQuestions(raw: unknown): JobOfferQuestion[] {
  let value = raw;
  if (typeof value === "string") {
    try { value = JSON.parse(value); } catch { return []; }
  }
  if (!Array.isArray(value)) return [];
  const used = new Set<string>();
  const out: JobOfferQuestion[] = [];
  for (const entry of value) {
    if (out.length >= MAX_JOB_OFFER_QUESTIONS) break;
    if (!entry || typeof entry !== "object") continue;
    const item = entry as Record<string, unknown>;
    const label = clean(item.label, MAX_QUESTION_LABEL);
    if (label.length < 3) continue;
    const type = (JOB_QUESTION_TYPES as readonly string[]).includes(String(item.type)) ? (item.type as JobQuestionType) : "short_text";
    const options = type === "single_choice"
      ? Array.from(new Set((Array.isArray(item.options) ? item.options : []).map((option) => clean(option, MAX_CHOICE_OPTION)).filter(Boolean))).slice(0, MAX_CHOICE_OPTIONS)
      : [];
    let id = clean(item.id, 24).replace(/[^a-z0-9_-]/gi, "").toLowerCase();
    if (!id || used.has(id)) {
      let n = out.length + 1;
      while (used.has(`q${n}`)) n += 1;
      id = `q${n}`;
    }
    used.add(id);
    const expectedRaw = clean(item.expected, MAX_CHOICE_OPTION);
    const expected = type === "yes_no" ? ([YES, NO].includes(expectedRaw) ? expectedRaw : null) : type === "single_choice" ? (options.includes(expectedRaw) ? expectedRaw : null) : null;
    out.push({ id, label, type, required: item.required === true, help: clean(item.help, MAX_QUESTION_HELP) || null, options, expected });
  }
  return out;
}

export const publicJobOfferQuestions = (questions: JobOfferQuestion[]): PublicJobOfferQuestion[] => questions.map(({ expected: _expected, ...rest }) => rest);

/** Sujets qu'une question ne peut pas aborder (discrimination à l'embauche). Liste volontairement courte et explicite.
 * Mot entier, accents compris (\b ne reconnaît pas « â », « é »…). */
const words = (source: string) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${source})(?![\\p{L}\\p{N}])`, "iu");
const SENSITIVE_TOPICS: Array<[RegExp, string]> = [
  [words("quel\\s+âge|votre\\s+âge|âgée?\\s+de|date\\s+de\\s+naissance|année\\s+de\\s+naissance"), "l'âge"],
  [words("religion|religieu(?:x|se)|confession|musulmane?|chrétienne?|catholique|protestante?|culte"), "la religion"],
  [words("ethnie|ethnique|tribu|tribale?|race|couleur\\s+de\\s+peau"), "l'origine"],
  [words("mariée?|célibataire|situation\\s+(?:matrimoniale|familiale)|enfants?\\s+à\\s+charge|avez[- ]vous\\s+des\\s+enfants"), "la situation familiale"],
  [words("enceinte|grossesse|projet\\s+d'enfant"), "la grossesse"],
  [words("handicapée?|handicap|maladies?|séropositi\\p{L}*|vih|état\\s+de\\s+santé"), "la santé"],
  [words("parti\\s+politique|opinions?\\s+politiques?|syndicat|syndiquée?|orientation\\s+sexuelle"), "les opinions ou la vie privée"],
];

/** Problèmes qui empêchent de publier l'offre (et que l'employeur doit corriger avant l'envoi à l'agence). */
export function jobOfferQuestionIssues(questions: JobOfferQuestion[]): string[] {
  const issues: string[] = [];
  questions.forEach((question, index) => {
    const name = `Question ${index + 1}`;
    const text = `${question.label}\n${question.help ?? ""}\n${question.options.join("\n")}`;
    const flags = scanOfferText(text);
    if (flags.contact.length > 0) issues.push(`${name} : retirez les coordonnées (${flags.contact.slice(0, 2).join(", ")}).`);
    if (flags.money.length > 0) issues.push(`${name} : aucune demande d'argent n'est admise.`);
    const topic = SENSITIVE_TOPICS.find(([pattern]) => pattern.test(text));
    if (topic) issues.push(`${name} : une question ne peut pas porter sur ${topic[1]}.`);
    if (question.type === "single_choice" && question.options.length < 2) issues.push(`${name} : indiquez au moins deux choix.`);
  });
  return issues;
}

/**
 * Vérifie les réponses du candidat. Les questions obligatoires doivent recevoir une réponse ; aucune réponse n'écarte le candidat.
 * Les réponses à des questions inconnues sont ignorées (offre modifiée entre l'affichage et l'envoi : le candidat est prévenu par l'erreur).
 */
export function validateJobOfferAnswers(questions: JobOfferQuestion[], raw: Record<string, unknown> | null | undefined): { answers: JobOfferAnswer[]; errors: string[] } {
  const answers: JobOfferAnswer[] = [];
  const errors: string[] = [];
  const given = raw && typeof raw === "object" ? raw : {};
  for (const question of questions) {
    const value = clean(given[question.id], question.type === "long_text" ? ANSWER_MAX_LENGTH.long_text : ANSWER_MAX_LENGTH[question.type]);
    if (!value) {
      if (question.required) errors.push(`Répondez à la question « ${question.label} ».`);
      continue;
    }
    if (question.type === "yes_no" && value !== YES && value !== NO) { errors.push(`Répondez par Oui ou Non à « ${question.label} ».`); continue; }
    if (question.type === "single_choice" && !question.options.includes(value)) { errors.push(`Choisissez une réponse proposée pour « ${question.label} ».`); continue; }
    if (question.type === "number" && !/^\d{1,9}(?:[.,]\d{1,2})?$/.test(value)) { errors.push(`Indiquez un nombre pour « ${question.label} ».`); continue; }
    answers.push({ questionId: question.id, label: question.label, type: question.type, value, matchesExpected: question.expected ? value === question.expected : null });
  }
  return { answers, errors };
}

/** Réponses stockées (JSON) relues de façon tolérante. */
export function normalizeJobOfferAnswers(raw: unknown): JobOfferAnswer[] {
  let value = raw;
  if (typeof value === "string") {
    try { value = JSON.parse(value); } catch { return []; }
  }
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object")
    .map((item) => ({
      questionId: clean(item.questionId, 24),
      label: clean(item.label, MAX_QUESTION_LABEL),
      type: ((JOB_QUESTION_TYPES as readonly string[]).includes(String(item.type)) ? item.type : "short_text") as JobQuestionType,
      value: String(item.value ?? "").trim().slice(0, ANSWER_MAX_LENGTH.long_text),
      matchesExpected: typeof item.matchesExpected === "boolean" ? item.matchesExpected : null,
    }))
    .filter((item) => item.label && item.value);
}

/** Résumé d'une ligne pour les notifications et les listes de l'administration. */
export function jobOfferAnswersSummary(answers: JobOfferAnswer[]): string {
  const different = answers.filter((answer) => answer.matchesExpected === false).length;
  if (answers.length === 0) return "";
  return `${answers.length} réponse(s) aux questions de l'offre${different ? `, ${different} différente(s) de la réponse attendue` : ""}`;
}
