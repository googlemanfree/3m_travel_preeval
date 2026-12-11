/**
 * Délais officiels d'un dossier : invitation à déposer une demande, validité de la visite médicale, date limite de la biométrie,
 * validité d'un test de langue (et toute autre échéance libre). Calculs purs, sans base de données.
 *
 * Stockage : les échéances du circuit de procédure (shared/procedureCircuit.ts, champ `deadlines`), complétées d'un `kind`.
 * La date retenue est TOUJOURS celle saisie par le conseiller (date imprimée sur la lettre ou le résultat). Pour le Canada, une
 * suggestion de calcul est proposée à partir de la date de l'événement (règles publiées par IRCC) ; elle reste modifiable et ne
 * remplace jamais la date du document.
 *
 * Alertes : chaque type a son propre délai d'anticipation (« early » puis « soon »), puis une alerte « dépassée ».
 * Une seule alerte par étape et jamais en arrière ; une échéance dépassée depuis longtemps n'envoie plus rien (marquée seulement).
 */
import { frenchDate } from "./passportRenewalReminder";

export const OFFICIAL_DEADLINE_KINDS = ["invitation", "medical", "biometrics", "language_test", "other"] as const;
export type OfficialDeadlineKind = (typeof OFFICIAL_DEADLINE_KINDS)[number];

export type OfficialDeadlineSuggestion = { eventLabel: string; addDays?: number; addMonths?: number; source: string };

export type OfficialDeadlineDef = {
  kind: OfficialDeadlineKind;
  /** Libellé court (liste de l'équipe, tableau, rapport). */
  label: string;
  /** Libellé proposé par défaut pour l'échéance du dossier. */
  defaultLabel: string;
  /** Ce que la date représente : guide la saisie de l'équipe. */
  dateMeaning: string;
  /** Premier rappel (jours avant la date) ; null : pas de rappel anticipé. */
  earlyDays: number | null;
  /** Rappel rapproché (jours avant la date). */
  soonDays: number;
  /** Ce que le candidat doit faire : repris dans l'espace, l'e-mail et WhatsApp. */
  candidateAction: string;
  suggestion?: OfficialDeadlineSuggestion;
};

export const OFFICIAL_DEADLINES: Record<OfficialDeadlineKind, OfficialDeadlineDef> = {
  invitation: {
    kind: "invitation",
    label: "Invitation à présenter une demande",
    defaultLabel: "Dépôt de la demande après invitation",
    dateMeaning: "Date limite de dépôt indiquée dans l'invitation",
    earlyDays: 21,
    soonDays: 7,
    candidateAction: "Votre demande complète doit être déposée avant cette date. Envoyez sans attendre les pièces encore demandées par votre conseiller.",
    suggestion: { eventLabel: "Date de l'invitation", addDays: 60, source: "Canada, Entrée express (IRCC) : 60 jours pour déposer la demande" },
  },
  medical: {
    kind: "medical",
    label: "Visite médicale",
    defaultLabel: "Validité de la visite médicale",
    dateMeaning: "Fin de validité des résultats de l'examen médical",
    earlyDays: 60,
    soonDays: 21,
    candidateAction: "Si la décision n'est pas rendue avant cette date, un nouvel examen médical peut être demandé. Votre conseiller vous dira s'il faut le reprendre.",
    suggestion: { eventLabel: "Date de l'examen médical", addMonths: 12, source: "Canada (IRCC) : résultats valables 12 mois" },
  },
  biometrics: {
    kind: "biometrics",
    label: "Biométrie",
    defaultLabel: "Prise des données biométriques",
    dateMeaning: "Date limite indiquée dans la lettre de convocation",
    earlyDays: 14,
    soonDays: 5,
    candidateAction: "Prenez rendez-vous au centre de collecte avant cette date, avec la lettre de convocation et votre passeport.",
    suggestion: { eventLabel: "Date de la lettre de convocation", addDays: 30, source: "Canada (IRCC) : 30 jours pour donner ses données biométriques" },
  },
  language_test: {
    kind: "language_test",
    label: "Test de langue",
    defaultLabel: "Validité du test de langue",
    dateMeaning: "Fin de validité des résultats (IELTS, CELPIP, TEF, TCF…)",
    earlyDays: 90,
    soonDays: 30,
    candidateAction: "Vos résultats doivent rester valables jusqu'au dépôt de votre demande. Si besoin, prévoyez dès maintenant une nouvelle session de test.",
    suggestion: { eventLabel: "Date du test", addMonths: 24, source: "Canada, Entrée express (IRCC) : résultats valables 2 ans" },
  },
  other: {
    kind: "other",
    label: "Autre échéance",
    defaultLabel: "",
    dateMeaning: "Date limite",
    earlyDays: null,
    soonDays: 7,
    candidateAction: "Contactez votre conseiller si vous avez besoin d'aide.",
  },
};

