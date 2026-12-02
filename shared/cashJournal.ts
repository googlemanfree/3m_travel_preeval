import { refundCell, type RefundPolicy } from "./paymentLedger";

/**
 * Journal de caisse du jour : tous les reçus de la journée (frais d'ouverture et autres versements), totaux par mode de paiement,
 * par agent et par devise, et contrôle de la caisse (espèces attendues / comptées). Fonctions pures.
 * Aucune conversion de devise : chaque devise a ses propres totaux.
 */
export type CashLine = {
  key: string;
  /** ISO 8601 */
  at: string;
  receiptNumber: string | null;
  fullName: string;
  dossier: string;
  kind: "opening" | "other" | "refund";
  /** Reçu annulé mais compté (de l'argent a été restitué : le remboursement est une ligne négative). */
  cancelled?: boolean;
  /** « Frais d'ouverture » ou l'objet du paiement. */
  label: string;
  method: string;
  amount: number;
  currency: string;
  agent: string;
  /** Remboursable ou non (versements et frais d'ouverture) ; absent = à préciser. */
  refundPolicy?: RefundPolicy;
};

export type CashGroup = { name: string; currency: string; count: number; total: number };
export type CashCheck = { currency: string; expectedCash: number; counted: number; difference: number; status: "balanced" | "over" | "short" };
export type CashJournal = {
  lines: CashLine[];
  totals: Array<{ currency: string; count: number; total: number; cash: number; /** Remboursements du jour (déjà déduits de total et cash). */ refunded: number }>;
  byMethod: CashGroup[];
  byAgent: CashGroup[];
  check: CashCheck | null;
  unnumbered: number;
};

const strip = (value: string) => value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
export const isCashMethod = (method: string) => /\b(especes?|cash|liquide)\b/.test(strip(method));

/** Bornes UTC du jour local « AAAA-MM-JJ » (heure du Cameroun par défaut : UTC+1). */
export function localDayRange(date: string, utcOffsetMinutes = 60): { from: Date; to: Date } | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const start = Date.parse(`${date}T00:00:00.000Z`);
  if (!Number.isFinite(start)) return null;
  const from = new Date(start - utcOffsetMinutes * 60_000);
  return { from, to: new Date(from.getTime() + 86_400_000) };
}

/** « AAAA-MM-JJ » du jour courant à l'agence. */
export const todayLocal = (now = new Date(), utcOffsetMinutes = 60) => new Date(now.getTime() + utcOffsetMinutes * 60_000).toISOString().slice(0, 10);

function group(lines: CashLine[], nameOf: (line: CashLine) => string): CashGroup[] {
  const map = new Map<string, CashGroup>();
  for (const line of lines) {
    const name = nameOf(line).trim() || "Non précisé";
    const key = `${strip(name)}|${line.currency}`;
    const current = map.get(key) ?? { name, currency: line.currency, count: 0, total: 0 };
    current.count += 1;
    current.total += line.amount;
    map.set(key, current);
  }
  return Array.from(map.values()).sort((a, b) => b.total - a.total);
}

export function buildCashJournal(input: CashLine[], counted?: { amount: number; currency: string } | null): CashJournal {
  const lines = [...input].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
  const totals = new Map<string, { currency: string; count: number; total: number; cash: number; refunded: number }>();
  for (const line of lines) {
    const entry = totals.get(line.currency) ?? { currency: line.currency, count: 0, total: 0, cash: 0, refunded: 0 };
    if (line.kind === "refund") entry.refunded += Math.abs(line.amount);
    else entry.count += 1;
    entry.total += line.amount;
    if (isCashMethod(line.method)) entry.cash += line.amount;
    totals.set(line.currency, entry);
  }
  let check: CashCheck | null = null;
  if (counted && Number.isFinite(counted.amount) && counted.amount >= 0) {
    const expected = totals.get(counted.currency)?.cash ?? 0;
    const difference = Math.round(counted.amount - expected);
    check = { currency: counted.currency, expectedCash: expected, counted: Math.round(counted.amount), difference, status: difference === 0 ? "balanced" : difference > 0 ? "over" : "short" };
  }
  return {
    lines,
    totals: Array.from(totals.values()),
    byMethod: group(lines, (line) => line.method),
    byAgent: group(lines, (line) => line.agent),
    check,
    unnumbered: lines.filter((line) => !line.receiptNumber && line.kind !== "refund" && !line.cancelled).length,
  };
}

