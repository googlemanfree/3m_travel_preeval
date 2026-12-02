/**
 * Centre de pilotage de l'administration : ce qu'il y a à faire aujourd'hui, la santé des données et le journal des sauvegardes.
 * Lecture seule, sauf l'inscription d'une sauvegarde au journal (une ligne datée, sans donnée de candidat).
 */
import { and, eq, isNull, lt, sql } from "drizzle-orm";
import { agencyDossiers, applications, candidates, clientDocuments } from "../../drizzle/schema";
import { silenceDetail } from "../../shared/documentSilence";
import { followUpDue } from "../../shared/hiringNeeds";
import { describeEntry, needsRefundChoice, receiptUnsent } from "../../shared/ledgerFollowUps";
import { classifyProtocolTwo, daysSince } from "../../shared/protocolTwoFollowUps";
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

export type TodayItem = { id: string; fullName: string; detail: string; phone?: string; /** Choix direct de la remboursabilité d'un versement (dossier + versement). */ refund?: { candidateId: string; entryId: string }; /** Employeur et poste du second protocole proposé (pour le message de rappel). */ protocolTwo?: { employer: string; position: string } };
export type TodaySection = { key: string; title: string; hint: string; count: number; items: TodayItem[] };

export async function loadTodayCenter(db: Db, now = new Date()): Promise<{ sections: TodaySection[]; generatedAt: string }> {
  const [queue, unused, toRelaunch, toValidate, passports, silent, hiring, ledgerRows, protocolTwoRows] = await Promise.all([
    loadPilotageQueue(db, now),
    loadUnusedAgencyAccesses(db, now),
    queryCandidateList(db, { ...BASE_FILTER, action: "relaunch_payment" }),
    queryCandidateList(db, { ...BASE_FILTER, action: "validate_payment" }),
    loadPassportAlerts(db, now).catch(() => []),
    import("./documentSilence").then((module) => module.loadSilentDossiers(db, now)).catch(() => []),
    import("./hiringNeeds").then((module) => module.listHiringNeeds(db)).catch(() => []),
    import("./ledgerFollowUps").then((module) => module.loadLedgerEntries(db)).catch(() => []),
    import("./protocolTwoFollowUps").then((module) => module.loadProtocolTwoRows(db)).catch(() => []),
  ]);
  const protocolTwo = classifyProtocolTwo(protocolTwoRows, now);
  const toSpecify = ledgerRows.filter((row) => needsRefundChoice(row.entry)).sort((a, b) => String(a.entry.recordedAt).localeCompare(String(b.entry.recordedAt)));
  const unsentReceipts = ledgerRows.filter((row) => receiptUnsent(row.entry, now)).sort((a, b) => String(a.entry.recordedAt).localeCompare(String(b.entry.recordedAt)));
  const unanswered = hiring.filter((need) => need.stage === "need_received" && !need.lastContactAt).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const dueFollowUps = hiring.filter((need) => followUpDue(need, now)).sort((a, b) => String(a.nextFollowUpAt).localeCompare(String(b.nextFollowUpAt)));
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
      { key: "documents_silent", title: "Pièces : aucun dépôt depuis 7 jours", hint: "Dossier à l'étape « documents » sans nouvelle pièce : relancez par WhatsApp (message prérédigé, envoi par vous).", count: silent.length, items: silent.slice(0, 8).map((item) => ({ id: `account_${item.candidateId}`, fullName: item.fullName, detail: silenceDetail(item), phone: item.phone ?? undefined })) },
      { key: "hiring_new", title: "Besoins employeurs sans réponse", hint: "Besoin reçu par le site, aucun contact noté : répondez (onglet « Besoins employeurs » ; modèle d'e-mail en brouillon, envoi par vous).", count: unanswered.length, items: unanswered.slice(0, 8).map((need) => ({ id: `hiring_${need.code}`, fullName: need.company, detail: `${need.role} ×${need.positions} · ${need.country} · reçu le ${need.createdAt.slice(0, 10)} · ${need.contactEmail}` })) },
      { key: "hiring_followup", title: "Relances employeurs dues", hint: "Date de relance atteinte : voir l'onglet « Besoins employeurs ».", count: dueFollowUps.length, items: dueFollowUps.slice(0, 8).map((need) => ({ id: `hiring_${need.code}`, fullName: need.company, detail: `${need.role} · relance prévue le ${need.nextFollowUpAt} · ${need.contactEmail}` })) },
      { key: "refund_unspecified", title: "Remboursabilité à préciser", hint: "Versement enregistré sans choix « remboursable ou non » : le reçu ne dit rien. Ouvrez le dossier, onglet Paiements.", count: toSpecify.length, items: toSpecify.slice(0, 8).map((row) => ({ id: row.ref, fullName: row.fullName, detail: describeEntry(row), refund: { candidateId: row.ref, entryId: row.entry.id } })) },
      { key: "receipts_unsent", title: "Reçus non envoyés au client", hint: "Versement saisi depuis plus de 24 h sans envoi du reçu : ouvrez le dossier, onglet Paiements, « Envoyer le reçu ».", count: unsentReceipts.length, items: unsentReceipts.slice(0, 8).map((row) => ({ id: row.ref, fullName: row.fullName, detail: describeEntry(row) })) },
      { key: "protocol2_signed", title: "Protocole N°02 signé récemment", hint: "Signature reçue dans les 14 derniers jours : le PDF signé est dans les documents du dossier.", count: protocolTwo.recentlySigned.length, items: protocolTwo.recentlySigned.slice(0, 8).map((row) => ({ id: row.ref, fullName: row.fullName, detail: `${row.employer} · ${row.position} · signé le ${new Date(row.signedAt as string).toLocaleDateString("fr-FR", { timeZone: "Africa/Douala" })}` })) },
      { key: "protocol2_waiting", title: "Protocole N°02 proposé, pas encore signé", hint: "Proposé depuis plus de 7 jours : relancez par WhatsApp (message prérédigé, envoi par vous).", count: protocolTwo.waiting.length, items: protocolTwo.waiting.slice(0, 8).map((row) => ({ id: row.ref, fullName: row.fullName, detail: `${row.employer} · ${row.position} · proposé il y a ${daysSince(row.readyAt, now)} jours`, phone: row.phone ?? undefined, protocolTwo: { employer: row.employer, position: row.position } })) },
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
