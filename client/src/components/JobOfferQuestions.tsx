import { Plus, Trash2 } from "lucide-react";
import {
  JOB_QUESTION_TYPES,
  JOB_QUESTION_TYPE_LABELS,
  MAX_CHOICE_OPTIONS,
  MAX_JOB_OFFER_QUESTIONS,
  NO,
  YES,
  jobOfferQuestionIssues,
  normalizeJobOfferQuestions,
  type JobOfferAnswer,
  type JobOfferQuestion,
  type JobQuestionType,
  type PublicJobOfferQuestion,
} from "@shared/jobOfferQuestions";

/** Brouillon de question tel que saisi (les choix sont écrits un par ligne). */
export type QuestionDraft = { id?: string; label: string; type: JobQuestionType; required: boolean; help: string; optionsText: string; expected: string };

export const questionsToDrafts = (questions: JobOfferQuestion[] | null | undefined): QuestionDraft[] =>
  (questions ?? []).map((question) => ({ id: question.id, label: question.label, type: question.type, required: question.required, help: question.help ?? "", optionsText: question.options.join("\n"), expected: question.expected ?? "" }));

export const draftsToQuestions = (drafts: QuestionDraft[]): JobOfferQuestion[] =>
  normalizeJobOfferQuestions(drafts.map((draft) => ({ id: draft.id, label: draft.label, type: draft.type, required: draft.required, help: draft.help, options: draft.optionsText.split("\n"), expected: draft.expected })));

/** Charge utile envoyée au serveur (mêmes champs que la saisie, normalisés). */
export const draftsToPayload = (drafts: QuestionDraft[]) => draftsToQuestions(drafts).map((question) => ({ ...question, help: question.help ?? null, expected: question.expected ?? null }));

/**
 * Éditeur des questions propres à une offre (administration et portail employeur). Les problèmes (coordonnées, demande d'argent,
 * sujet discriminatoire, choix manquants) sont affichés pendant la saisie et bloquent la publication côté serveur.
 */
