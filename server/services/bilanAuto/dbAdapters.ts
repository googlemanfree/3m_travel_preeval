import { createHash } from "node:crypto";
import { and, desc, eq, ne, sql } from "drizzle-orm";
import { agencyDossierDocuments, agencyDossiers, candidateFiles, candidates, clientDocuments, evaluations } from "../../../drizzle/schema";
import { storageKeyFromStoredUrl } from "../../../shared/storedFileUrl";
import type { ClientReport } from "../../../shared/evaluationValidation";
import { getDb } from "../../db";
import { sendEmail } from "../../_core/email";
import { invokeLLM } from "../../_core/llm";
import { storageGetSignedUrl, storagePut } from "../../storage";
import { cvAnalysisConsented, loadCvExcerpt, loadStoredCvBuffer } from "../cvTextLoader";
import { getValidationStore } from "../evaluationValidationStore";
import { ensureCase, requestInformation, type ValidationDeps } from "../evaluationValidationCore";
import { clientReportToPlainText } from "../../../shared/evaluationValidation";
import { configFromEnv, type EvaluationInputs, type Mailer, type PipelineDeps, type Publisher } from "./pipeline";
import { DrizzleBilanAutoStore } from "./drizzleStore";
import { parseModelJson, type ExtractionRunner } from "./extraction";
import { renderPdf } from "./reportPdf";
import { tryIssueVerificationCode } from "../documentVerification";
import { checkRecordCoherence, projectKindOf } from "../../../shared/dataCoherence";
import { DrizzleSourcesStore, makeReferentialSearch } from "./sources";
import type { BilanReport, RunRecord } from "./types";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

const WORK_VISA = new Set(["schengen_travail", "canada_travail"]);
const DOC_KIND: Record<string, EvaluationInputs["documents"][number]["kind"]> = {
  diploma: "diplome", educational_transcript: "diplome", certificate: "autre", employment_letter: "attestation_travail", employment_contract: "attestation_travail",
  language_test: "test_langue", passport: "passeport", cv: "cv",
};
/** Nature d'une pièce déposée dans l'espace du candidat (candidate_files) pour l'analyse. */
const FILE_KIND: Record<string, EvaluationInputs["documents"][number]["kind"]> = {
  passeport: "passeport", diplome: "diplome", releve_notes: "diplome", attestation_travail: "attestation_travail", test_langue: "test_langue",
};

type ExtraSource = { id: string; kind: EvaluationInputs["documents"][number]["kind"]; url: string; name: string; isCv: boolean };

/**
 * Pièces envoyées par le candidat dans son espace ou remises en agence : elles servent à l'analyse AU MÊME TITRE que celles jointes à l'évaluation,
 * sans validation préalable (seule une pièce rejetée est écartée). Sans cela, un CV ou un diplôme déposé après l'inscription restait ignoré
 * (« CV manquant », pièces non lues). Ne lève jamais : en cas de problème, l'analyse continue avec les pièces de l'évaluation.
 */
export async function loadCandidateDeposits(db: Db, ev: { candidateId: number | null; email: string }): Promise<ExtraSource[]> {
  try {
    const email = String(ev.email ?? "").trim().toLowerCase();
    let candidateId = ev.candidateId ?? null;
    if (!candidateId && email) {
      const [account] = await db.select({ id: candidates.id }).from(candidates).where(sql`LOWER(${candidates.email}) = ${email}`).limit(1);
      candidateId = account?.id ?? null;
    }
    const sources: ExtraSource[] = [];
    if (candidateId) {
      const files = await db.select().from(candidateFiles).where(eq(candidateFiles.candidateId, candidateId)).orderBy(desc(candidateFiles.uploadedAt)).limit(100);
      for (const file of files) {
        if (!file.fileUrl || String(file.status ?? "").toLowerCase() === "rejected") continue;
        const type = String(file.fileType ?? "").toLowerCase();
        sources.push({ id: `file-${file.id}`, kind: FILE_KIND[type] ?? (type === "cv" ? "cv" : "autre"), url: file.fileUrl, name: file.fileName ?? "", isCv: type === "cv" });
      }
    }
    if (email) {
      const agencyDocs = await db.select({ id: agencyDossierDocuments.id, type: agencyDossierDocuments.documentType, name: agencyDossierDocuments.documentName, url: agencyDossierDocuments.documentUrl, status: agencyDossierDocuments.verificationStatus })
        .from(agencyDossierDocuments).innerJoin(agencyDossiers, eq(agencyDossierDocuments.dossierId, agencyDossiers.id))
        .where(sql`LOWER(${agencyDossiers.email}) = ${email}`).orderBy(desc(agencyDossierDocuments.id)).limit(100);
      for (const doc of agencyDocs) {
        if (!doc.url || String(doc.status ?? "").toLowerCase() === "rejected") continue;
        const type = String(doc.type ?? "").toLowerCase();
        sources.push({ id: `agency-${doc.id}`, kind: DOC_KIND[type] ?? FILE_KIND[type] ?? "autre", url: doc.url, name: doc.name ?? "", isCv: type === "cv" });
      }
    }
    return sources;
  } catch (error) {
    console.warn("[bilanAuto] pièces du candidat non lues", error instanceof Error ? error.message : error);
    return [];
  }
}