export const formatAmount = (amount: number, currency: string) => `${amount < 0 ? "-" : ""}${Math.round(Math.abs(amount)).toLocaleString("fr-FR").replace(/[\u00a0\u202f]/g, " ")} ${currency}`;

export function describeCheck(check: CashCheck): string {
  if (check.status === "balanced") return `Caisse juste : ${formatAmount(check.counted, check.currency)} comptés, comme attendu.`;
  const gap = formatAmount(Math.abs(check.difference), check.currency);
  return check.status === "short"
    ? `Manque en caisse : ${gap} (attendu ${formatAmount(check.expectedCash, check.currency)} en espèces, compté ${formatAmount(check.counted, check.currency)}).`
    : `Excédent en caisse : ${gap} (attendu ${formatAmount(check.expectedCash, check.currency)} en espèces, compté ${formatAmount(check.counted, check.currency)}).`;
}

const csvCell = (value: string | number) => {
  const text = String(value);
  // Protection contre l'injection de formules dans un tableur (cellule commençant par = + - @).
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[";\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

export function cashJournalCsv(lines: CashLine[]): string {
  const header = ["Heure", "N° de reçu", "Client", "Dossier", "Objet", "Mode de paiement", "Montant", "Devise", "Remboursable", "Agent"];
  const rows = lines.map((line) => [new Date(line.at).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Douala" }), line.receiptNumber ?? "", line.fullName, line.dossier, line.label, line.method, line.amount, line.currency, refundCell(line.refundPolicy, line.kind !== "refund"), line.agent]);
  return ["﻿" + header.join(";"), ...rows.map((row) => row.map(csvCell).join(";"))].join("\n");
}

const esc = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Page imprimable (A4) du journal de caisse. */
export function cashJournalPrintHtml(date: string, journal: CashJournal): string {
  const day = new Date(`${date}T12:00:00Z`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const rows = journal.lines.map((line) => `<tr><td>${esc(new Date(line.at).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Douala" }))}</td><td>${esc(line.receiptNumber ?? "à numéroter")}</td><td>${esc(line.fullName)}<br><small>${esc(line.dossier)}</small></td><td>${esc(line.label)}</td><td>${esc(line.method)}</td><td class="n">${esc(formatAmount(line.amount, line.currency))}</td><td>${esc(refundCell(line.refundPolicy, line.kind !== "refund"))}</td><td>${esc(line.agent)}</td></tr>`).join("");
  const groups = (items: CashGroup[]) => items.map((item) => `<li>${esc(item.name)} : <strong>${esc(formatAmount(item.total, item.currency))}</strong> (${item.count})</li>`).join("");
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Journal de caisse ${esc(date)}</title><style>body{font:12px/1.4 Arial,sans-serif;margin:16mm;color:#111}h1{font-size:18px;margin:0 0 4px}table{width:100%;border-collapse:collapse;margin:10px 0}th,td{border:1px solid #999;padding:4px 6px;text-align:left;vertical-align:top}th{background:#eee}td.n{text-align:right;white-space:nowrap}ul{margin:4px 0 10px;padding-left:18px}.sign{display:flex;gap:40px;margin-top:28px}.sign div{flex:1;border-top:1px solid #333;padding-top:4px}</style></head><body><h1>Journal de caisse — 3M TRAVEL AGENCY</h1><p>${esc(day)}</p><table><thead><tr><th>Heure</th><th>N° de reçu</th><th>Client</th><th>Objet</th><th>Mode</th><th>Montant</th><th>Remboursable</th><th>Agent</th></tr></thead><tbody>${rows || `<tr><td colspan="7">Aucun reçu ce jour.</td></tr>`}</tbody></table><h3>Totaux</h3><ul>${journal.totals.map((total) => `<li>${esc(total.currency)} : <strong>${esc(formatAmount(total.total, total.currency))}</strong> en ${total.count} reçu(s)${total.refunded ? `, après remboursements de ${esc(formatAmount(total.refunded, total.currency))}` : ""}, dont espèces ${esc(formatAmount(total.cash, total.currency))}</li>`).join("") || "<li>—</li>"}</ul><h3>Par mode de paiement</h3><ul>${groups(journal.byMethod)}</ul><h3>Par agent</h3><ul>${groups(journal.byAgent)}</ul>${journal.check ? `<h3>Contrôle de la caisse</h3><p>${esc(describeCheck(journal.check))}</p>` : ""}<div class="sign"><div>Caissier(ère)</div><div>Responsable</div></div></body></html>`;
}
