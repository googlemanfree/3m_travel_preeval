/**
 * Rappels « passeport à renouveler » côté candidat.
 *
 * Source : la date d'expiration SAISIE PAR UN AGENT sur la fiche du passeport (shared/passportIdentity, jamais lue
 * automatiquement dans le scan) et la même règle que la file d'alertes de l'équipe (passportExpiryStatus).
 * Règles d'envoi : un passeport expiré ou dont la validité est jugée trop courte déclenche au plus 2 rappels par
 * passeport et par statut, à 14 jours d'écart au moins ; un nouveau passeport déposé (autre fichier) repart à zéro ;
 * la désinscription des rappels documents arrête aussi ceux-ci. Aucun délai consulaire ni conséquence n'est inventé :
 * le message rappelle que la règle exacte dépend de la destination.
 */
import type { PassportExpiryStatus } from "./passportIdentity";

export const PASSPORT_RENEWAL_MAX_REMINDERS = 2;
export const PASSPORT_RENEWAL_MIN_DAYS_BETWEEN = 14;
export const PASSPORT_RENEWAL_SUBJECT_PREFIX = "Votre passeport";

const DAY_MS = 24 * 60 * 60 * 1000;

export type PassportRenewalStatus = "expired" | "too_short";

export function isRenewalStatus(status: PassportExpiryStatus["status"] | string | null | undefined): status is PassportRenewalStatus {
  return status === "expired" || status === "too_short";
}

/** Clé de suivi dans les réglages (100 caractères au plus) : un passeport (fichier) × un statut. */
export const passportRenewalNoticeKey = (fileId: number, status: PassportRenewalStatus): string => `passport_renewal_notice:${fileId}:${status}`;

export type RenewalNoticeState = { count: number; lastAt: string | null };

export function parseRenewalNoticeState(value: string | null | undefined): RenewalNoticeState {
  try {
    const parsed = JSON.parse(value ?? "") as Partial<RenewalNoticeState>;
    const count = Number.isInteger(parsed.count) && (parsed.count as number) > 0 ? (parsed.count as number) : 0;
    return { count, lastAt: typeof parsed.lastAt === "string" ? parsed.lastAt : null };
  } catch {
    return { count: 0, lastAt: null };
  }
}

export type RenewalDecision = { due: boolean; stage: number; reason: string };

export function planPassportRenewalReminder(input: { status: PassportExpiryStatus["status"]; state: RenewalNoticeState; optedOut: boolean }, now: Date): RenewalDecision {
  if (input.optedOut) return { due: false, stage: 0, reason: "désinscrit" };
  if (!isRenewalStatus(input.status)) return { due: false, stage: 0, reason: "passeport valable ou date inconnue" };
  if (input.state.count >= PASSPORT_RENEWAL_MAX_REMINDERS) return { due: false, stage: 0, reason: "rappels épuisés" };
  const last = input.state.lastAt ? new Date(input.state.lastAt) : null;
  if (last && !Number.isNaN(last.getTime()) && (now.getTime() - last.getTime()) / DAY_MS < PASSPORT_RENEWAL_MIN_DAYS_BETWEEN) return { due: false, stage: 0, reason: "rappel trop récent" };
  return { due: true, stage: input.state.count + 1, reason: "à rappeler" };
}

const escapeHtml = (value: string): string => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const oneLine = (value: string, max = 200): string => value.replace(/[\r\n\t]+/g, " ").trim().slice(0, max);

/** 2026-03-31 → 31/03/2026 (lecture camerounaise, sans fuseau). */
export function frenchDate(iso: string | null | undefined): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? "");
  return match ? `${match[3]}/${match[2]}/${match[1]}` : "";
}

/** Phrase candidat, sans jargon : reprise à l'identique dans l'espace client, l'e-mail et WhatsApp. */
export function passportRenewalSentence(status: PassportRenewalStatus, expiryDate: string): string {
  const date = frenchDate(expiryDate);
  return status === "expired"
    ? `Votre passeport a expiré${date ? ` le ${date}` : ""}. Un passeport valide est nécessaire pour la suite de votre procédure.`
    : `Votre passeport expire${date ? ` le ${date}` : " bientôt"}. Beaucoup de destinations demandent un passeport encore valable plusieurs mois après le voyage : pensez à le renouveler dès maintenant.`;
}

