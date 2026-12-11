/**
 * Échéance du solde des frais d'ouverture et relances automatiques (calculs purs, sans base de données).
 *
 * Règles :
 * - aucune relance automatique tant qu'un agent n'a pas fixé une date d'échéance (jamais déduite) ;
 * - quatre étapes au plus par échéance : J-3, jour J, J+7, J+14 ; au-delà, l'équipe reprend la main (alerte, plus de relance) ;
 * - une étape n'est envoyée qu'une fois pour une même date ; changer la date relance un nouveau cycle ;
 * - rien n'est envoyé si le dossier est soldé, sans total convenu, ou si l'agent a coupé les relances automatiques.
 */

export const BALANCE_REMINDER_STEPS = [
  { step: "j-3", offset: -3, label: "3 jours avant l'échéance" },
  { step: "j0", offset: 0, label: "Jour de l'échéance" },
  { step: "j+7", offset: 7, label: "7 jours de retard" },
  { step: "j+14", offset: 14, label: "14 jours de retard" },
] as const;
export type BalanceReminderStep = (typeof BALANCE_REMINDER_STEPS)[number]["step"];

/** Au-delà de ce retard, plus aucune relance automatique : une échéance oubliée ne déclenche pas un rappel tardif. */
export const BALANCE_REMINDER_MAX_LATE_DAYS = 30;
/** Une échéance se fixe au plus deux ans à l'avance (protège d'une erreur de saisie d'année). */
export const BALANCE_DUE_MAX_DAYS_AHEAD = 730;

export type BalanceReminderRecord = { step: BalanceReminderStep | "manual"; at: string; dueDate: string | null; by: string };

const YMD = /^\d{4}-\d{2}-\d{2}$/;

export function isYmd(value: string | null | undefined): value is string {
  if (!value || !YMD.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** Date du jour à Yaoundé (AAAA-MM-JJ) : les échéances sont des jours calendaires locaux. */
export function doualaToday(now: Date = new Date()): string {
  return now.toLocaleDateString("en-CA", { timeZone: "Africa/Douala" });
}

/** Nombre de jours de `from` à `to` (positif si `to` est après). */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/** Contrôle d'une date d'échéance saisie par un agent. null = date valide (ou retirée). */
export function dueDateError(dueDate: string | null, today: string): string | null {
  if (dueDate == null) return null;
  if (!isYmd(dueDate)) return "La date d'échéance est invalide.";
  if (daysBetween(today, dueDate) < 0) return "La date d'échéance ne peut pas être dans le passé.";
  if (daysBetween(today, dueDate) > BALANCE_DUE_MAX_DAYS_AHEAD) return "La date d'échéance est trop lointaine : vérifiez l'année.";
  return null;
}

export function formatDueDate(dueDate: string): string {
  return new Date(`${dueDate}T12:00:00Z`).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

export type BalanceDueState = "none" | "upcoming" | "due_today" | "overdue";

export function balanceDueState(input: { dueDate: string | null | undefined; balance: number; today: string }): { state: BalanceDueState; days: number } {
  if (!isYmd(input.dueDate) || input.balance <= 0) return { state: "none", days: 0 };
  const days = daysBetween(input.today, input.dueDate);
  if (days > 0) return { state: "upcoming", days };
  if (days === 0) return { state: "due_today", days: 0 };
  return { state: "overdue", days: -days };
}

/** Phrase d'échéance (e-mail, espace client, fiche d'archive). Vide si aucune échéance ou rien n'est dû. */
export function balanceDueSentence(input: { dueDate: string | null | undefined; balance: number; today: string }): string {
  const { state, days } = balanceDueState(input);
  if (state === "none") return "";
  const date = formatDueDate(input.dueDate as string);
  if (state === "upcoming") return `Échéance du solde : ${date}.`;
  if (state === "due_today") return `Échéance du solde : aujourd'hui (${date}).`;
  return `Échéance du solde dépassée depuis ${days} jour${days > 1 ? "s" : ""} (${date}).`;
}

export type BalanceReminderPlanInput = {
  status: "no_target" | "advance" | "settled" | "overpaid";
  balance: number;
  dueDate: string | null | undefined;
  autoReminders: boolean | null | undefined;
  sent: ReadonlyArray<Pick<BalanceReminderRecord, "step" | "dueDate">>;
  today: string;
};

/** Étape à envoyer aujourd'hui, ou null. Une seule étape par passage : la plus récente atteinte, si elle n'a pas déjà été envoyée. */
export function planBalanceReminder(input: BalanceReminderPlanInput): { step: BalanceReminderStep; daysFromDue: number } | null {
  if (input.status !== "advance" || input.balance <= 0) return null;
  if (input.autoReminders === false || !isYmd(input.dueDate)) return null;
  const daysFromDue = daysBetween(input.dueDate, input.today);
  if (daysFromDue > BALANCE_REMINDER_MAX_LATE_DAYS) return null;
  const reached = BALANCE_REMINDER_STEPS.filter((item) => item.offset <= daysFromDue);
  const current = reached[reached.length - 1];
  if (!current) return null;
  const already = input.sent.some((record) => record.step === current.step && record.dueDate === input.dueDate);
  return already ? null : { step: current.step, daysFromDue };
}

export function balanceReminderSubject(step: BalanceReminderStep | "manual", dossierNumber: string): string {
  if (step === "j-3") return `Échéance de votre solde dans 3 jours — Dossier ${dossierNumber}`;
  if (step === "j0") return `Échéance de votre solde aujourd'hui — Dossier ${dossierNumber}`;
  if (step === "j+7" || step === "j+14") return `Solde en attente de règlement — Dossier ${dossierNumber}`;
  return `Solde de vos frais d'ouverture — Dossier ${dossierNumber}`;
}

export const balanceReminderStepLabel = (step: BalanceReminderStep | "manual"): string =>
  step === "manual" ? "Rappel manuel" : BALANCE_REMINDER_STEPS.find((item) => item.step === step)?.label ?? step;
