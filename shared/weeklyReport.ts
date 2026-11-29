/** Rapport hebdomadaire de l'équipe : fonctions pures (semaine, texte, HTML) ; les données viennent de server/services/weeklyReport.ts. */

export type WeeklyReport = {
  generatedAt: string;
  periodDays: number;
  registrations: { total: number; previous: number; activated: number; opened: number; signed: number };
  biggestLoss: { from: string; to: string; lost: number; percent: number } | null;
  bySource: Array<{ label: string; registered: number; activated: number; opened: number; openedRate: number }>;
  email: { sent: number; failed: number; failureRate: number; topReason: string | null };
  blocked: { incoherent: number; overdueDeadlines: number; stuck: Array<{ fullName: string; dossierNumber: string; stepLabel: string; daysInStep: number }> };
};

/** Semaine ISO (lundi–dimanche) d'une date : « 2026-W49 ». Sert à n'envoyer qu'un rapport par semaine. */
export function isoWeekKey(date: Date): string {
  const target = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = target.getUTCDay() || 7;
  target.setUTCDate(target.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(target.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((target.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${target.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

/** Le lundi entre 6 h et 10 h (heure de Douala, UTC+1), soit 5 h–9 h UTC. */
export function isReportWindow(now: Date): boolean {
  return now.getUTCDay() === 1 && now.getUTCHours() >= 5 && now.getUTCHours() < 9;
}

const trend = (current: number, previous: number) => {
  if (previous === 0) return current === 0 ? "stable" : `+${current} (semaine précédente : 0)`;
  const delta = Math.round(((current - previous) / previous) * 100);
  return `${delta >= 0 ? "+" : ""}${delta} % (semaine précédente : ${previous})`;
};

export function renderWeeklyReportText(report: WeeklyReport): string {
  const lines: string[] = [];
  const r = report.registrations;
  lines.push(`Rapport de la semaine — 3M TRAVEL AGENCY`);
  lines.push("");
  lines.push(`INSCRIPTIONS : ${r.total} (${trend(r.total, r.previous)})`);
  lines.push(`  E-mail confirmé : ${r.activated} · Dossier ouvert : ${r.opened} · Protocole signé : ${r.signed}`);
  if (report.biggestLoss) lines.push(`  Plus gros point de fuite : ${report.biggestLoss.from} → ${report.biggestLoss.to} (${report.biggestLoss.lost} perdus, ${report.biggestLoss.percent} %)`);
  if (report.bySource.length) {
    lines.push("");
    lines.push("PAR CANAL :");
    for (const row of report.bySource) lines.push(`  ${row.label} : ${row.registered} inscrits, ${row.activated} activés, ${row.opened} dossiers ouverts (${row.openedRate} %)`);
  }
  lines.push("");
  lines.push(`E-MAILS (7 jours) : ${report.email.sent} envoyés, ${report.email.failed} en échec (${report.email.failureRate} %)${report.email.topReason ? ` — cause principale : ${report.email.topReason}` : ""}`);
  lines.push("");
  lines.push(`À TRAITER : ${report.blocked.incoherent} dossier(s) incohérent(s), ${report.blocked.overdueDeadlines} échéance(s) dépassée(s)`);
  for (const row of report.blocked.stuck) lines.push(`  ${row.fullName} (${row.dossierNumber}) — ${row.stepLabel} depuis ${row.daysInStep} j`);
  return lines.join("\n");
}

const escapeHtml = (value: string) => value.replace(/[&<>"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[char] as string);

export function renderWeeklyReportHtml(report: WeeklyReport): string {
  const text = renderWeeklyReportText(report);
  const [title, , ...body] = text.split("\n");
  const sections = body.join("\n").split("\n\n").map((block) => `<p style="margin:0 0 14px;white-space:pre-line;font-size:14px;line-height:1.5">${escapeHtml(block)}</p>`).join("");
  return `<div style="font-family:Arial,Helvetica,sans-serif;color:#0f172a;max-width:640px"><h2 style="margin:0 0 14px;font-size:18px">${escapeHtml(title)}</h2>${sections}<p style="font-size:12px;color:#64748b">Rapport automatique du lundi — à régler dans l'administration (onglet « Entonnoir d'inscription »).</p></div>`;
}

export const WEEKLY_REPORT_SUBJECT = "Rapport de la semaine — 3M TRAVEL AGENCY";
