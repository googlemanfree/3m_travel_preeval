/** Charge de travail par conseiller : dossiers en cours, retards, ancienneté du dernier mouvement. Fonction pure. */
import { processingDelay } from "./processingDelay";

export type WorkloadRow = { source: string; stage: string; assignedTo?: string | null; lastMovementAt?: Date | string | null };
export type AdvisorWorkload = { advisor: string | null; total: number; late: number; soon: number; avgDaysSinceMovement: number; byStage: Record<string, number> };

/** Dossiers ouverts (en ligne ou agence) non décidés, regroupés par conseiller responsable ; « null » = sans responsable. */
export function buildAdvisorWorkload(rows: WorkloadRow[], now: Date = new Date()): AdvisorWorkload[] {
  const groups = new Map<string, { rows: WorkloadRow[]; days: number[] }>();
  for (const row of rows) {
    if (row.source !== "web" && row.source !== "agence") continue;
    if (row.stage === "approuve" || row.stage === "refuse") continue;
    const key = row.assignedTo?.trim().toLowerCase() || "";
    const entry = groups.get(key) ?? { rows: [], days: [] };
    entry.rows.push(row);
    const delay = processingDelay({ stage: row.stage, source: row.source, lastMovementAt: row.lastMovementAt, now });
    entry.days.push(delay.daysIn);
    groups.set(key, entry);
  }
  return Array.from(groups, ([key, entry]) => {
    const delays = entry.rows.map((row) => processingDelay({ stage: row.stage, source: row.source, lastMovementAt: row.lastMovementAt, now }).tone);
    const byStage: Record<string, number> = {};
    for (const row of entry.rows) byStage[row.stage] = (byStage[row.stage] ?? 0) + 1;
    return { advisor: key || null, total: entry.rows.length, late: delays.filter((tone) => tone === "late").length, soon: delays.filter((tone) => tone === "soon").length, avgDaysSinceMovement: Math.round(entry.days.reduce((sum, days) => sum + days, 0) / Math.max(1, entry.days.length)), byStage };
  }).sort((a, b) => (a.advisor === null ? 1 : 0) - (b.advisor === null ? 1 : 0) || b.late - a.late || b.total - a.total);
}

export const BACKUP_STALE_DAYS = 7;
export type BackupEntry = { at: string; by: string; note: string };
/** État des sauvegardes d'après le journal tenu par les conseillers : jamais notée, trop ancienne ou à jour. */
export function backupStatus(log: BackupEntry[], now: Date = new Date()): { state: "none" | "stale" | "ok"; lastAt: string | null; ageDays: number | null } {
  const last = [...log].sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())[0];
  if (!last) return { state: "none", lastAt: null, ageDays: null };
  const ageDays = Math.max(0, Math.floor((now.getTime() - new Date(last.at).getTime()) / 86_400_000));
  return { state: ageDays > BACKUP_STALE_DAYS ? "stale" : "ok", lastAt: last.at, ageDays };
}