export const PASSPORT_RENEWAL_HINT = "La durée de validité exigée dépend de la destination : votre conseiller vous la confirme. Dès que vous avez votre nouveau passeport, déposez-le dans votre espace (page d'identité, bien lisible).";

export function buildPassportRenewalEmail(input: { fullName: string; status: PassportRenewalStatus; expiryDate: string; stage: number; siteUrl: string; whatsappNumber: string; whatsappDisplay: string; stopUrl: string }): { subject: string; html: string } {
  const site = input.siteUrl.replace(/\/+$/, "");
  const headline = input.status === "expired" ? "Votre passeport a expiré" : "Votre passeport arrive à expiration";
  const whatsappHref = `https://wa.me/${input.whatsappNumber}?text=${encodeURIComponent("Bonjour 3M TRAVEL AGENCY, j’ai une question au sujet du renouvellement de mon passeport.")}`;
  const last = input.stage >= PASSPORT_RENEWAL_MAX_REMINDERS ? "<p style=\"font-size:13px;color:#475569\">C’est notre dernier rappel automatique à ce sujet.</p>" : "";
  const html = `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:22px;color:#172554">
<div style="background:#1e3a8a;padding:22px;text-align:center;border-radius:14px 14px 0 0"><h1 style="color:#ffffff;font-size:19px;margin:0">3M TRAVEL AGENCY</h1><p style="color:#bfdbfe;font-size:13px;margin:6px 0 0">${escapeHtml(headline)}</p></div>
<div style="border:1px solid #e2e8f0;border-top:0;padding:22px;border-radius:0 0 14px 14px">
<p>Bonjour${input.fullName ? ` <strong>${escapeHtml(oneLine(input.fullName, 120))}</strong>` : ""},</p>
<div style="background:#fff7ed;border-left:4px solid #ea580c;border-radius:8px;padding:14px 16px;margin:14px 0"><p style="margin:0;font-size:15px">${escapeHtml(passportRenewalSentence(input.status, input.expiryDate))}</p></div>
<p style="font-size:14px">${escapeHtml(PASSPORT_RENEWAL_HINT)}</p>
${last}
<p style="text-align:center;margin:20px 0"><a href="${escapeHtml(site)}/mon-espace?section=documents" style="display:inline-block;background:#1d4ed8;color:#ffffff;padding:13px 26px;border-radius:10px;text-decoration:none;font-weight:bold">Déposer mon nouveau passeport</a></p>
<p style="text-align:center;margin:0 0 14px"><a href="${escapeHtml(whatsappHref)}" style="color:#15803d;font-weight:bold;text-decoration:none">Une question ? Écrivez-nous sur WhatsApp (${escapeHtml(input.whatsappDisplay)})</a></p>
<p style="font-size:11px;color:#94a3b8;margin:16px 0 0;text-align:center">Message automatique basé sur la date d’expiration enregistrée par votre conseiller (${PASSPORT_RENEWAL_MAX_REMINDERS} rappels au maximum). <a href="${escapeHtml(input.stopUrl)}" style="color:#64748b">Ne plus recevoir ces rappels</a></p>
</div></div>`;
  return { subject: oneLine(`${PASSPORT_RENEWAL_SUBJECT_PREFIX} — ${input.status === "expired" ? "a expiré, à renouveler" : "à renouveler bientôt"}`), html };
}

export function buildPassportRenewalWhatsApp(input: { candidateName: string; status: PassportRenewalStatus; expiryDate: string; clientSpaceUrl: string }): string {
  return `🛂 *Rappel — passeport*

Bonjour ${oneLine(input.candidateName, 120)},

${passportRenewalSentence(input.status, input.expiryDate)}

Dès que vous avez le nouveau passeport, déposez-le ici :
${input.clientSpaceUrl}?section=documents

3M TRAVEL AGENCY`;
}
