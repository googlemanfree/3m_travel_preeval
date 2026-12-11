/** Rapport hebdomadaire de l'équipe : fonctions pures (semaine, texte, HTML) ; les données viennent de server/services/weeklyReport.ts. */

export type WeeklyReport = {
  generatedAt: string;
  periodDays: number;
  registrations: { total: number; previous: number; activated: number; opened: number; signed: number };
  biggestLoss: { from: string; to: string; lost: number; percent: number } | null;
  bySource: Array<{ label: string; registered: number; activated: number; opened: number; openedRate: number }>;
  email: { sent: number; failed: number; failureRate: number; topReason: string | null };
  blocked: { incoherent: number; overdueDeadlines: number; stuck: Array<{ fullName: string; dossierNumber: string; stepLabel: string; daysInStep: number }> };
  /** Dossiers en cours (en ligne + agence), par étape, et nouveaux dossiers de la semaine. */
  dossiers?: { open: number; newThisWeek: number; byStage: Array<{ label: string; count: number }> };
  /** Relances : dossiers bloqués (alertes de relance, seuil en jours) et rappels automatiques partis sur 7 jours. */
  followUps?: {
    staleDays: number;
    missingDocuments: number;
    universityPending: number;
    top: Array<{ fullName: string; reference: string; reason: string; idleDays: number }>;
    automatic: { documents: number; passport: number; bankStatement: number; officialDeadline?: number };
  };
  /** Pièces dont la validité pose problème (dates saisies par l'équipe). */
  validity?: { passportAlerts: number; bankExpired: number; bankSoon: number; bankWithoutDate: number };
  /** Délais officiels (invitation, visite médicale, biométrie, test de langue…) dépassés ou proches, par type. */
  officialDeadlines?: { overdue: number; soon: number; byKind: Array<{ label: string; overdue: number; soon: number }> };
  /** Synthèse par pays : dossiers en cours, qui ont avancé cette semaine, bloqués, délais moyens (shared/corridorStats.buildWeeklyCountryDigest). */
  byCountry?: {
    staleDays: number;
    averagePeriodDays: number;
    rows: Array<{ countryLabel: string; open: number; advancedThisWeek: number; blocked: number; blockedAt: string | null; averageStepDays: number | null; slowest: { label: string; averageDays: number } | null; approved: number; refused: number }>;
    otherCountries: { countries: number; open: number } | null;
  };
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

/** Lundi à Douala (UTC+1), à toute heure : fenêtre de la tâche quotidienne, qui passe une fois par jour en fin de matinée. */
export function isReportDay(now: Date): boolean {
  return new Date(now.getTime() + 60 * 60 * 1000).getUTCDay() === 1;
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
  if (report.byCountry && report.byCountry.rows.length) {
    const c = report.byCountry;
    lines.push("");
    lines.push(`PAR PAYS (avancé = changement d'étape cette semaine ; bloqué = sans action depuis ${c.staleDays} j ; délais moyens sur ${c.averagePeriodDays} j) :`);
    for (const row of c.rows) {
      const parts = [`${row.open} en cours`, `${row.advancedThisWeek} avancé(s)`, `${row.blocked} bloqué(s)${row.blockedAt ? ` (surtout « ${row.blockedAt} »)` : ""}`];
      parts.push(row.averageStepDays !== null ? `${row.averageStepDays} j par étape en moyenne` : "délai moyen : —");
      if (row.slowest) parts.push(`étape la plus longue : ${row.slowest.label} (${row.slowest.averageDays} j)`);
      if (row.approved + row.refused > 0) parts.push(`${row.approved} accordé(s), ${row.refused} refusé(s)`);
      lines.push(`  ${row.countryLabel} : ${parts.join(" · ")}`);
    }
    if (c.otherCountries) lines.push(`  Autres pays (${c.otherCountries.countries}) : ${c.otherCountries.open} en cours`);
  }
  if (report.dossiers) {
    lines.push("");
    lines.push(`DOSSIERS EN COURS : ${report.dossiers.open} (dont ${report.dossiers.newThisWeek} nouveau(x) cette semaine)`);
    if (report.dossiers.byStage.length) lines.push(`  ${report.dossiers.byStage.map((row) => `${row.label} : ${row.count}`).join(" · ")}`);
  }
  if (report.followUps) {
    const f = report.followUps;
    lines.push("");
    lines.push(`RELANCES : ${f.missingDocuments} dossier(s) en attente de pièces et ${f.universityPending} candidature(s) sans réponse d'université depuis ${f.staleDays} j ou plus`);
    for (const row of f.top) lines.push(`  ${row.fullName} (${row.reference}) — ${row.reason}, ${row.idleDays} j sans mouvement`);
    lines.push(`  Rappels automatiques envoyés (7 jours) : ${f.automatic.documents} pièces manquantes, ${f.automatic.passport} passeport, ${f.automatic.bankStatement} relevé bancaire${f.automatic.officialDeadline !== undefined ? `, ${f.automatic.officialDeadline} délai officiel` : ""}`);
  }
  lines.push("");
  lines.push(`À TRAITER : ${report.blocked.incoherent} dossier(s) incohérent(s), ${report.blocked.overdueDeadlines} échéance(s) dépassée(s)`);
  for (const row of report.blocked.stuck) lines.push(`  ${row.fullName} (${row.dossierNumber}) — ${row.stepLabel} depuis ${row.daysInStep} j`);
  if (report.validity) {
    const v = report.validity;
    lines.push(`  Passeports expirés ou trop courts : ${v.passportAlerts}`);
    lines.push(`  Relevés bancaires : ${v.bankExpired} expiré(s), ${v.bankSoon} bientôt expiré(s), ${v.bankWithoutDate} validé(s) sans date de validité`);
  }
  if (report.officialDeadlines && report.officialDeadlines.overdue + report.officialDeadlines.soon > 0) {
    const o = report.officialDeadlines;
    lines.push(`  Délais officiels : ${o.overdue} dépassé(s), ${o.soon} proche(s)${o.byKind.length ? ` — ${o.byKind.map((row) => `${row.label} : ${row.overdue} dépassé(s), ${row.soon} proche(s)`).join(" ; ")}` : ""}`);
  }
  return lines.join("\n");
}

const escapeHtml = (value: string) => value.replace(/[&<>"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[char] as string);

export function renderWeeklyReportHtml(report: WeeklyReport): string {
  const text = renderWeeklyReportText(report);
  const [title, , ...body] = text.split("\n");
  const sections = body.join("\n").split("\n\n").map((block) => `<p style="margin:0 0 14px;white-space:pre-line;font-size:14px;line-height:1.5">${escapeHtml(block)}</p>`).join("");
  return `<div style="font-family:Arial,Helvetica,sans-serif;color:#0f172a;max-width:640px"><h2 style="margin:0 0 14px;font-size:18px">${escapeHtml(title)}</h2>${sections}<p style="font-size:12px;color:#64748b">Rapport automatique du lundi — destinataires à régler dans l'administration (onglet « Entonnoir d'inscription »).</p></div>`;
}

export const WEEKLY_REPORT_SUBJECT = "Rapport de la semaine — 3M TRAVEL AGENCY";