export function JobOfferQuestionsEditor({ value, onChange, inputClass, showExpected = true }: { value: QuestionDraft[]; onChange: (next: QuestionDraft[]) => void; inputClass: string; showExpected?: boolean }) {
  const update = (index: number, patch: Partial<QuestionDraft>) => onChange(value.map((item, position) => (position === index ? { ...item, ...patch } : item)));
  const issues = jobOfferQuestionIssues(draftsToQuestions(value));
  return (
    <fieldset className="rounded-lg border border-slate-200 bg-white p-3 sm:col-span-2" data-testid="job-offer-questions-editor">
      <legend className="px-1 text-sm font-black text-slate-900">Questions aux candidats (facultatif)</legend>
      <p className="text-xs text-slate-600">Posez jusqu'à {MAX_JOB_OFFER_QUESTIONS} questions propres à ce poste (permis, disponibilité, certification…). Une réponse n'écarte jamais un candidat : 3M examine chaque profil. Interdit : âge, religion, origine, situation familiale, santé, grossesse, opinions.</p>
      <ol className="mt-2 space-y-3">
        {value.map((draft, index) => (
          <li key={draft.id ?? `new-${index}`} className="rounded-md bg-slate-50 p-2" data-testid={`job-offer-question-${index}`}>
            <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
              <label className="text-xs font-semibold text-slate-700">Question {index + 1}<input className={inputClass} maxLength={200} value={draft.label} onChange={(event) => update(index, { label: event.target.value })} placeholder="Ex. : Avez-vous un permis de conduire B valide ?" /></label>
              <label className="text-xs font-semibold text-slate-700">Type<select className={inputClass} value={draft.type} onChange={(event) => update(index, { type: event.target.value as JobQuestionType, expected: "" })}>{JOB_QUESTION_TYPES.map((type) => <option key={type} value={type}>{JOB_QUESTION_TYPE_LABELS[type]}</option>)}</select></label>
            </div>
            {draft.type === "single_choice" ? <label className="mt-2 block text-xs font-semibold text-slate-700">Choix proposés (un par ligne, {MAX_CHOICE_OPTIONS} au plus)<textarea className={`${inputClass} min-h-16 py-1`} rows={3} value={draft.optionsText} onChange={(event) => update(index, { optionsText: event.target.value })} /></label> : null}
            <label className="mt-2 block text-xs font-semibold text-slate-700">Précision pour le candidat (facultatif)<input className={inputClass} maxLength={200} value={draft.help} onChange={(event) => update(index, { help: event.target.value })} /></label>
            <div className="mt-2 flex flex-wrap items-end gap-3">
              <label className="flex items-center gap-2 text-xs text-slate-800"><input type="checkbox" checked={draft.required} onChange={(event) => update(index, { required: event.target.checked })} />Réponse obligatoire</label>
              {showExpected && (draft.type === "yes_no" || draft.type === "single_choice") ? (
                <label className="text-xs font-semibold text-slate-700">Réponse attendue (jamais montrée au candidat)<select className={inputClass} value={draft.expected} onChange={(event) => update(index, { expected: event.target.value })}><option value="">Aucune</option>{(draft.type === "yes_no" ? [YES, NO] : draft.optionsText.split("\n").map((item) => item.trim()).filter(Boolean)).map((option) => <option key={option} value={option}>{option}</option>)}</select></label>
              ) : null}
              <button type="button" className="ml-auto inline-flex items-center gap-1 text-xs font-semibold text-rose-800" onClick={() => onChange(value.filter((_, position) => position !== index))}><Trash2 className="h-3.5 w-3.5" aria-hidden="true" />Retirer</button>
            </div>
          </li>
        ))}
      </ol>
      {value.length < MAX_JOB_OFFER_QUESTIONS ? <button type="button" className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-teal-800" onClick={() => onChange([...value, { label: "", type: "yes_no", required: false, help: "", optionsText: "", expected: "" }])}><Plus className="h-4 w-4" aria-hidden="true" />Ajouter une question</button> : null}
      {issues.length > 0 ? <ul className="mt-2 list-disc rounded-md border border-rose-200 bg-rose-50 p-2 pl-6 text-xs text-rose-900" role="alert" data-testid="job-offer-question-issues">{issues.map((issue) => <li key={issue}>{issue}</li>)}</ul> : null}
    </fieldset>
  );
}

/** Champs de réponse côté candidat (formulaire public sans compte et espace candidat). */
export function JobOfferQuestionFields({ questions, answers, onChange, inputClass, labelClass = "text-sm font-semibold text-slate-800" }: { questions: PublicJobOfferQuestion[]; answers: Record<string, string>; onChange: (id: string, value: string) => void; inputClass: string; labelClass?: string }) {
  if (questions.length === 0) return null;
  return (
    <fieldset className="space-y-3 sm:col-span-2" data-testid="job-offer-question-fields">
      <legend className="text-base font-black text-slate-950">Questions de l'employeur</legend>
      {questions.map((question) => {
        const id = `job-question-${question.id}`;
        const label = <>{question.label}{question.required ? " *" : " (facultatif)"}</>;
        const help = question.help ? <span className="mt-0.5 block text-xs font-normal text-slate-600">{question.help}</span> : null;
        const value = answers[question.id] ?? "";
        if (question.type === "yes_no" || question.type === "single_choice") {
          const options = question.type === "yes_no" ? [YES, NO] : question.options;
          return (
            <div key={question.id} role="radiogroup" aria-labelledby={`${id}-label`} className={labelClass}>
              <span id={`${id}-label`} className="block">{label}</span>{help}
              <div className="mt-1 flex flex-wrap gap-2">
                {options.map((option) => (
                  <label key={option} className={`inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm font-normal ${value === option ? "border-blue-700 bg-blue-50 text-blue-950" : "border-slate-300 bg-white text-slate-800"}`}>
                    <input type="radio" name={id} value={option} checked={value === option} onChange={() => onChange(question.id, option)} />{option}
                  </label>
                ))}
              </div>
            </div>
          );
        }
        return (
          <label key={question.id} className={`block ${labelClass}`} htmlFor={id}>
            {label}{help}
            {question.type === "long_text"
              ? <textarea id={id} className={`${inputClass} min-h-24 py-2`} maxLength={1500} value={value} onChange={(event) => onChange(question.id, event.target.value)} />
              : <input id={id} className={inputClass} inputMode={question.type === "number" ? "decimal" : undefined} maxLength={question.type === "number" ? 12 : 300} value={value} onChange={(event) => onChange(question.id, question.type === "number" ? event.target.value.replace(/[^0-9.,]/g, "") : event.target.value)} />}
          </label>
        );
      })}
    </fieldset>
  );
}

/** Champs obligatoires restés vides : vérifiés avant l'envoi pour un message immédiat (le serveur revérifie). */
export const missingRequiredAnswers = (questions: PublicJobOfferQuestion[], answers: Record<string, string>) => questions.filter((question) => question.required && !(answers[question.id] ?? "").trim());

/** Réponses lues par l'agence (candidatures directes et depuis l'espace candidat). */
export function JobOfferAnswersList({ answers }: { answers?: JobOfferAnswer[] | null }) {
  if (!answers?.length) return null;
  return (
    <dl className="mt-2 grid gap-1 rounded-md bg-slate-50 p-2 text-xs" data-testid="job-offer-answers">
      {answers.map((answer) => (
        <div key={answer.questionId} className="sm:flex sm:gap-2">
          <dt className="font-semibold text-slate-700">{answer.label}</dt>
          <dd className="text-slate-900">{answer.value}{answer.matchesExpected === false ? <span className="ml-2 rounded-full border border-amber-300 bg-amber-50 px-2 text-[11px] font-bold text-amber-900">Différente de la réponse attendue</span> : answer.matchesExpected === true ? <span className="ml-2 rounded-full border border-emerald-300 bg-emerald-50 px-2 text-[11px] font-bold text-emerald-900">Conforme</span> : null}</dd>
        </div>
      ))}
    </dl>
  );
}
