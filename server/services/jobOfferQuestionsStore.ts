import { sql } from "drizzle-orm";
import { normalizeJobOfferAnswers, normalizeJobOfferQuestions, type JobOfferAnswer, type JobOfferQuestion } from "../../shared/jobOfferQuestions";
import { logger } from "../_core/logger";
import type { getDb } from "../db";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

/**
 * Questions propres à une offre et réponses des candidats. Tables additives créées au premier usage : la publication
 * ne demande aucune migration manuelle et `job_offers` / `job_applications` ne sont pas modifiées.
 * Une réponse est rattachée soit à une candidature directe (fiche candidat = évaluation), soit à une candidature de l'espace candidat.
 */
export const JOB_OFFER_QUESTIONS_DDL = `CREATE TABLE IF NOT EXISTS job_offer_questions (
  offer_id INT NOT NULL PRIMARY KEY, questions TEXT NOT NULL, updated_by VARCHAR(320) NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
)`;
export const JOB_OFFER_ANSWERS_DDL = `CREATE TABLE IF NOT EXISTS job_offer_answers (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY, offer_id INT NOT NULL, evaluation_id INT NULL, application_id INT NULL,
  answers TEXT NOT NULL, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_joa_evaluation (evaluation_id), UNIQUE KEY uq_joa_application (application_id), KEY idx_joa_offer (offer_id)
)`;

let ensured = false;
export async function ensureJobOfferQuestionTables(db: Db): Promise<void> {
  if (ensured) return;
  await db.execute(sql.raw(JOB_OFFER_QUESTIONS_DDL));
  await db.execute(sql.raw(JOB_OFFER_ANSWERS_DDL));
  ensured = true;
}
export const resetJobOfferQuestionGuardForTests = () => { ensured = false; };

const rowsOf = (result: unknown): Array<Record<string, unknown>> => {
  const first = Array.isArray(result) ? result[0] : result;
  return Array.isArray(first) ? (first as Array<Record<string, unknown>>) : [];
};
const ids = (values: number[]) => Array.from(new Set(values.filter((id) => Number.isSafeInteger(id) && id > 0)));

/** Questions par offre. Lecture tolérante : sans table lisible, les offres s'affichent sans questions (comme avant). */
export async function loadOfferQuestions(db: Db, offerIds: number[]): Promise<Map<number, JobOfferQuestion[]>> {
  const result = new Map<number, JobOfferQuestion[]>();
  const wanted = ids(offerIds);
  if (wanted.length === 0) return result;
  try {
    await ensureJobOfferQuestionTables(db);
    const rows = rowsOf(await db.execute(sql`SELECT offer_id, questions FROM job_offer_questions WHERE offer_id IN (${sql.join(wanted.map((id) => sql`${id}`), sql`, `)})`));
    for (const row of rows) {
      const questions = normalizeJobOfferQuestions(row.questions);
      if (questions.length) result.set(Number(row.offer_id), questions);
    }
  } catch (error) {
    logger.warn("[jobOfferQuestions] lecture impossible", { error: error instanceof Error ? error.message : String(error) });
  }
  return result;
}

/** Questions d'une offre, pour valider une candidature. Une lecture impossible lève une erreur : l'appelant décide de la suite. */
export async function loadOfferQuestionsStrict(db: Db, offerId: number): Promise<JobOfferQuestion[]> {
  await ensureJobOfferQuestionTables(db);
  const rows = rowsOf(await db.execute(sql`SELECT questions FROM job_offer_questions WHERE offer_id = ${offerId} LIMIT 1`));
  return rows[0] ? normalizeJobOfferQuestions(rows[0].questions) : [];
}

export async function saveOfferQuestions(db: Db, offerId: number, questions: JobOfferQuestion[], updatedBy: string | null): Promise<JobOfferQuestion[]> {
  await ensureJobOfferQuestionTables(db);
  const normalized = normalizeJobOfferQuestions(questions);
  if (normalized.length === 0) {
    await db.execute(sql`DELETE FROM job_offer_questions WHERE offer_id = ${offerId}`);
    return [];
  }
  const payload = JSON.stringify(normalized);
  await db.execute(sql`INSERT INTO job_offer_questions (offer_id, questions, updated_by) VALUES (${offerId}, ${payload}, ${updatedBy}) ON DUPLICATE KEY UPDATE questions = VALUES(questions), updated_by = VALUES(updated_by)`);
  return normalized;
}

/** Enregistre les réponses d'une candidature. Une liste vide n'écrit rien. */
export async function saveOfferAnswers(db: Db, input: { offerId: number; evaluationId?: number | null; applicationId?: number | null; answers: JobOfferAnswer[] }): Promise<void> {
  if (input.answers.length === 0) return;
  const evaluationId = input.evaluationId && input.evaluationId > 0 ? input.evaluationId : null;
  const applicationId = input.applicationId && input.applicationId > 0 ? input.applicationId : null;
  if (!evaluationId && !applicationId) return;
  await ensureJobOfferQuestionTables(db);
  await db.execute(sql`INSERT INTO job_offer_answers (offer_id, evaluation_id, application_id, answers) VALUES (${input.offerId}, ${evaluationId}, ${applicationId}, ${JSON.stringify(input.answers)}) ON DUPLICATE KEY UPDATE answers = VALUES(answers)`);
}

async function loadAnswersBy(db: Db, column: "evaluation_id" | "application_id", values: number[]): Promise<Map<number, JobOfferAnswer[]>> {
  const result = new Map<number, JobOfferAnswer[]>();
  const wanted = ids(values);
  if (wanted.length === 0) return result;
  try {
    await ensureJobOfferQuestionTables(db);
    const rows = rowsOf(await db.execute(sql`SELECT ${sql.raw(column)} AS ref, answers FROM job_offer_answers WHERE ${sql.raw(column)} IN (${sql.join(wanted.map((id) => sql`${id}`), sql`, `)})`));
    for (const row of rows) result.set(Number(row.ref), normalizeJobOfferAnswers(row.answers));
  } catch (error) {
    logger.warn("[jobOfferQuestions] réponses illisibles", { error: error instanceof Error ? error.message : String(error) });
  }
  return result;
}

export const loadAnswersByEvaluation = (db: Db, evaluationIds: number[]) => loadAnswersBy(db, "evaluation_id", evaluationIds);
export const loadAnswersByApplication = (db: Db, applicationIds: number[]) => loadAnswersBy(db, "application_id", applicationIds);
