/**
 * Validité des relevés bancaires (et justificatifs de fonds) d'un dossier.
 *
 * Source : la date « valable jusqu'au » SAISIE PAR UN AGENT au moment où il valide la pièce (ou plus tard depuis la même
 * ligne de la checklist). Rien n'est lu dans le scan, aucune durée de validité n'est supposée : elle dépend de l'ambassade
 * ou de l'établissement, c'est le conseiller qui la fixe. Une période couverte (du … au …) peut être notée en plus.
 *
 * Alertes : quand la date approche (BANK_STATEMENT_SOON_DAYS jours avant) puis quand elle est dépassée, le candidat et
 * l'équipe sont prévenus une seule fois par étape ; une nouvelle date (nouveau relevé) repart à zéro.
 * Même mécanique que les rappels passeport (shared/passportRenewalReminder.ts) : désinscription, préférences, plafond.
 */
import { frenchDate } from "./passportRenewalReminder";

/** Délai d'anticipation des alertes (jours avant la date saisie). Choix interne d'organisation, pas une règle consulaire. */
export const BANK_STATEMENT_SOON_DAYS = 14;
export const BANK_STATEMENT_SUBJECT_PREFIX = "Votre relevé bancaire";
/** Une date saisie au-delà de cet horizon est presque toujours une faute de frappe (année). */
export const BANK_STATEMENT_MAX_YEARS_AHEAD = 2;

const DAY_MS = 24 * 60 * 60 * 1000;

