/**
 * Documents « traités » et « envoyés au candidat » : table additive document_marks (créée au premier usage, aucune migration).
 * Le fichier et son propriétaire sont toujours relus en base à partir de la clé : rien n'est cru sur parole venant du navigateur.
 */
import { eq, sql } from "drizzle-orm";
import { agencyDossierDocuments, agencyDossiers, candidateFiles, candidates, caseDocuments, clientDocuments, clientNotifications } from "../../drizzle/schema";
import { escapeBrandHtml, renderBrandedEmailHtml } from "../../shared/brandHtml";
import { DOCUMENT_MARK_KEY, type DocumentMarkStatus, type DocumentMarks } from "../../shared/documentMarks";
import { sendEmail } from "../_core/email";
import { logger } from "../_core/logger";
import type { getDb } from "../db";
import { candidateEmailMatches } from "./agencyDossierEmail";
import { loadAttachmentForEmail, siteBaseUrl } from "./candidateMessageAttachment";
import { rowsOf } from "./partnerConventionStore";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

export const DOCUMENT_MARKS_DDL = `CREATE TABLE IF NOT EXISTS document_marks (
  fileKey VARCHAR(20) NOT NULL PRIMARY KEY,
  candidateId INT NULL,
  status VARCHAR(16) NOT NULL,
  actor VARCHAR(320) NULL,
  markedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_document_marks_candidate (candidateId)
)`;
let ensured = false;
async function ensureTable(db: Db): Promise<void> {
  if (ensured) return;
  await db.execute(sql.raw(DOCUMENT_MARKS_DDL));
  ensured = true;
}

const toMarks = (rows: Array<Record<string, unknown>>): DocumentMarks =>
  Object.fromEntries(rows.map((row) => [String(row.fileKey), { status: row.status === "sent" ? "sent" as const : "treated" as const, at: new Date(row.markedAt as string).toISOString() }]));

export async function readMarksByKeys(db: Db, keys: string[]): Promise<DocumentMarks> {
  const valid = Array.from(new Set(keys)).filter((key) => DOCUMENT_MARK_KEY.test(key));
  if (!valid.length) return {};
  await ensureTable(db);
  return toMarks(rowsOf(await db.execute(sql`SELECT fileKey, status, markedAt FROM document_marks WHERE fileKey IN (${sql.join(valid.map((key) => sql`${key}`), sql`, `)})`)));
}

/** Espace client : uniquement les marques des fichiers de ce compte. */
export async function readMarksOfCandidate(db: Db, candidateId: number): Promise<DocumentMarks> {
  await ensureTable(db);
  return toMarks(rowsOf(await db.execute(sql`SELECT fileKey, status, markedAt FROM document_marks WHERE candidateId = ${candidateId}`)));
}

export type MarkedFile = { key: string; name: string; url: string | null; candidateId: number | null; email: string; fullName: string };

export async function resolveMarkedFile(db: Db, key: string): Promise<MarkedFile | null> {
  const match = DOCUMENT_MARK_KEY.exec(key);
  if (!match) return null;
  const id = Number(match[2]);
  let file: { name: string; url: string | null; candidateId: number | null; email: string; fullName: string } | null = null;
  if (match[1] === "cf") {
    const [row] = await db.select({ name: candidateFiles.fileName, url: candidateFiles.fileUrl, candidateId: candidateFiles.candidateId }).from(candidateFiles).where(eq(candidateFiles.id, id)).limit(1);
    if (row) file = { ...row, email: "", fullName: "" };
  } else if (match[1] === "cv") {
    const [row] = await db.select({ name: caseDocuments.fileName, fileKey: caseDocuments.fileKey, candidateId: caseDocuments.candidateId }).from(caseDocuments).where(eq(caseDocuments.id, id)).limit(1);
    if (row) file = { name: row.name, url: row.fileKey ? `/manus-storage/${row.fileKey}` : null, candidateId: row.candidateId, email: "", fullName: "" };
  } else if (match[1] === "ad") {
    const [row] = await db.select({ name: agencyDossierDocuments.documentName, url: agencyDossierDocuments.documentUrl, email: agencyDossiers.email, fullName: agencyDossiers.fullName }).from(agencyDossierDocuments).innerJoin(agencyDossiers, eq(agencyDossierDocuments.dossierId, agencyDossiers.id)).where(eq(agencyDossierDocuments.id, id)).limit(1);
    if (row) file = { ...row, email: row.email ?? "", candidateId: null };
  } else {
    const [row] = await db.select({ name: clientDocuments.documentName, url: clientDocuments.documentUrl, email: clientDocuments.candidateEmail }).from(clientDocuments).where(eq(clientDocuments.id, id)).limit(1);
    if (row) file = { ...row, candidateId: null, fullName: "" };
  }
  if (!file) return null;
  const [account] = file.candidateId || file.email.trim()
    ? await db.select({ id: candidates.id, email: candidates.email, fullName: candidates.fullName, deletedAt: candidates.deletedAt }).from(candidates).where(file.candidateId ? eq(candidates.id, file.candidateId) : candidateEmailMatches(file.email)).limit(1)
    : [];
  if (account?.deletedAt) return { key, ...file, candidateId: null, email: "" };
  return { key, name: file.name, url: file.url, candidateId: account?.id ?? null, email: account?.email ?? file.email.trim(), fullName: account?.fullName ?? file.fullName };
}

