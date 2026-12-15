import { and, desc, eq, gte, inArray, sql } from "drizzle-orm";
import { candidateFiles, candidateMessages, candidates, documentClarificationRequests } from "../../drizzle/schema";
import type { WorkboardClientSignal } from "../../shared/dailyWorkboard";
import type { getDb } from "../db";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

const DAY_MS = 24 * 60 * 60 * 1000;
/** Fenêtres de lecture : les gestes plus anciens relèvent des relances, pas du travail du jour. */
export const CLIENT_MESSAGE_WINDOW_DAYS = 60;
export const CLIENT_FILE_WINDOW_DAYS = 30;

type MessageRow = { candidateId: number; senderRole: "candidate" | "advisor"; createdAt: Date | string };

/**
 * Fil le plus récent en premier pour chaque client : s'il se termine par des messages du client, renvoie la date du premier
 * de cette série (le client attend depuis ce moment). Pur, testé.
 */
export function unansweredSinceByCandidate(rowsNewestFirst: MessageRow[]): Map<number, Date> {
  const result = new Map<number, Date>();
  const closed = new Set<number>();
  for (const row of rowsNewestFirst) {
    if (closed.has(row.candidateId)) continue;
    if (row.senderRole !== "candidate") { closed.add(row.candidateId); continue; }
    result.set(row.candidateId, new Date(row.createdAt));
  }
  return result;
}

/** Signaux « client en attente » par e-mail de compte (messages sans réponse, pièces à vérifier, précisions ouvertes). */
export async function loadWorkboardClientSignals(db: Db, now = new Date()): Promise<WorkboardClientSignal[]> {
  const [messages, files, clarifications] = await Promise.all([
    db.select({ candidateId: candidateMessages.candidateId, senderRole: candidateMessages.senderRole, createdAt: candidateMessages.createdAt })
      .from(candidateMessages)
      .where(gte(candidateMessages.createdAt, new Date(now.getTime() - CLIENT_MESSAGE_WINDOW_DAYS * DAY_MS)))
      .orderBy(desc(candidateMessages.createdAt), desc(candidateMessages.id))
      .limit(10_000),
    db.select({ candidateId: candidateFiles.candidateId, total: sql<number>`count(*)` })
      .from(candidateFiles)
      .where(and(eq(candidateFiles.status, "uploaded"), gte(candidateFiles.uploadedAt, new Date(now.getTime() - CLIENT_FILE_WINDOW_DAYS * DAY_MS))))
      .groupBy(candidateFiles.candidateId),
    db.select({ candidateId: documentClarificationRequests.candidateId, total: sql<number>`count(*)` })
      .from(documentClarificationRequests)
      .where(eq(documentClarificationRequests.status, "pending"))
      .groupBy(documentClarificationRequests.candidateId),
  ]);
  const unanswered = unansweredSinceByCandidate(messages);
  const ids = new Set<number>([...Array.from(unanswered.keys()), ...files.map((row) => row.candidateId), ...clarifications.map((row) => row.candidateId)]);
  if (!ids.size) return [];
  const accounts = await db.select({ id: candidates.id, email: candidates.email }).from(candidates).where(inArray(candidates.id, Array.from(ids)));
  const emailOf = new Map(accounts.map((account) => [account.id, String(account.email ?? "").trim().toLowerCase()] as const));
  const signals = new Map<string, WorkboardClientSignal>();
  const signalFor = (candidateId: number) => {
    const email = emailOf.get(candidateId);
    if (!email) return null;
    const signal = signals.get(email) ?? { email };
    signals.set(email, signal);
    return signal;
  };
  for (const [candidateId, since] of Array.from(unanswered)) { const signal = signalFor(candidateId); if (signal) signal.unansweredSince = since; }
  for (const row of files) { const signal = signalFor(row.candidateId); if (signal) signal.pendingFiles = Number(row.total) || 0; }
  for (const row of clarifications) { const signal = signalFor(row.candidateId); if (signal) signal.pendingClarifications = Number(row.total) || 0; }
  return Array.from(signals.values());
}
