/**
 * Contrôle de complétude avant la transmission d'un dossier (« soumis ») : les pièces exigées pour SA procédure (pays + type de visa)
 * doivent être reçues. Sinon la transmission est refusée avec la liste de ce qui manque, sauf dérogation motivée d'un administrateur
 * (inscrite au journal d'audit). Les pièces attendues viennent de la liste dynamique du pays et de la procédure.
 */

import { TRPCError } from "@trpc/server";
import { and, eq, sql } from "drizzle-orm";
import { adminAuditLogs, candidateFiles, candidates } from "../../drizzle/schema";
import { summarizeCountryProcedureChecklist } from "../../shared/countryProcedureChecklist";
import { OVERRIDE_REASON_MIN_LENGTH, completenessFromChecklist, incompleteMessage, type Completeness } from "../../shared/procedureWorkflow";
import type { getDb } from "../db";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

export async function checkSubmissionCompleteness(db: Db, input: { candidateId?: number | null; email?: string | null; destination?: string | null; visaType?: string | null }): Promise<Completeness | null> {
  let candidateId = input.candidateId ?? null;
  if (!candidateId && input.email) {
    const [account] = await db.select({ id: candidates.id }).from(candidates).where(sql`LOWER(${candidates.email}) = LOWER(${input.email})`).limit(1);
    candidateId = account?.id ?? null;
  }
  // Sans compte, aucune pièce ne peut être vérifiée : pas de blocage inventé.
  if (!candidateId) return null;
  const files = await db.select({ fileType: candidateFiles.fileType, fileName: candidateFiles.fileName, status: candidateFiles.status }).from(candidateFiles).where(eq(candidateFiles.candidateId, candidateId)).limit(2000);
  const snapshot = summarizeCountryProcedureChecklist({
    destination: input.destination,
    procedureType: input.visaType,
    documents: files.map((file) => ({ documentType: file.fileType, documentName: file.fileName, status: file.status })),
  });
  return completenessFromChecklist(snapshot);
}

/** Refuse la transmission si des pièces manquent, sauf dérogation motivée (journalisée). */
export async function assertCompleteForSubmission(db: Db, input: { candidateId?: number | null; email?: string | null; destination?: string | null; visaType?: string | null; resourceId: string; admin: { id: number; email: string }; overrideReason?: string | null }): Promise<void> {
  const completeness = await checkSubmissionCompleteness(db, input);
  if (!completeness || completeness.complete) return;
  const reason = (input.overrideReason ?? "").trim();
  if (reason.length < OVERRIDE_REASON_MIN_LENGTH) throw new TRPCError({ code: "PRECONDITION_FAILED", message: incompleteMessage(completeness) });
  await db.insert(adminAuditLogs).values({
    adminAccountId: input.admin.id, adminEmail: input.admin.email, action: "submission_incomplete_override", category: "case_management",
    resourceType: "online_dossier", resourceId: input.resourceId, outcome: "success",
    details: `Transmission avec pièces incomplètes. Manquantes : ${completeness.missing.join(", ") || "aucune"} ; à remplacer : ${completeness.toReplace.join(", ") || "aucune"}. Motif : ${reason.slice(0, 300)}`,
  }).catch(() => undefined);
}
