/**
 * Contrôle « le CV déposé est celui du candidat » : lit le NOM en tête du CV (PDF avec texte) et le compare à celui du dossier.
 * - Ne lit le CV que pour un candidat qui a donné son consentement distinct à la lecture de son CV (voir cvAnalysisConsented) ;
 * - ne conserve que le verdict (jamais le texte), mis en mémoire 30 jours par fichier ;
 * - ne lève jamais : sans CV, sans consentement ou sans texte lisible, le verdict le dit et la vérification reste humaine.
 */
import crypto from "node:crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import { applications, candidateFiles, candidates, clientDocuments, evaluations } from "../../drizzle/schema";
import { cvOwnerVerdict, type CvOwnerStatus } from "../../shared/cvOwner";
import type { getDb } from "../db";
import { cvAnalysisConsented, loadStoredCvBuffer } from "./cvTextLoader";
import { readDraftSetting, writeDraftSetting } from "./documentDrafts";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

export type CvOwnerCheckStatus = CvOwnerStatus | "no_cv" | "no_consent" | "not_pdf";
export type CvOwnerCheckResult = { status: CvOwnerCheckStatus; headerName: string | null; checkedAt: string | null; fileCount: number };

const CACHE_DAYS = 30;
const MAX_FILES = 3;
const rank: Record<CvOwnerCheckStatus, number> = { mismatch: 5, match: 4, unknown: 3, unreadable: 2, not_pdf: 1, no_consent: 0, no_cv: 0 };

export type CvOwnerDeps = {
  loadBuffer?: (url: string) => Promise<Buffer | null>;
  pdfFirstPageText?: (buffer: Buffer) => Promise<string>;
  now?: () => Date;
};

const isPdf = (buffer: Buffer) => buffer.length > 5 && buffer.subarray(0, 5).toString("latin1") === "%PDF-";

async function defaultFirstPageText(buffer: Buffer): Promise<string> {
  const service = await import("../aiEvaluationService");
  return service.extractTextFromPDF(buffer, [1]);
}

/** Adresses des CV connus pour cette adresse e-mail (les plus récentes d'abord, sans doublon). */
export async function findCvUrls(db: Db, email: string): Promise<string[]> {
  const lower = email.trim().toLowerCase();
  const [files, docs, apps, evals] = await Promise.all([
    db.select({ url: candidateFiles.fileUrl, at: candidateFiles.uploadedAt }).from(candidateFiles).innerJoin(candidates, eq(candidates.id, candidateFiles.candidateId)).where(and(sql`LOWER(${candidates.email}) = ${lower}`, eq(candidateFiles.fileType, "cv"))).orderBy(desc(candidateFiles.uploadedAt)).limit(2),
    db.select({ url: clientDocuments.documentUrl, at: clientDocuments.uploadedAt }).from(clientDocuments).where(and(sql`LOWER(${clientDocuments.candidateEmail}) = ${lower}`, eq(clientDocuments.documentType, "cv"))).orderBy(desc(clientDocuments.uploadedAt)).limit(2),
    db.select({ url: applications.cvUrl, at: applications.createdAt }).from(applications).where(sql`LOWER(${applications.email}) = ${lower}`).orderBy(desc(applications.createdAt)).limit(2),
    db.select({ url: evaluations.cvFileUrl, at: evaluations.createdAt }).from(evaluations).where(sql`LOWER(${evaluations.email}) = ${lower}`).orderBy(desc(evaluations.createdAt)).limit(2),
  ]);
  const all = [...files, ...docs, ...apps, ...evals].filter((row) => row.url && String(row.url).trim()).sort((a, b) => new Date(b.at as Date).getTime() - new Date(a.at as Date).getTime());
  return Array.from(new Set(all.map((row) => String(row.url).trim()))).slice(0, MAX_FILES);
}

export async function checkCvOwner(db: Db, input: { email: string; fullName: string }, deps: CvOwnerDeps = {}): Promise<CvOwnerCheckResult> {
  const now = (deps.now ?? (() => new Date()))();
  const urls = await findCvUrls(db, input.email);
  if (urls.length === 0) return { status: "no_cv", headerName: null, checkedAt: null, fileCount: 0 };
  const [latestEvaluation] = await db.select({ projectDetailsJson: evaluations.projectDetailsJson }).from(evaluations).where(sql`LOWER(${evaluations.email}) = ${input.email.trim().toLowerCase()}`).orderBy(desc(evaluations.createdAt)).limit(1);
  if (!latestEvaluation || !cvAnalysisConsented(latestEvaluation)) return { status: "no_consent", headerName: null, checkedAt: null, fileCount: urls.length };

  let best: CvOwnerCheckResult = { status: "no_cv", headerName: null, checkedAt: null, fileCount: urls.length };
  for (const url of urls) {
    const key = `cv_owner:${crypto.createHash("sha1").update(`${input.email.trim().toLowerCase()}|${input.fullName.trim().toLowerCase()}|${url}`).digest("hex").slice(0, 32)}`;
    let verdict: { status: CvOwnerCheckStatus; headerName: string | null; checkedAt: string } | null = null;
    try {
      const cached = JSON.parse((await readDraftSetting(db, key)) ?? "null") as typeof verdict;
      if (cached?.checkedAt && now.getTime() - new Date(cached.checkedAt).getTime() < CACHE_DAYS * 86_400_000) verdict = cached;
    } catch { /* cache illisible : on relit */ }
    if (!verdict) {
      const buffer = await (deps.loadBuffer ?? ((target: string) => loadStoredCvBuffer(target)))(url);
      let status: CvOwnerCheckStatus = "unreadable", headerName: string | null = null;
      if (buffer && !isPdf(buffer)) status = "not_pdf";
      else if (buffer) {
        try {
          const result = cvOwnerVerdict(await (deps.pdfFirstPageText ?? defaultFirstPageText)(buffer), input.fullName);
          status = result.status; headerName = result.headerName;
        } catch { status = "unreadable"; }
      }
      verdict = { status, headerName, checkedAt: now.toISOString() };
      await writeDraftSetting(db, key, JSON.stringify(verdict)).catch(() => undefined);
    }
    if (rank[verdict.status] > rank[best.status] || best.status === "no_cv") best = { status: verdict.status, headerName: verdict.headerName, checkedAt: verdict.checkedAt, fileCount: urls.length };
  }
  return best;
}