/** status = null : retire la marque. */
export async function writeMark(db: Db, file: Pick<MarkedFile, "key" | "candidateId">, status: DocumentMarkStatus | null, actor: string): Promise<void> {
  await ensureTable(db);
  if (!status) {
    await db.execute(sql`DELETE FROM document_marks WHERE fileKey = ${file.key}`);
    return;
  }
  await db.execute(sql`INSERT INTO document_marks (fileKey, candidateId, status, actor) VALUES (${file.key}, ${file.candidateId}, ${status}, ${actor.slice(0, 320)})
    ON DUPLICATE KEY UPDATE candidateId = VALUES(candidateId), status = VALUES(status), actor = VALUES(actor), markedAt = CURRENT_TIMESTAMP`);
}

export function buildDocumentReadyEmail(input: { fullName: string; fileName: string; message: string; attached: boolean; hasAccount: boolean }): { subject: string; html: string } {
  const firstName = input.fullName.trim().split(/\s+/)[0] ?? "";
  const where = input.attached ? (input.hasAccount ? "Il est joint à cet e-mail et disponible dans votre espace client." : "Il est joint à cet e-mail.") : "Il est disponible dans votre espace client, rubrique Documents.";
  const personal = input.message.trim() ? `<p>${escapeBrandHtml(input.message.trim()).replace(/\n/g, "<br>")}</p>` : "";
  return {
    subject: `Votre document est prêt : ${input.fileName.replace(/\s+/g, " ").slice(0, 120)}`,
    html: renderBrandedEmailHtml({
      title: "Votre document est prêt",
      bodyHtml: `<p>Bonjour${firstName ? ` ${escapeBrandHtml(firstName)}` : ""},</p><p>L'équipe 3M a traité votre document « ${escapeBrandHtml(input.fileName)} ». ${where}</p>${personal}`,
      ...(input.hasAccount ? { cta: { label: "Voir mes documents", url: `${siteBaseUrl()}/mon-espace?section=documents` } } : {}),
    }),
  };
}

/** Prévient le candidat : cloche de son espace (s'il a un compte) et e-mail avec le fichier joint quand sa taille le permet. */
export async function notifyDocumentReady(db: Db, file: MarkedFile, message: string): Promise<{ inSpace: boolean; emailSent: boolean; attached: boolean }> {
  const attachment = await loadAttachmentForEmail(file.url, file.name);
  let emailSent = false;
  // Sans compte ni pièce jointe, l'e-mail annoncerait un document que la personne ne peut pas ouvrir.
  if (file.email && (file.candidateId || attachment)) {
    try {
      await sendEmail({ to: file.email, ...buildDocumentReadyEmail({ fullName: file.fullName, fileName: file.name, message, attached: Boolean(attachment), hasAccount: Boolean(file.candidateId) }), ...(attachment ? { attachments: [attachment] } : {}) });
      emailSent = true;
    } catch (error) {
      logger.error("document_marks.email_failed", { key: file.key }, error);
    }
  }
  if (file.candidateId) {
    await db.insert(clientNotifications).values({
      candidateId: file.candidateId, type: "admin_document_shared", title: "Votre document est prêt",
      body: `L'équipe 3M a traité « ${file.name.slice(0, 160)} ». Retrouvez-le dans Documents, rubrique « Mes fichiers ».${message.trim() ? `\n\n${message.trim()}` : ""}`,
      actionUrl: "/mon-espace?section=documents", isRead: false, emailSentAt: emailSent ? new Date() : null,
    });
  }
  return { inSpace: Boolean(file.candidateId), emailSent, attached: emailSent && Boolean(attachment) };
}
