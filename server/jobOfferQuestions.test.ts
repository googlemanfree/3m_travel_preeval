import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  MAX_JOB_OFFER_QUESTIONS,
  jobOfferAnswersSummary,
  jobOfferQuestionIssues,
  normalizeJobOfferAnswers,
  normalizeJobOfferQuestions,
  publicJobOfferQuestions,
  validateJobOfferAnswers,
} from "../shared/jobOfferQuestions";
import { toPublicJobOffer } from "../shared/publicJobOffers";

const read = (file: string) => readFileSync(resolve(process.cwd(), file), "utf8");
const questions = normalizeJobOfferQuestions([
  { label: "Avez-vous un permis de conduire B valide ?", type: "yes_no", required: true, expected: "Oui" },
  { label: "Quel est votre niveau de soudure ?", type: "single_choice", options: ["Débutant", "Confirmé", "Expert", "Expert"], expected: "Confirmé" },
  { label: "Années d'expérience en Ehpad", type: "number" },
  { label: "Décrivez votre dernier poste", type: "long_text", required: true },
]);

describe("questions propres à une offre", () => {
  it("normalise : identifiants stables, choix dédoublonnés, réponse attendue cohérente, limite de questions", () => {
    expect(questions.map((question) => question.id)).toEqual(["q1", "q2", "q3", "q4"]);
    expect(questions[1].options).toEqual(["Débutant", "Confirmé", "Expert"]);
    expect(questions[0].expected).toBe("Oui");
    expect(normalizeJobOfferQuestions([{ label: "Choix ?", type: "single_choice", options: ["A", "B"], expected: "C" }])[0].expected).toBeNull();
    expect(normalizeJobOfferQuestions([{ label: "x" }, null, "texte"])).toEqual([]);
    expect(normalizeJobOfferQuestions(Array.from({ length: 12 }, (_, index) => ({ label: `Question numéro ${index}`, type: "short_text" })))).toHaveLength(MAX_JOB_OFFER_QUESTIONS);
    expect(normalizeJobOfferQuestions(JSON.stringify(questions))).toEqual(questions);
    // Un identifiant déjà pris reçoit un nouvel identifiant.
    expect(normalizeJobOfferQuestions([{ id: "q1", label: "Première ?" }, { id: "q1", label: "Seconde ?" }]).map((item) => item.id)).toEqual(["q1", "q2"]);
  });

  it("le candidat ne voit jamais la réponse attendue (vue publique et offre publique)", () => {
    expect(publicJobOfferQuestions(questions).some((question) => "expected" in question)).toBe(false);
    const offer = toPublicJobOffer({
      reference: "OFF-2026-0007", title: "Soudeur", employerName: "Acme", hideEmployerName: false, countryCode: "LU", city: null, contractType: "cdi", contractMonths: null,
      visaSponsorship: "employer_assists", salaryMin: null, salaryMax: null, salaryCurrency: null, salaryPeriod: null, salaryVisible: false, benefits: null, languagesJson: [], diplomasJson: [],
      experienceMinYears: null, startDate: null, startFlexible: true, positionsCount: 1, applicationDeadline: null, description: "x".repeat(90), requirements: null, publishedAt: null,
    }, questions);
    expect(offer.questions).toHaveLength(4);
    expect(JSON.stringify(offer.questions)).not.toContain("expected");
    expect(JSON.stringify(offer.questions)).not.toContain("Confirmé\",\"expected");
  });

  it("bloque coordonnées, demande d'argent et sujets discriminatoires ; exige deux choix", () => {
    const issues = jobOfferQuestionIssues(normalizeJobOfferQuestions([
      { label: "Écrivez-nous sur WhatsApp au +352 621 123 456", type: "short_text" },
      { label: "Pouvez-vous payer les frais de dossier visa ?", type: "yes_no" },
      { label: "Quel âge avez-vous ?", type: "number" },
      { label: "Êtes-vous mariée ?", type: "yes_no" },
      { label: "Quelle est votre religion ?", type: "short_text" },
      { label: "Êtes-vous enceinte ?", type: "yes_no" },
      { label: "Choisissez votre équipe", type: "single_choice", options: ["Nuit"] },
    ]));
    expect(issues.join(" ")).toMatch(/Question 1 : retirez les coordonnées/);
    expect(issues.join(" ")).toMatch(/Question 2 : aucune demande d'argent/);
    expect(issues.join(" ")).toMatch(/Question 3 : .*l'âge/);
    expect(issues.join(" ")).toMatch(/Question 4 : .*situation familiale/);
    expect(issues.join(" ")).toMatch(/Question 5 : .*religion/);
    expect(issues.join(" ")).toMatch(/Question 6 : .*grossesse/);
    expect(issues.join(" ")).toMatch(/Question 7 : indiquez au moins deux choix/);
    // Questions métier ordinaires : aucun blocage.
    expect(jobOfferQuestionIssues(questions)).toEqual([]);
    expect(jobOfferQuestionIssues(normalizeJobOfferQuestions([{ label: "Êtes-vous disponible pour travailler de nuit ?", type: "yes_no" }, { label: "Avez-vous une certification CACES ?", type: "yes_no" }]))).toEqual([]);
  });

  it("valide les réponses : obligatoires, oui/non, choix proposés, nombres ; la réponse attendue informe sans écarter", () => {
    expect(validateJobOfferAnswers(questions, {}).errors).toEqual(["Répondez à la question « Avez-vous un permis de conduire B valide ? ».", "Répondez à la question « Décrivez votre dernier poste »."]);
    expect(validateJobOfferAnswers(questions, { q1: "Peut-être", q2: "Autre", q3: "trois", q4: "Aide-soignant" }).errors).toHaveLength(3);
    const ok = validateJobOfferAnswers(questions, { q1: "Non", q2: "Confirmé", q3: "4", q4: "Aide-soignant à Douala", inconnue: "ignorée" });
    expect(ok.errors).toEqual([]);
    expect(ok.answers.map((answer) => [answer.questionId, answer.matchesExpected])).toEqual([["q1", false], ["q2", true], ["q3", null], ["q4", null]]);
    expect(jobOfferAnswersSummary(ok.answers)).toBe("4 réponse(s) aux questions de l'offre, 1 différente(s) de la réponse attendue");
    expect(normalizeJobOfferAnswers(JSON.stringify(ok.answers))).toEqual(ok.answers);
    // Sans question, rien n'est exigé.
    expect(validateJobOfferAnswers([], { q1: "Oui" })).toEqual({ answers: [], errors: [] });
  });

  it("serveur : questions et réponses en tables additives, réponses jamais renvoyées à l'employeur", () => {
    const store = read("server/services/jobOfferQuestionsStore.ts");
    expect(store).toContain("CREATE TABLE IF NOT EXISTS job_offer_questions");
    expect(store).toContain("CREATE TABLE IF NOT EXISTS job_offer_answers");
    const router = read("server/routers/jobOffers.ts");
    expect(router).toMatch(/applyDirect[\s\S]*checkedAnswers\(db, offer\.id, input\.answers\)/);
    expect(router).toMatch(/applyToOffer[\s\S]*checkedAnswers\(db, offer\.id, input\.answers\)/);
    expect(router).toContain("jobOfferQuestionIssues(questions)");
    expect(router).toContain("questions: publicJobOfferQuestions(");
    const employer = read("server/routers/employerOffers.ts");
    expect(employer).toContain("saveOfferQuestions");
    expect(employer).not.toContain("loadAnswersBy");
  });
});