export const isOfficialDeadlineKind = (value: unknown): value is OfficialDeadlineKind => typeof value === "string" && (OFFICIAL_DEADLINE_KINDS as readonly string[]).includes(value);
export const officialDeadlineDef = (kind: unknown): OfficialDeadlineDef => OFFICIAL_DEADLINES[isOfficialDeadlineKind(kind) ? kind : "other"];

/** Une échéance dépassée depuis plus longtemps que cela n'envoie plus d'alerte (dossier ancien) : elle est seulement marquée. */
export const OFFICIAL_DEADLINE_SILENT_AFTER_DAYS = 30;
/** Une date saisie au-delà de cet horizon est presque toujours une faute de frappe (année). */
export const OFFICIAL_DEADLINE_MAX_YEARS_AHEAD = 5;
export const OFFICIAL_DEADLINE_SUBJECT_PREFIX = "Échéance de votre dossier";

const DAY_MS = 24 * 60 * 60 * 1000;
const ISO = /^\d{4}-\d{2}-\d{2}$/;

function parseIso(value: string | null | undefined): Date | null {
  if (!value || !ISO.test(value)) return null;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value ? null : date;
}

/** Date suggérée à partir de la date de l'événement (lettre, examen, test) ; null sans règle connue ou date invalide. */
export function suggestOfficialDueOn(kind: OfficialDeadlineKind, eventOn: string): string | null {
  const suggestion = OFFICIAL_DEADLINES[kind]?.suggestion;
  const start = parseIso(eventOn);
  if (!suggestion || !start) return null;
  const due = new Date(start.getTime());
  if (suggestion.addMonths) {
    const day = due.getUTCDate();
    due.setUTCDate(1);
    due.setUTCMonth(due.getUTCMonth() + suggestion.addMonths);
    const lastDay = new Date(Date.UTC(due.getUTCFullYear(), due.getUTCMonth() + 1, 0)).getUTCDate();
    due.setUTCDate(Math.min(day, lastDay));
  }
  if (suggestion.addDays) due.setUTCDate(due.getUTCDate() + suggestion.addDays);
  return due.toISOString().slice(0, 10);
}

/** Message lisible, ou null si la saisie est cohérente. Une date passée reste acceptée (échéance à régulariser). */
export function validateOfficialDeadline(input: { kind?: string | null; dueOn: string; eventOn?: string | null }, now: Date): string | null {
  if (input.kind && !isOfficialDeadlineKind(input.kind)) return "Type d'échéance inconnu.";
  const due = parseIso(input.dueOn);
  if (!due) return "La date d'échéance est invalide.";
  const limit = new Date(Date.UTC(now.getUTCFullYear() + OFFICIAL_DEADLINE_MAX_YEARS_AHEAD, now.getUTCMonth(), now.getUTCDate()));
  if (due.getTime() > limit.getTime()) return `Date d'échéance trop lointaine (plus de ${OFFICIAL_DEADLINE_MAX_YEARS_AHEAD} ans) : vérifiez l'année.`;
  if (input.eventOn) {
    const event = parseIso(input.eventOn);
    if (!event) return "La date de l'événement est invalide.";
    if (event.getTime() > due.getTime()) return "La date de l'événement est postérieure à l'échéance.";
  }
  return null;
}

