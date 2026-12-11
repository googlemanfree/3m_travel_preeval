import { z } from "zod";
import { JOB_QUESTION_TYPES, MAX_CHOICE_OPTION, MAX_CHOICE_OPTIONS, MAX_JOB_OFFER_QUESTIONS, MAX_QUESTION_HELP, MAX_QUESTION_LABEL } from "../../shared/jobOfferQuestions";

/** Questions propres à l'offre (saisie admin ou employeur) : la normalisation finale est faite par shared/jobOfferQuestions. */
export const offerQuestionsInput = z.array(z.object({
  id: z.string().trim().max(24).optional(),
  label: z.string().trim().min(3, "Chaque question doit compter 3 caractères au moins.").max(MAX_QUESTION_LABEL),
  type: z.enum(JOB_QUESTION_TYPES),
  required: z.boolean().default(false),
  help: z.string().trim().max(MAX_QUESTION_HELP).nullish(),
  options: z.array(z.string().trim().max(MAX_CHOICE_OPTION)).max(MAX_CHOICE_OPTIONS).default([]),
  expected: z.string().trim().max(MAX_CHOICE_OPTION).nullish(),
})).max(MAX_JOB_OFFER_QUESTIONS, `${MAX_JOB_OFFER_QUESTIONS} questions au plus par offre.`);