const mimeFromName = (name: string): "application/pdf" | "image/png" | "image/jpeg" | "image/webp" | null => {
  const lower = name.toLowerCase();
  if (lower.endsWith(".pdf")) return "application/pdf";
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".webp")) return "image/webp";
  return null;
};

/**
 * La lecture visuelle (CV scanné, pièces en image) envoie des images à un service de vision. Le site ne le faisait pas jusqu'ici
 * (« aucune donnée envoyée à un service de vision ») : elle reste donc DÉSACTIVÉE tant que le propriétaire ne l'a pas approuvée
 * (BILAN_AUTO_VISION_ENABLED=true). Désactivée, un scan est traité comme illisible : complément demandé, jamais un refus.
 */
const visionEnabled = () => process.env.BILAN_AUTO_VISION_ENABLED === "true";

async function pdfTextOf(buffer: Buffer, url: string): Promise<string | null> {
  const excerpt = await loadCvExcerpt(url, { fetchFile: async () => buffer });
  return excerpt?.text ?? null;
}

export function makeLoadInputs(db: Db, io: { fetchBuffer: (url: string) => Promise<Buffer | null> } = { fetchBuffer: (url) => loadStoredCvBuffer(url) }): PipelineDeps["loadInputs"] {
  return async (evaluationId, options = {}) => {
    const [ev] = await db.select().from(evaluations).where(eq(evaluations.id, evaluationId)).limit(1);
    if (!ev) return null;
    const [candidate] = ev.candidateId ? await db.select({ id: candidates.id }).from(candidates).where(eq(candidates.id, ev.candidateId)).limit(1) : [];
    const details = (() => { try { return JSON.parse(ev.projectDetailsJson ?? "{}") as Record<string, unknown>; } catch { return {}; } })();
    const form = {
      fullName: ev.fullName, email: ev.email, phone: ev.phone, dateOfBirth: ev.dateOfBirth, educationLevel: ev.educationLevel, diplomaTitle: ev.diplomaTitle,
      fieldOfStudy: ev.fieldOfStudy, currentJobTitle: ev.currentJobTitle, yearsOfExperience: ev.yearsOfExperience, mainTasks: ev.mainTasks, frenchLevel: ev.frenchLevel,
      englishLevel: ev.englishLevel, languageTestsTaken: ev.languageTestsTaken, destinationCountry: ev.destinationCountry, travelReason: ev.travelReason,
      passportDeclared: Boolean(details.passportNumber || details.passportAvailable === true),
      completenessFields: { fullName: ev.fullName, email: ev.email, phone: ev.phone, dateOfBirth: ev.dateOfBirth, nationality: ev.nationality, educationLevel: ev.educationLevel, diplomaTitle: ev.diplomaTitle, fieldOfStudy: ev.fieldOfStudy, currentJobTitle: ev.currentJobTitle, yearsOfExperience: ev.yearsOfExperience, mainTasks: ev.mainTasks, frenchLevel: ev.frenchLevel, englishLevel: ev.englishLevel, destinationCountry: ev.destinationCountry },
    };

    const deposits = await loadCandidateDeposits(db, { candidateId: ev.candidateId ?? null, email: ev.email });
    // Le CV de l'évaluation prime ; à défaut, le CV le plus récent déposé par le candidat ou remis en agence.
    const depositedCv = deposits.find((source) => source.isCv) ?? null;
    const cvUrl = ev.cvFileUrl ?? depositedCv?.url ?? null;
    const cvName = ev.cvFileName ?? (ev.cvFileUrl ? null : depositedCv?.name ?? null);
    const cv: EvaluationInputs["cv"] = { key: storageKeyFromStoredUrl(cvUrl) ?? cvUrl, fileName: cvName, sha256: null, stored: Boolean(cvUrl), attachedToAccount: Boolean(candidate), text: null, file: null };
    const attachedRows = await db.select().from(clientDocuments).where(and(eq(clientDocuments.evaluationId, evaluationId), ne(clientDocuments.documentType, "cv")));
    // Pièces déposées par le candidat / en agence, sans doublon avec celles déjà jointes à l'évaluation.
    const knownKeys = new Set(attachedRows.map((row) => storageKeyFromStoredUrl(row.documentUrl) ?? row.documentUrl ?? "").filter(Boolean));
    const docRows: Array<{ id: string; kind: EvaluationInputs["documents"][number]["kind"]; documentUrl: string | null; documentName: string }> = [
      ...attachedRows.map((row) => ({ id: String(row.id), kind: DOC_KIND[row.documentType] ?? ("autre" as const), documentUrl: row.documentUrl, documentName: row.documentName })),
      ...deposits
        .filter((source) => !source.isCv && !knownKeys.has(storageKeyFromStoredUrl(source.url) ?? source.url))
        .map((source) => ({ id: source.id, kind: source.kind, documentUrl: source.url, documentName: source.name })),
    ];
    const documents: EvaluationInputs["documents"] = docRows.map((row) => ({ id: row.id, kind: row.kind, key: storageKeyFromStoredUrl(row.documentUrl) ?? row.documentUrl ?? null, sha256: null, text: null, file: null }));

    // Sans l'accord du candidat à la lecture de son CV, aucun fichier n'est téléchargé ni lu.
    const consented = cvAnalysisConsented(ev);
    if (options.content && consented && cvUrl) {
      const buffer = await io.fetchBuffer(cvUrl);
      if (buffer) {
        cv.sha256 = createHash("sha256").update(buffer).digest("hex");
        cv.text = await pdfTextOf(buffer, cvUrl);
        const mime = mimeFromName(ev.cvFileName ?? cvUrl);
        if (!cv.text && mime && visionEnabled()) {
          const key = storageKeyFromStoredUrl(cvUrl);
          cv.file = { url: key ? await storageGetSignedUrl(key) : cvUrl, mimeType: mime };
        }
      }
    }
    if (options.content && consented) {
      for (let index = 0; index < docRows.length; index += 1) {
        const row = docRows[index];
        if (!row.documentUrl) continue;
        const buffer = await io.fetchBuffer(row.documentUrl);
        if (!buffer) continue;
        documents[index].sha256 = createHash("sha256").update(buffer).digest("hex");
        documents[index].text = await pdfTextOf(buffer, row.documentUrl);
        const mime = mimeFromName(row.documentName);
        if (!documents[index].text && mime && visionEnabled()) {
          const key = storageKeyFromStoredUrl(row.documentUrl);
          documents[index].file = { url: key ? await storageGetSignedUrl(key) : row.documentUrl, mimeType: mime };
        }
      }
    }

    return {
      evaluationId, candidateId: ev.candidateId ?? null, email: ev.email, fullName: ev.fullName, dossierRef: ev.referenceCode ?? null,
      priorityCountry: ev.destinationCountry ?? null, submitted: true,
      projectIsWork: projectKindOf(ev.projectType, ev.visaType) === "travail" || WORK_VISA.has(ev.visaType),
      projectConflict: checkRecordCoherence({ destinationCountry: ev.destinationCountry, visaType: ev.visaType, projectType: ev.projectType }).some((issue) => issue.code === "VISA_PROJET_INCOHERENT"),
      cvConsent: consented, form, cv, documents,
    };
  };
}