export type OfficialDeadlineStage = "early" | "soon" | "overdue";
export type OfficialDeadlineState = "done" | "overdue" | "soon" | "early" | "later";
const STAGE_RANK: Record<OfficialDeadlineStage, number> = { early: 1, soon: 2, overdue: 3 };

/** Jours restants (négatif : dépassée). Même arrondi que les échéances du circuit : la date reste valable jusqu'à 23 h 59 UTC. */
export function deadlineDaysLeft(dueOn: string, now: Date): number | null {
  const due = parseIso(dueOn);
  if (!due) return null;
  return Math.floor((due.getTime() + DAY_MS - 1000 - now.getTime()) / DAY_MS);
}

/** État d'une échéance selon son type : « soon » et « early » dépendent du délai d'anticipation propre au type. */
export function officialDeadlineState(deadline: { dueOn: string; doneAt?: string | null; kind?: string | null }, now: Date): { state: OfficialDeadlineState; daysLeft: number | null } {
  const daysLeft = deadlineDaysLeft(deadline.dueOn, now);
  if (deadline.doneAt) return { state: "done", daysLeft };
  if (daysLeft === null) return { state: "later", daysLeft };
  const def = officialDeadlineDef(deadline.kind);
  if (daysLeft < 0) return { state: "overdue", daysLeft };
  if (daysLeft <= def.soonDays) return { state: "soon", daysLeft };
  if (def.earlyDays !== null && daysLeft <= def.earlyDays) return { state: "early", daysLeft };
  return { state: "later", daysLeft };
}

/**
 * Faut-il prévenir maintenant ? Une fois par étape, jamais en arrière. Une échéance de l'ancien système déjà signalée
 * (`notifiedAt` sans étape) compte comme « soon ». L'équipe n'est prévenue qu'aux étapes « soon » et « overdue ».
 * `silent` : l'étape est notée sans rien envoyer (échéance dépassée depuis longtemps).
 */
export function planOfficialNotice(
  input: { dueOn: string; doneAt?: string | null; kind?: string | null; lastStage?: string | null; legacyNotifiedAt?: string | null },
  now: Date,
  audience: "candidate" | "team" = "candidate",
): { due: boolean; stage: OfficialDeadlineStage | null; silent: boolean; daysLeft: number | null } {
  const { state, daysLeft } = officialDeadlineState(input, now);
  if (state === "done" || state === "later") return { due: false, stage: null, silent: false, daysLeft };
  const stage: OfficialDeadlineStage = state;
  if (audience === "team" && stage === "early") return { due: false, stage, silent: false, daysLeft };
  const last = input.lastStage === "early" || input.lastStage === "soon" || input.lastStage === "overdue" ? STAGE_RANK[input.lastStage] : input.legacyNotifiedAt ? STAGE_RANK.soon : 0;
  if (last >= STAGE_RANK[stage]) return { due: false, stage, silent: false, daysLeft };
  const silent = stage === "overdue" && daysLeft !== null && daysLeft < -OFFICIAL_DEADLINE_SILENT_AFTER_DAYS;
  return { due: true, stage, silent, daysLeft };
}

const oneLine = (value: string, max = 200): string => value.replace(/[\r\n\t]+/g, " ").trim().slice(0, max);
const escapeHtml = (value: string): string => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const remaining = (daysLeft: number | null) => (daysLeft === null ? "" : daysLeft === 0 ? " (c'est aujourd'hui)" : daysLeft === 1 ? " (demain)" : daysLeft > 1 ? ` (dans ${daysLeft} jours)` : "");

