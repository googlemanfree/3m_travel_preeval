/**
 * Rapport de transparence trimestriel : chiffres AGRÉGÉS, jamais de nom. Fonctions pures ; la lecture en base est dans services/transparencyReport.ts.
 * C'est un BROUILLON : il n'est publié nulle part tant qu'un responsable ne l'a pas relu et décidé de le publier.
 * Règle de confidentialité : tout effectif inférieur à 5 est remplacé par « moins de 5 » (et une moyenne sur moins de 5 cas n'est pas donnée),
 * pour qu'aucune personne ne puisse être reconnue.
 */
export const SMALL_NUMBER = 5;

export type Quarter = 1 | 2 | 3 | 4;

/** Bornes UTC du trimestre : [from, to[ (jours « AAAA-MM-JJ »). */
export function quarterRange(year: number, quarter: Quarter): { from: string; to: string; label: string } {
  const startMonth = (quarter - 1) * 3;
  const from = new Date(Date.UTC(year, startMonth, 1));
  const to = new Date(Date.UTC(year, startMonth + 3, 1));
  return { from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10), label: `T${quarter} ${year}` };
}

export function currentQuarter(now = new Date()): { year: number; quarter: Quarter } {
  return { year: now.getUTCFullYear(), quarter: (Math.floor(now.getUTCMonth() / 3) + 1) as Quarter };
}

export const countLabel = (n: number): string => (n < SMALL_NUMBER ? (n === 0 ? "0" : `moins de ${SMALL_NUMBER}`) : String(n));

export type RawDecision = { outcome: "accepted" | "refused" | "withdrawn"; delayDays: number | null; refusalReason: string | null };
export type RawTransparency = { accountsCreated: number; dossiersOpened: number; decisions: RawDecision[] };

export type TransparencyReport = {
  period: string;
  from: string;
  to: string;
  accountsCreated: string;
  dossiersOpened: string;
  decisions: { total: string; accepted: string; refused: string; withdrawn: string };
  averageDelayDays: string;
  refusalReasons: Array<{ reason: string; count: string }>;
  notes: string[];
};

const normalizeReason = (reason: string) => reason.trim().replace(/\s+/g, " ").toLowerCase();

export function buildTransparencyReport(raw: RawTransparency, year: number, quarter: Quarter): TransparencyReport {
  const range = quarterRange(year, quarter);
  const count = (outcome: RawDecision["outcome"]) => raw.decisions.filter((decision) => decision.outcome === outcome).length;
  const delays = raw.decisions.map((decision) => decision.delayDays).filter((value): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0);
  const averageDelay = delays.length >= SMALL_NUMBER ? `${Math.round(delays.reduce((sum, value) => sum + value, 0) / delays.length)} jours (sur ${delays.length} décisions)` : `non communiqué (moins de ${SMALL_NUMBER} décisions avec délai connu)`;

  const reasons = new Map<string, number>();
  for (const decision of raw.decisions) {
    if (decision.outcome !== "refused") continue;
    const key = decision.refusalReason && decision.refusalReason.trim() ? normalizeReason(decision.refusalReason) : "motif non renseigné";
    reasons.set(key, (reasons.get(key) ?? 0) + 1);
  }
  const shown = Array.from(reasons.entries()).filter(([, n]) => n >= SMALL_NUMBER).sort((a, b) => b[1] - a[1]).map(([reason, n]) => ({ reason, count: String(n) }));
  const hiddenTotal = Array.from(reasons.values()).filter((n) => n < SMALL_NUMBER).reduce((sum, n) => sum + n, 0);
  if (hiddenTotal > 0) shown.push({ reason: `autres motifs (chacun concerne moins de ${SMALL_NUMBER} dossiers)`, count: countLabel(hiddenTotal) });

  return {
    period: range.label, from: range.from, to: range.to,
    accountsCreated: countLabel(raw.accountsCreated),
    dossiersOpened: countLabel(raw.dossiersOpened),
    decisions: { total: countLabel(raw.decisions.length), accepted: countLabel(count("accepted")), refused: countLabel(count("refused")), withdrawn: countLabel(count("withdrawn")) },
    averageDelayDays: averageDelay,
    refusalReasons: shown,
    notes: [
      "Décisions des autorités, des établissements ou des employeurs : elles sont indépendantes de l'agence, qui ne promet aucun résultat.",
      "Délai : jours entre la création du compte candidat et la décision enregistrée par l'équipe.",
      `Aucun nom ni donnée personnelle. Tout effectif inférieur à ${SMALL_NUMBER} est affiché « moins de ${SMALL_NUMBER} ».`,
    ],
  };
}

export function renderTransparencyText(report: TransparencyReport): string {
  const lines = [
    `RAPPORT DE TRANSPARENCE — ${report.period} (du ${report.from} au ${report.to} exclu)`,
    "BROUILLON — non publié : à relire par un responsable avant toute publication.",
    "",
    `Comptes candidats créés : ${report.accountsCreated}`,
    `Dossiers ouverts par l'agence : ${report.dossiersOpened}`,
    `Décisions enregistrées : ${report.decisions.total} (acceptées : ${report.decisions.accepted} · refusées : ${report.decisions.refused} · retirées : ${report.decisions.withdrawn})`,
    `Délai moyen jusqu'à la décision : ${report.averageDelayDays}`,
    "",
    "Motifs de refus :",
    ...(report.refusalReasons.length ? report.refusalReasons.map((item) => `  - ${item.reason} : ${item.count}`) : ["  - aucun refus enregistré sur la période"]),
    "",
    ...report.notes.map((note) => `* ${note}`),
  ];
  return lines.join("\n");
}