// ── Modèle d'IA (service déjà intégré : invokeLLM, passerelle Forge) ───────

export const runExtractionWithForge: ExtractionRunner = async ({ system, user, files }) => {
  const content: Array<Record<string, unknown>> = [{ type: "text", text: user }];
  for (const file of files) content.push(file.mimeType === "application/pdf" ? { type: "file_url", file_url: { url: file.url, mime_type: "application/pdf" } } : { type: "image_url", image_url: { url: file.url, detail: "high" } });
  const result = await invokeLLM({
    messages: [{ role: "system", content: system }, { role: "user", content: content as never }],
    responseFormat: { type: "json_object" } as never,
    maxTokens: 3000,
  });
  const message = result.choices[0]?.message?.content;
  const text = typeof message === "string" ? message : (message ?? []).map((part) => (part.type === "text" ? part.text : "")).join("");
  parseModelJson(text); // lève si la réponse ne contient pas d'objet JSON : l'appelant retentera
  return text;
};

// ── Publication dans le parcours existant (évaluation validée) ────────────

const ROLE_TO_KEY = { formation: "qualification", experience: "experience", competences: "employability", langues: "languages", projet: "coherence", administratif: "identity", justificatifs: "documents" } as const;

export function toClientReport(report: BilanReport, run: Pick<RunRecord, "id" | "scoreResult" | "orientations" | "validatedBy">, pdfAvailable: boolean, validatedAt: string): ClientReport {
  const rubrics = run.scoreResult?.rubrics ?? [];
  const score = report.score ?? 0;
  const status = report.thresholdReached ? (score >= 85 ? "tres_favorable" : "favorable") : score >= 50 ? "a_renforcer" : "preparation_recommandee";
  const find = (id: string) => report.sections.find((entry) => entry.id === id);
  return {
    profile: "travail",
    profileLabel: "Travail",
    reportTitle: "Bilan d'évaluation préliminaire — projet de travail",
    candidateName: report.candidateName,
    validatedAt,
    priorityCountry: run.orientations?.proposals.find((proposal) => proposal.role === "prioritaire")?.country ?? "Luxembourg",
    score,
    scoreMax: report.scoreMax,
    status,
    statusLabel: report.verdictLabel,
    route: null,
    profileSummary: (find("profil")?.paragraphs ?? []).join(" "),
    scoreBreakdown: rubrics.map((rubric) => ({ key: ROLE_TO_KEY[rubric.key as keyof typeof ROLE_TO_KEY], label: rubric.label, score: rubric.points ?? 0, max: rubric.max })),
    strengths: find("profil")?.bullets ?? [],
    improvements: find("reserves")?.bullets ?? [],
    riskLevel: null,
    actionPlan: (find("actions")?.bullets ?? []).map((title) => ({ title })),
    documents: [],
    alternatives: (run.orientations?.proposals ?? []).filter((proposal) => proposal.role !== "prioritaire").map((proposal) => ({ country: proposal.country, rationale: proposal.rationale })),
    remarks: "",
    validUntil: null,
    legalDisclaimer: report.disclaimer,
    automated: { runId: run.id, gridVersion: report.gridVersion, verdictLabel: report.verdictLabel, sections: report.sections, pdfAvailable, reviewedByAgency: Boolean(run.validatedBy) },
  };
}