/** Phrase candidat : reprise à l'identique dans la notification de l'espace, l'e-mail et WhatsApp. */
export function officialDeadlineSentence(input: { stage: OfficialDeadlineStage; kind?: string | null; label: string; dueOn: string; daysLeft: number | null; dossierNumber?: string | null }): string {
  const def = officialDeadlineDef(input.kind);
  const label = oneLine(input.label, 140) || def.label;
  const dossier = input.dossierNumber ? ` (dossier ${oneLine(input.dossierNumber, 40)})` : "";
  const date = frenchDate(input.dueOn);
  const head = input.stage === "overdue"
    ? `« ${label} » : la date limite du ${date} est dépassée${dossier}. Contactez votre conseiller dès que possible.`
    : `« ${label} » : date limite le ${date}${remaining(input.daysLeft)}${dossier}.`;
  return `${head} ${def.candidateAction}`;
}

export function officialDeadlineTitle(stage: OfficialDeadlineStage, kind?: string | null): string {
  const def = officialDeadlineDef(kind);
  const what = def.kind === "other" ? "Échéance de votre dossier" : def.label;
  return stage === "overdue" ? `${what} : date dépassée` : stage === "soon" ? `${what} : date limite proche` : `${what} : date à retenir`;
}

export function buildOfficialDeadlineEmail(input: {
  fullName: string; stage: OfficialDeadlineStage; kind?: string | null; label: string; dueOn: string; daysLeft: number | null; dossierNumber?: string | null;
  siteUrl: string; whatsappNumber: string; whatsappDisplay: string; stopUrl: string;
}): { subject: string; html: string } {
  const site = input.siteUrl.replace(/\/+$/, "");
  const headline = officialDeadlineTitle(input.stage, input.kind);
  const whatsappHref = `https://wa.me/${input.whatsappNumber}?text=${encodeURIComponent("Bonjour 3M TRAVEL AGENCY, j’ai une question au sujet d’une échéance de mon dossier.")}`;
  const tone = input.stage === "overdue" ? "#b91c1c" : input.stage === "soon" ? "#ea580c" : "#2563eb";
  const html = `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:22px;color:#172554">
<div style="background:#1e3a8a;padding:22px;text-align:center;border-radius:14px 14px 0 0"><h1 style="color:#ffffff;font-size:19px;margin:0">3M TRAVEL AGENCY</h1><p style="color:#bfdbfe;font-size:13px;margin:6px 0 0">${escapeHtml(headline)}</p></div>
<div style="border:1px solid #e2e8f0;border-top:0;padding:22px;border-radius:0 0 14px 14px">
<p>Bonjour${input.fullName ? ` <strong>${escapeHtml(oneLine(input.fullName, 120))}</strong>` : ""},</p>
<div style="background:#f8fafc;border-left:4px solid ${tone};border-radius:8px;padding:14px 16px;margin:14px 0"><p style="margin:0;font-size:15px">${escapeHtml(officialDeadlineSentence(input))}</p></div>
<p style="text-align:center;margin:20px 0"><a href="${escapeHtml(site)}/mon-espace" style="display:inline-block;background:#1d4ed8;color:#ffffff;padding:13px 26px;border-radius:10px;text-decoration:none;font-weight:bold">Ouvrir mon espace</a></p>
<p style="text-align:center;margin:0 0 14px"><a href="${escapeHtml(whatsappHref)}" style="color:#15803d;font-weight:bold;text-decoration:none">Une question ? Écrivez-nous sur WhatsApp (${escapeHtml(input.whatsappDisplay)})</a></p>
<p style="font-size:11px;color:#94a3b8;margin:16px 0 0;text-align:center">Message automatique basé sur la date enregistrée par votre conseiller. <a href="${escapeHtml(input.stopUrl)}" style="color:#64748b">Ne plus recevoir ces rappels</a></p>
</div></div>`;
  const suffix = input.stage === "overdue" ? "date dépassée" : `date limite le ${frenchDate(input.dueOn)}`;
  return { subject: oneLine(`${OFFICIAL_DEADLINE_SUBJECT_PREFIX} — ${officialDeadlineDef(input.kind).kind === "other" ? oneLine(input.label, 60) : officialDeadlineDef(input.kind).label} : ${suffix}`), html };
}

