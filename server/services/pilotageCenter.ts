/**
 * Centre de pilotage de l'administration : ce qu'il y a à faire aujourd'hui, la santé des données et le journal des sauvegardes.
 * Lecture seule, sauf l'inscription d'une sauvegarde au journal (une ligne datée, sans donnée de candidat).
 */
import { and, eq, isNull, lt, sql } from "drizzle-orm";
import { agencyDossiers, applications, candidates, clientDocuments } from "../../drizzle/schema";
import { backupStatus, type BackupEntry } from "../../shared/advisorWorkload";
import { loadBilanNameMismatches } from "./bilanNameAudit";
import { queryCandidateList, type ListFilter } from "./candidateListQuery";
import { readDraftSetting, writeDraftSetting } from "./documentDrafts";
import { loadPassportAlerts } from "./passportAlerts";
import { loadPilotageQueue } from "./pilotageQueueStore";
import { loadUnusedAgencyAccesses } from "./unusedAgencyAccesses";
import type { getDb } from "../db";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

const BASE_FILTER: ListFilter = { search: "", status: "all", paymentStatus: "all", scoreBand: "all", destination: "all", portraitStatus: "all", cvStatus: "all", evaluationStatus: "all", sortBy: "retard", sortDirection: "desc", page: 1, pageSize: 10 };

export type TodaySection = { key: string; title: string; hint: string; count: number; items: Array<{ id: string; fullName: string; detail: string; phone?: string }> };

export async function loadTodayCenter(db: Db, now = new Date()): Promise<{ sections: TodaySection[]; generatedAt: string }> {
  const [queue, unused, toRelaunch, toValidate, passports] = await Promise.all([
    loadPilotageQueue(db, now),
    loadUnusedAgencyAccesses(db, now),
    queryCandidateList(db, { ...BASE_FILTER, action: "relaunch_payment" }),
    queryCandidateList(db, { ...BASE_FILTER, action: "validate_payment" }),
    loadPassportAlerts(db, now).catch(() => []),
  ]);
  const of = (category: string) => queue.items.filter((item) => item.category === category);
  const fromQueue = (key: string, title: string, hint: string, category: string): TodaySection => {
    const items = of(category);
    return { key, title, hint, count: items.length, items: items.slice(0, 8).map((item) => ({ id: item.openId, fullName: item.fullName, detail: `${item.title} — ${item.detail}` })) };
  };
  const fromList = (key: string, title: string, hint: string, result: Awaited<ReturnType<typeof queryCandidateList>>): TodaySection => ({
    key, title, hint, count: result.total, items: result.candidates.slice(0, 8).map((row) => ({ id: row.id, fullName: row.fullName, detail: `${row.applicationNumber} · ${row.destination}`, phone: row.phone })),
  });
  return {
    generatedAt: now.toISOString(),
    sections: [
      fromQueue("cv", "CV reçus à évaluer", "Le plus ancien d'abord : commencez par ceux-ci.", "cv_to_process"),
      fromQueue("documents", "Pièces à contrôler", "Utilisez « Contrôler les pièces en série ».", "documents_to_review"),
      fromQueue("activate", "Prêts à activer", "Évaluation validée et paiement confirmé.", "ready_to_activate"),
      fromList("payments_validate", "Paiements à valider", "Une preuve de paiement attend votre validation.", toValidate),
      fromList("payments_relaunch", "Ouvertures à relancer", "Bilan envoyé, dossier pas encore ouvert : relancez par WhatsApp.", toRelaunch),
      { key: "access", title: "Accès jamais finalisés", hint: "Mot de passe provisoire jamais remplacé : rappelez le client.", count: unused.length, items: unused.slice(0, 8).map((item) => ({ id: item.ref, fullName: item.fullName, detail: `${item.email} · ouvert il y a ${item.daysSinceOpened} j${item.expired ? " · expiré" : ""}`, phone: item.phone })) },
      { key: "passports", title: "Passeports à vérifier", hint: "Expirés ou valables moins de 6 mois : à contrôler selon la destination, renouvellement à anticiper.", count: passports.length, items: passports.slice(0, 8).map((item) => ({ id: `account_${item.candidateId}`, fullName: item.fullName, detail: item.status === "expired" ? `Expiré (${item.expiryDate})` : `Valable ${item.daysLeft ?? "?"} jour(s) (${item.expiryDate})`, ...(item.phone ? { phone: item.phone } : {}) })) },
      fromQueue("stalled", "Dossiers sans mouvement", "Plus de 7 jours sans changement d'étape.", "stalled"),
    ],
  };
}

const BACKUP_KEY = "backup_log";
export async function readBackupLog(db: Db): Promise<BackupEntry[]> {
  try {
    const parsed = JSON.parse((await readDraftSetting(db, BACKUP_KEY)) ?? "[]") as BackupEntry[];
    return Array.isArray(parsed) ? parsed.filter((entry) => entry?.at) : [];
  } catch { return []; }
}
export async function recordBackup(db: Db, entry: BackupEntry): Promise<BackupEntry[]> {
  const log = [entry, ...(await readBackupLog(db))].slice(0, 20);
  await writeDraftSetting(db, BACKUP_KEY, JSON.stringify(log));
  return log;
}

async function count(db: Db, query: Promise<Array<{ n: number | string }>>): Promise<number> {
  try { return Number((await query)[0]?.n ?? 0); } catch { return -1; }
}

export async function loadDataHealth(db: Db, duplicateTotal: number, now = new Date()) {
  const threeDaysAgo = new Date(now.getTime() - 3 * 86_400_000);
  const startedAt = Date.now();
  const [applicationsCount, agencyCount, accountsCount, documentsCount, unverified, mismatches, unused, log] = await Promise.all([
    count(db, db.select({ n: sql<number>`COUNT(*)` }).from(applications).where(isNull(applications.deletedAt))),
    count(db, db.select({ n: sql<number>`COUNT(*)` }).from(agencyDossiers).where(isNull(agencyDossiers.deletedAt))),
    count(db, db.select({ n: sql<number>`COUNT(*)` }).from(candidates).where(isNull(candidates.deletedAt))),
    count(db, db.select({ n: sql<number>`COUNT(*)` }).from(clientDocuments)),
    count(db, db.select({ n: sql<number>`COUNT(*)` }).from(candidates).where(and(isNull(candidates.deletedAt), eq(candidates.emailVerified, false), lt(candidates.createdAt, threeDaysAgo)))),
    loadBilanNameMismatches(db).then((items) => items.length).catch(() => -1),
    loadUnusedAgencyAccesses(db, now).then((items) => items.length).catch(() => -1),
    readBackupLog(db),
  ]);
  return {
    generatedAt: now.toISOString(),
    databaseMs: Date.now() - startedAt,
    storageDriver: (process.env.STORAGE_DRIVER || "manus").toLowerCase(),
    totals: { applications: applicationsCount, agencyDossiers: agencyCount, accounts: accountsCount, documents: documentsCount },
    anomalies: [
      { key: "bilan_name", label: "Bilans envoyés au mauvais nom", count: mismatches, severity: "high" as const },
      { key: "duplicates", label: "Doublons probables", count: duplicateTotal, severity: "medium" as const },
      { key: "unused_access", label: "Accès jamais finalisés", count: unused, severity: "medium" as const },
      { key: "unverified_email", label: "Comptes sans e-mail confirmé depuis plus de 3 jours", count: unverified, severity: "low" as const },
    ],
    backup: { ...backupStatus(log, now), log: log.slice(0, 5) },
  };
}