const fold = (value: unknown): string =>
  String(value ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[_’'-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Intitulés reconnus comme relevé bancaire / justificatif de fonds. « Relevé de notes » n'en fait jamais partie. */
const BANK_PATTERN = /\b(releves? (de compte |de banque )?bancaires?|releves? de compte|extraits? de compte|bank statements?|statement of account|attestations? de solde|solde bancaire|justificatifs? (de |des )?(fonds|ressources)|preuves? de fonds|proof of funds|financial proof|bank statement)\b/;

export function isBankStatementLabel(label: string | null | undefined): boolean {
  const value = fold(label);
  if (!value) return false;
  if (/releves? de notes|transcript/.test(value)) return false;
  return BANK_PATTERN.test(value);
}

export type BankValidityInput = { validUntil: string; periodStart?: string | null; periodEnd?: string | null };

const ISO = /^\d{4}-\d{2}-\d{2}$/;
function parseIso(value: string | null | undefined): Date | null {
  if (!value || !ISO.test(value)) return null;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value ? null : date;
}
const utcDay = (now: Date) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

/** Message d'erreur lisible, ou null si la saisie est cohérente. Une date déjà passée est acceptée (pièce périmée à remplacer). */
export function validateBankValidityInput(input: BankValidityInput, now: Date): string | null {
  const until = parseIso(input.validUntil);
  if (!until) return "Date « valable jusqu'au » invalide (format AAAA-MM-JJ).";
  const limit = utcDay(now);
  limit.setUTCFullYear(limit.getUTCFullYear() + BANK_STATEMENT_MAX_YEARS_AHEAD);
  if (until.getTime() > limit.getTime()) return `Date « valable jusqu'au » trop lointaine (plus de ${BANK_STATEMENT_MAX_YEARS_AHEAD} ans) : vérifiez l'année.`;
  const start = input.periodStart ? parseIso(input.periodStart) : null;
  const end = input.periodEnd ? parseIso(input.periodEnd) : null;
  if (input.periodStart && !start) return "Début de période invalide (format AAAA-MM-JJ).";
  if (input.periodEnd && !end) return "Fin de période invalide (format AAAA-MM-JJ).";
  if (start && end && start.getTime() > end.getTime()) return "La période couverte commence après sa fin.";
  if (end && end.getTime() > utcDay(now).getTime()) return "La fin de la période couverte est dans le futur : vérifiez la date.";
  if (end && until.getTime() < end.getTime()) return "La date « valable jusqu'au » précède la fin de la période couverte.";
  return null;
}

export type BankValidityStatus = "ok" | "soon" | "expired";

export function bankValidityStatus(validUntil: string, now: Date, soonDays: number = BANK_STATEMENT_SOON_DAYS): { status: BankValidityStatus; daysLeft: number } | null {
  const until = parseIso(validUntil);
  if (!until) return null;
  const daysLeft = Math.round((until.getTime() - utcDay(now).getTime()) / DAY_MS);
  return { status: daysLeft < 0 ? "expired" : daysLeft <= soonDays ? "soon" : "ok", daysLeft };
}

/** Étiquette courte pour l'équipe (badge de la checklist, rapport). */
export function bankValidityLabel(validUntil: string, now: Date): string {
  const state = bankValidityStatus(validUntil, now);
  if (!state) return "Date de validité à saisir";
  const date = frenchDate(validUntil);
  if (state.status === "expired") return `Expiré depuis le ${date}`;
  if (state.status === "soon") return state.daysLeft === 0 ? `Expire aujourd'hui (${date})` : `Expire dans ${state.daysLeft} j (${date})`;
  return `Valable jusqu'au ${date}`;
}

export type NoticeStage = "soon" | "expired";
const STAGE_RANK: Record<NoticeStage, number> = { soon: 1, expired: 2 };

/**
 * Faut-il prévenir maintenant ? Une seule fois par étape (« bientôt », puis « expiré ») et jamais en arrière :
 * un relevé saisi déjà expiré ne reçoit que l'alerte « expiré ».
 */
export function planBankNotice(input: { validUntil: string; lastStage: string | null | undefined }, now: Date): { due: boolean; stage: NoticeStage | null } {
  const state = bankValidityStatus(input.validUntil, now);
  if (!state || state.status === "ok") return { due: false, stage: null };
  const stage: NoticeStage = state.status;
  const last = input.lastStage === "soon" || input.lastStage === "expired" ? STAGE_RANK[input.lastStage] : 0;
  return last >= STAGE_RANK[stage] ? { due: false, stage } : { due: true, stage };
}

const escapeHtml = (value: string): string => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const oneLine = (value: string, max = 200): string => value.replace(/[\r\n\t]+/g, " ").trim().slice(0, max);

/** Phrase candidat : reprise à l'identique dans la notification de l'espace, l'e-mail et WhatsApp. */
export function bankStatementSentence(stage: NoticeStage, validUntil: string, label?: string | null): string {
  const date = frenchDate(validUntil);
  const what = label && oneLine(label, 80) ? `Votre pièce « ${oneLine(label, 80)} »` : "Votre relevé bancaire";
  return stage === "expired"
    ? `${what} n'est plus à jour depuis le ${date}. Merci de nous envoyer un relevé récent pour que votre dossier reste complet.`
    : `${what} arrive en fin de validité le ${date}. Pensez à demander dès maintenant un relevé récent à votre banque.`;
}

export const BANK_STATEMENT_HINT = "La date a été fixée par votre conseiller selon les exigences de votre procédure. Déposez le nouveau relevé dans votre espace (pièces du dossier), bien lisible, avec votre nom et le solde visibles.";

export function buildBankStatementEmail(input: { fullName: string; stage: NoticeStage; validUntil: string; label?: string | null; siteUrl: string; whatsappNumber: string; whatsappDisplay: string; stopUrl: string }): { subject: string; html: string } {
  const site = input.siteUrl.replace(/\/+$/, "");
  const headline = input.stage === "expired" ? "Relevé bancaire à remplacer" : "Relevé bancaire bientôt à renouveler";
  const whatsappHref = `https://wa.me/${input.whatsappNumber}?text=${encodeURIComponent("Bonjour 3M TRAVEL AGENCY, j’ai une question au sujet de mon relevé bancaire.")}`;
  const html = `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:22px;color:#172554">
<div style="background:#1e3a8a;padding:22px;text-align:center;border-radius:14px 14px 0 0"><h1 style="color:#ffffff;font-size:19px;margin:0">3M TRAVEL AGENCY</h1><p style="color:#bfdbfe;font-size:13px;margin:6px 0 0">${escapeHtml(headline)}</p></div>
<div style="border:1px solid #e2e8f0;border-top:0;padding:22px;border-radius:0 0 14px 14px">
<p>Bonjour${input.fullName ? ` <strong>${escapeHtml(oneLine(input.fullName, 120))}</strong>` : ""},</p>
<div style="background:#fff7ed;border-left:4px solid #ea580c;border-radius:8px;padding:14px 16px;margin:14px 0"><p style="margin:0;font-size:15px">${escapeHtml(bankStatementSentence(input.stage, input.validUntil, input.label))}</p></div>
<p style="font-size:14px">${escapeHtml(BANK_STATEMENT_HINT)}</p>
<p style="text-align:center;margin:20px 0"><a href="${escapeHtml(site)}/mon-espace?section=documents" style="display:inline-block;background:#1d4ed8;color:#ffffff;padding:13px 26px;border-radius:10px;text-decoration:none;font-weight:bold">Déposer mon nouveau relevé</a></p>
<p style="text-align:center;margin:0 0 14px"><a href="${escapeHtml(whatsappHref)}" style="color:#15803d;font-weight:bold;text-decoration:none">Une question ? Écrivez-nous sur WhatsApp (${escapeHtml(input.whatsappDisplay)})</a></p>
<p style="font-size:11px;color:#94a3b8;margin:16px 0 0;text-align:center">Message automatique basé sur la date de validité enregistrée par votre conseiller. <a href="${escapeHtml(input.stopUrl)}" style="color:#64748b">Ne plus recevoir ces rappels</a></p>
</div></div>`;
  return { subject: oneLine(`${BANK_STATEMENT_SUBJECT_PREFIX} — ${input.stage === "expired" ? "à remplacer" : "à renouveler bientôt"}`), html };
}

export function buildBankStatementWhatsApp(input: { candidateName: string; stage: NoticeStage; validUntil: string; label?: string | null; clientSpaceUrl: string }): string {
  return `🏦 *Rappel — relevé bancaire*

Bonjour ${oneLine(input.candidateName, 120)},

${bankStatementSentence(input.stage, input.validUntil, input.label)}

Déposez le nouveau relevé ici :
${input.clientSpaceUrl}?section=documents

3M TRAVEL AGENCY`;
}

export type TeamBankAlert = { candidateName: string; caseNumber: string | null; label: string; validUntil: string; stage: NoticeStage };

/** Récapitulatif envoyé à l'équipe (un seul e-mail par passage). Ne contient ni e-mail ni téléphone du candidat. */
export function buildTeamBankDigest(alerts: TeamBankAlert[], adminUrl: string): { subject: string; html: string; text: string } {
  const expired = alerts.filter((alert) => alert.stage === "expired");
  const soon = alerts.filter((alert) => alert.stage === "soon");
  const line = (alert: TeamBankAlert) => `${oneLine(alert.candidateName, 120)}${alert.caseNumber ? ` (${oneLine(alert.caseNumber, 40)})` : ""} — ${oneLine(alert.label, 80)} : ${alert.stage === "expired" ? "expiré le" : "expire le"} ${frenchDate(alert.validUntil)}`;
  const text = [
    "Relevés bancaires à surveiller — 3M TRAVEL AGENCY",
    "",
    ...(expired.length ? [`EXPIRÉS (${expired.length}) :`, ...expired.map((alert) => `  ${line(alert)}`), ""] : []),
    ...(soon.length ? [`BIENTÔT EXPIRÉS (${soon.length}) :`, ...soon.map((alert) => `  ${line(alert)}`), ""] : []),
    "Les candidats concernés ont reçu un rappel automatique (si leur compte et leurs préférences le permettent).",
  ].join("\n");
  const list = (items: TeamBankAlert[]) => `<ul style="margin:6px 0 14px;padding-left:18px">${items.map((alert) => `<li style="margin:3px 0">${escapeHtml(line(alert))}</li>`).join("")}</ul>`;
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;color:#0f172a;max-width:640px"><h2 style="margin:0 0 12px;font-size:18px">Relevés bancaires à surveiller</h2>${expired.length ? `<p style="margin:0;font-weight:bold;color:#b91c1c">Expirés (${expired.length})</p>${list(expired)}` : ""}${soon.length ? `<p style="margin:0;font-weight:bold;color:#c2410c">Bientôt expirés (${soon.length})</p>${list(soon)}` : ""}<p style="font-size:13px;color:#475569">Les candidats concernés ont reçu un rappel automatique (si leur compte et leurs préférences le permettent). Nouvelle date : fiche 360, onglet Documents, ligne de la pièce.</p><p style="font-size:12px;color:#64748b"><a href="${escapeHtml(adminUrl)}">Ouvrir l'administration</a></p></div>`;
  return { subject: oneLine(`Relevés bancaires : ${expired.length} expiré(s), ${soon.length} bientôt`), html, text };
}
