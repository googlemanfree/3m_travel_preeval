/**
 * Communication agence ↔ client : retard de réponse, silence de l'agence, point d'étape automatique.
 * Calculs purs : le service charge les données, ce module décide et rédige. Aucune promesse de résultat n'est écrite.
 */

import type { ClientLanguage } from "./clientCase";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

// ── Messages du client sans réponse ─────────────────────────────────────────
export const MESSAGE_LATE_HOURS = 24;
export const MESSAGE_CRITICAL_HOURS = 72;
export type WaitLevel = "ok" | "late" | "critical";

export function messageWait(lastCandidateMessageAt: Date | string, now: Date = new Date()): { hours: number; level: WaitLevel } {
  const hours = Math.max(0, (now.getTime() - new Date(lastCandidateMessageAt).getTime()) / HOUR);
  return { hours, level: hours >= MESSAGE_CRITICAL_HOURS ? "critical" : hours >= MESSAGE_LATE_HOURS ? "late" : "ok" };
}

export function formatWait(hours: number): string {
  if (hours < 1) return "moins d'une heure";
  if (hours < 48) return `${Math.floor(hours)} h`;
  return `${Math.floor(hours / 24)} jours`;
}

// ── Silence de l'agence ─────────────────────────────────────────────────────
/** Délai (en jours) après lequel un client sans nouvelle de l'agence doit en recevoir, selon l'étape de son dossier. */
export const SILENCE_TARGET_DAYS: Record<string, number> = { nouveau: 3, evaluation: 4, documents: 7, traitement: 10, soumis: 14 };

export function silenceState(input: { status: string | null | undefined; lastContactAt: Date | string | null; since: Date | string; now?: Date; /** Délai propre à la procédure (voir procedureStages) ; sinon celui de l'étape. */ targetDays?: number | null }): { days: number; target: number; over: number; overdue: boolean } | null {
  const target = input.targetDays ?? SILENCE_TARGET_DAYS[input.status ?? ""];
  if (!target) return null;
  const now = input.now ?? new Date();
  const reference = input.lastContactAt ?? input.since;
  const days = Math.max(0, Math.floor((now.getTime() - new Date(reference).getTime()) / DAY));
  return { days, target, over: Math.max(0, days - target), overdue: days >= target };
}

// ── Point d'étape automatique ───────────────────────────────────────────────
export const PROGRESS_UPDATE_EVERY_DAYS = 14;

export type ProgressUpdateInput = {
  /** Dossier actif (numéro 3M-…) et étape encore en cours (ni approuvé, ni refusé). */
  hasActiveDossier: boolean;
  status: string | null | undefined;
  lastProgressUpdateAt: Date | string | null;
  /** Dernier contact de l'agence vers le client (message du conseiller, notification, point d'étape). */
  lastAgencyContactAt: Date | string | null;
  optedOut: boolean;
};

export type ProgressUpdatePlan = { due: true } | { due: false; reason: "no_active_dossier" | "closed" | "opted_out" | "recent_progress_update" | "recent_contact" };

export function planProgressUpdate(input: ProgressUpdateInput, now: Date = new Date()): ProgressUpdatePlan {
  if (!input.hasActiveDossier) return { due: false, reason: "no_active_dossier" };
  if (!SILENCE_TARGET_DAYS[input.status ?? ""]) return { due: false, reason: "closed" };
  if (input.optedOut) return { due: false, reason: "opted_out" };
  const every = PROGRESS_UPDATE_EVERY_DAYS * DAY;
  if (input.lastProgressUpdateAt && now.getTime() - new Date(input.lastProgressUpdateAt).getTime() < every) return { due: false, reason: "recent_progress_update" };
  // Un client à qui l'agence a écrit récemment n'a pas besoin d'un point d'étape de plus.
  if (input.lastAgencyContactAt && now.getTime() - new Date(input.lastAgencyContactAt).getTime() < every / 2) return { due: false, reason: "recent_contact" };
  return { due: true };
}

export type ProgressUpdateMessage = { title: string; body: string; whatsapp: string };

export function buildProgressUpdate(input: {
  language: ClientLanguage;
  firstName: string;
  dossierRef: string;
  stageLabel: string;
  teamDoing: string | null;
  /** Ce que le client doit faire de son côté (déjà rédigé, vide si rien). */
  myTurn: string[];
  spaceUrl: string;
}): ProgressUpdateMessage {
  const en = input.language === "en";
  const hello = input.firstName.trim() ? (en ? `Hello ${input.firstName.trim()}` : `Bonjour ${input.firstName.trim()}`) : en ? "Hello" : "Bonjour";
  const ref = input.dossierRef ? (en ? ` (file ${input.dossierRef})` : ` (dossier ${input.dossierRef})`) : "";
  const title = en ? "Progress update on your file" : "Point d'étape sur votre dossier";
  const label = input.stageLabel.replace(/[.\s]+$/, "");
  const stage = en ? `Your file${ref} is at the stage: ${label}.` : `Votre dossier${ref} est à l'étape : ${label}.`;
  const team = input.teamDoing ? (en ? ` In progress on our side: ${input.teamDoing}.` : ` En cours chez nous : ${input.teamDoing}.`) : "";
  const turn = input.myTurn.length
    ? (en ? ` On your side: ${input.myTurn.join(" ")}` : ` De votre côté : ${input.myTurn.join(" ")}`)
    : en ? " Nothing is needed from you for now." : " Rien à faire de votre côté pour le moment.";
  const close = en
    ? " Processing times depend on the authorities; this update promises no outcome. Questions? Reply to this message, an adviser will answer."
    : " Les délais dépendent des autorités ; ce point d'étape ne promet aucun résultat. Une question ? Répondez à ce message, un conseiller vous répond.";
  const body = `${hello}, ${stage}${team}${turn}${close}`;
  return { title, body, whatsapp: `${body}\n\n${en ? "Your space" : "Votre espace"} : ${input.spaceUrl}\n\n3M TRAVEL AGENCY` };
}