export function makePublisher(validation: ValidationDeps, now: () => Date): Publisher & { markNotified: (run: RunRecord) => Promise<void> } {
  const ACTOR = { email: "bilan-auto@3mtravelagency.com" };
  return {
    async publish(run, report, pdf) {
      let current = await ensureCase(validation, run.evaluationId);
      if (current.workflowStatus === "validee_publiee" || current.workflowStatus === "validee_publiee_notifiee") {
        // Nouvelle version du parcours. `startReevaluation` exige une version rédigée dans l'éditeur classique, absente d'une publication
        // automatisée : on ouvre directement une nouvelle ligne, le bilan déjà publié restant visible du candidat jusqu'à la publication suivante.
        const created = await validation.store.insertCase(
          { evaluationId: run.evaluationId, versionNumber: current.versionNumber + 1, workflowStatus: "en_revue_admin", aiDraft: current.aiDraft, aiDraftGeneratedAt: current.aiDraftGeneratedAt, aiDraftModel: current.aiDraftModel, aiDraftWarnings: current.aiDraftWarnings },
          { audit: { adminEmail: ACTOR.email, action: "bilan_auto_new_version", note: "Nouvelle version du bilan automatisé" } },
        );
        if (!created) throw new Error("Le parcours d'évaluation a changé : réessayez.");
        current = created;
      }
      const publishedAt = now();
      const clientReport = toClientReport(report, run, Boolean(pdf), publishedAt.toISOString().slice(0, 10));
      const updated = await validation.store.updateCaseIf(
        current.id, current.workflowStatus,
        { workflowStatus: "validee_publiee", publishedReport: clientReport, publishedAt, publishedBy: run.validatedBy ?? ACTOR.email, emailSentAt: null, emailError: null },
        {
          audit: { adminEmail: run.validatedBy ?? ACTOR.email, action: "bilan_auto_publish", note: `run ${run.id} · ${report.verdictLabel} · empreinte ${run.reportHash?.slice(0, 12)}` },
          legacyPublication: { publishedBy: run.validatedBy ?? ACTOR.email, publishedAt, reportText: clientReportToPlainText(clientReport), secondValidatedBy: null, firstValidatedBy: run.validatedBy ?? ACTOR.email, firstValidatedAt: publishedAt },
        },
      );
      if (!updated) throw new Error("Le parcours d'évaluation a changé : réessayez.");
      return { reference: String(updated.id) };
    },
    async requestComplement(run, items) {
      try {
        await requestInformation(validation, ACTOR, run.evaluationId, { message: "Pour poursuivre votre évaluation, merci de compléter les éléments suivants.", items: items.map((item) => item.label).slice(0, 12) });
      } catch (error) {
        console.warn("[bilanAuto] demande de complément non enregistrée dans le parcours :", error instanceof Error ? error.message : error);
      }
    },
    async markNotified(run) {
      const latest = await validation.store.getLatestCase(run.evaluationId);
      if (latest?.workflowStatus === "validee_publiee") {
        await validation.store.updateCaseIf(latest.id, "validee_publiee", { workflowStatus: "validee_publiee_notifiee", emailSentAt: now(), emailError: null });
      }
    },
  };
}