export function buildOfficialDeadlineWhatsApp(input: { candidateName: string; stage: OfficialDeadlineStage; kind?: string | null; label: string; dueOn: string; daysLeft: number | null; dossierNumber?: string | null; clientSpaceUrl: string }): string {
  return `📅 *${officialDeadlineTitle(input.stage, input.kind)}*

Bonjour ${oneLine(input.candidateName, 120)},

${officialDeadlineSentence(input)}

Votre espace :
${input.clientSpaceUrl}

3M TRAVEL AGENCY`;
}

export type TeamDeadlineAlert = { candidateName: string; dossierNumber: string; kind?: string | null; label: string; dueOn: string; stage: OfficialDeadlineStage };

/** Récapitulatif envoyé à l'équipe (un seul e-mail par passage). Ni e-mail ni téléphone du candidat. */
export function buildTeamDeadlineDigest(alerts: TeamDeadlineAlert[], adminUrl: string): { subject: string; html: string; text: string } {
  const overdue = alerts.filter((alert) => alert.stage === "overdue");
  const soon = alerts.filter((alert) => alert.stage !== "overdue");
  const line = (alert: TeamDeadlineAlert) => `${oneLine(alert.candidateName, 120)}${alert.dossierNumber ? ` (${oneLine(alert.dossierNumber, 40)})` : ""} — ${officialDeadlineDef(alert.kind).kind === "other" ? "" : `${officialDeadlineDef(alert.kind).label} · `}${oneLine(alert.label, 100)} : ${alert.stage === "overdue" ? "dépassée depuis le" : "date limite le"} ${frenchDate(alert.dueOn)}`;
  const text = [
    "Délais officiels à surveiller — 3M TRAVEL AGENCY",
    "",
    ...(overdue.length ? [`DÉPASSÉS (${overdue.length}) :`, ...overdue.map((alert) => `  ${line(alert)}`), ""] : []),
    ...(soon.length ? [`PROCHES (${soon.length}) :`, ...soon.map((alert) => `  ${line(alert)}`), ""] : []),
    "Les candidats concernés ont reçu un rappel (espace client, et e-mail ou WhatsApp si leurs préférences le permettent).",
  ].join("\n");
  const list = (items: TeamDeadlineAlert[]) => `<ul style="margin:6px 0 14px;padding-left:18px">${items.map((alert) => `<li style="margin:3px 0">${escapeHtml(line(alert))}</li>`).join("")}</ul>`;
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;color:#0f172a;max-width:640px"><h2 style="margin:0 0 12px;font-size:18px">Délais officiels à surveiller</h2>${overdue.length ? `<p style="margin:0;font-weight:bold;color:#b91c1c">Dépassés (${overdue.length})</p>${list(overdue)}` : ""}${soon.length ? `<p style="margin:0;font-weight:bold;color:#c2410c">Proches (${soon.length})</p>${list(soon)}` : ""}<p style="font-size:13px;color:#475569">Les candidats concernés ont reçu un rappel (espace client, et e-mail ou WhatsApp si leurs préférences le permettent). Marquer une échéance comme faite : fiche 360, circuit de la procédure, bloc « Échéances ».</p><p style="font-size:12px;color:#64748b"><a href="${escapeHtml(adminUrl)}">Ouvrir l'administration</a></p></div>`;
  return { subject: oneLine(`Délais officiels : ${overdue.length} dépassé(s), ${soon.length} proche(s)`), html, text };
}

/** Compteurs par type pour le rapport hebdomadaire et le tableau de pilotage. */
export function countDeadlinesByKind(deadlines: Array<{ kind?: string | null; state: string }>): Array<{ kind: OfficialDeadlineKind; label: string; overdue: number; soon: number }> {
  return OFFICIAL_DEADLINE_KINDS.map((kind) => {
    const mine = deadlines.filter((deadline) => officialDeadlineDef(deadline.kind).kind === kind);
    return { kind, label: OFFICIAL_DEADLINES[kind].label, overdue: mine.filter((deadline) => deadline.state === "overdue").length, soon: mine.filter((deadline) => deadline.state === "soon").length };
  }).filter((row) => row.overdue + row.soon > 0);
}