export const smtpMailer: Mailer = {
  async send(message) {
    await sendEmail({ to: message.to, subject: message.subject, html: message.html });
    return { messageId: null }; // le serveur d'envoi ne renvoie pas d'identifiant exploitable : l'état « délivré » n'est jamais déduit
  },
};

/** Assemble les dépendances de production. Renvoie null si la base de données ou le parcours d'évaluation sont indisponibles. */
export async function createProductionDeps(workerId = `worker-${process.pid}`): Promise<PipelineDeps | null> {
  const db = await getDb();
  const store = await DrizzleBilanAutoStore.create();
  const validationStore = await getValidationStore();
  if (!db || !store || !validationStore) return null;
  const portalUrl = `${(process.env.PUBLIC_SITE_URL ?? "https://www.3mtravelagency.com").replace(/\/$/, "")}/mon-espace`;
  const validation: ValidationDeps = { store: validationStore, mailer: { send: async () => undefined }, now: () => new Date(), portalUrl };
  const publisher = makePublisher(validation, () => new Date());
  return {
    store, config: configFromEnv(), workerId, now: () => new Date(),
    loadInputs: makeLoadInputs(db), runExtraction: runExtractionWithForge, search: makeReferentialSearch(new DrizzleSourcesStore(db)),
    // Chaque PDF publié porte son code et son QR code de vérification (un code par version : la date de référence change avec elle).
    renderPdf: async (report) => renderPdf(report, { verification: await tryIssueVerificationCode(db, { kind: "bilan", dossierNumber: report.dossierRef ?? "—", holderName: report.candidateName, fingerprint: `auto:${report.referenceDate}` }) }),
    storePdf: async (key, bytes) => storagePut(key, bytes, "application/pdf"),
    publisher, mailer: smtpMailer, portalUrl,
    onPublicationEmailAccepted: publisher.markNotified,
  };
}
