/**
 * Tableau du jour de l'équipe (administration) : les dossiers à traiter aujourd'hui, regroupés par pays puis par type de procédure,
 * les dossiers bloqués en tête.
 *
 * Rien n'est inventé : chaque ligne vient d'un signal déjà calculé ailleurs.
 *  - « Bloqué » : alerte de relance (pièces manquantes ou réponse d'université en attente, shared/followUpAlerts) ;
 *  - « En retard » / « Échéance » : délai indicatif de l'étape dépassé ou atteint (shared/processingDelay, repères internes) ;
 *  - « Sans responsable » : nouveau dossier ouvert qu'aucun conseiller n'a encore pris (shared/advisorWorkload) ;
 *  - « Client en attente » : le client a agi dans son espace et attend l'équipe (message sans réponse, pièce déposée à vérifier,
 *    précision demandée sur une pièce). Sens client → équipe, ajouté le 2026-12-14 : ces gestes ne faisaient remonter aucun dossier.
 * Un dossier sans aucun de ces signaux n'est pas « à traiter aujourd'hui » et n'apparaît pas.
 *
 * Le regroupement pays × procédure réutilise la lecture de la liste (shared/dossierClassification) : mêmes pays, mêmes types.
 * Calculs purs, sans base de données : testés dans server/tableauDuJour.test.ts.
 */
import { CLOSED_STAGES } from "./adminTracking";
import { countryKeyOf, procedureKindOfVisa, procedureKindShortLabel, PROCEDURE_KINDS } from "./dossierClassification";
import { formatDestinationLabel } from "./dossierStages";
import { FOLLOW_UP_KIND_LABELS, type FollowUpKind } from "./followUpAlerts";
import { processingDelay } from "./processingDelay";
import type { ProcedureKind } from "./procedureKind";

export const WORKBOARD_REASONS = ["blocked", "client", "late", "due", "unassigned"] as const;
export type WorkboardReason = (typeof WORKBOARD_REASONS)[number];

export const WORKBOARD_REASON_LABELS: Record<WorkboardReason, string> = {
  blocked: "Bloqué",
  client: "Client en attente",
  late: "En retard",
  due: "Échéance aujourd’hui ou demain",
  unassigned: "Nouveau, sans responsable",
};

/** Portée du tableau : mes dossiers, toute l'équipe, les dossiers sans responsable. */
export const WORKBOARD_SCOPES = ["mine", "all", "none"] as const;
export type WorkboardScope = (typeof WORKBOARD_SCOPES)[number];
export const WORKBOARD_SCOPE_LABELS: Record<WorkboardScope, string> = { mine: "Mes dossiers", all: "Toute l’équipe", none: "Sans responsable" };

type DateLike = Date | string | null | undefined;

export type WorkboardDossierInput = {
  /** Référence de la fiche 360 (« online_12 », « agency_4 »). */
  ref: string;
  reference: string;
  fullName: string;
  source: string;
  stage: string;
  statusLabel: string;
  destination: string | null | undefined;
  visaType: string | null | undefined;
  assignedTo?: string | null;
  lastMovementAt?: DateLike;
  createdAt?: DateLike;
  /** Prochaine action de la liste (shared/candidateListMeta.nextActionFor), reprise telle quelle. */
  nextActionLabel?: string | null;
  /** E-mail du dossier : relie les gestes du client (compte de l'espace client) au dossier. Comparé sans casse ni espaces. */
  email?: string | null;
};

/** Ce que le client a fait dans son espace et qui attend l'équipe (par e-mail de compte, en minuscules). */
export type WorkboardClientSignal = {
  email: string;
  /** Dernier message du fil écrit par le client, sans réponse du conseiller depuis. */
  unansweredSince?: DateLike;
  /** Pièces déposées par le client, pas encore vérifiées ni refusées. */
  pendingFiles?: number;
  /** Demandes de précision sur une pièce encore ouvertes. */
  pendingClarifications?: number;
};

const DAY_MS = 24 * 60 * 60 * 1000;

/** Phrase courte du signal client (« Message sans réponse depuis 2 j · 3 pièces à vérifier »), ou null s'il n'y a rien. */
export function describeClientSignal(signal: WorkboardClientSignal | undefined, now: Date): { detail: string; daysWaiting: number } | null {
  if (!signal) return null;
  const parts: string[] = [];
  let daysWaiting = 0;
  const since = signal.unansweredSince ? new Date(signal.unansweredSince) : null;
  if (since && !Number.isNaN(since.getTime())) {
    daysWaiting = Math.max(0, Math.floor((now.getTime() - since.getTime()) / DAY_MS));
    parts.push(daysWaiting === 0 ? "Message du client sans réponse (aujourd’hui)" : `Message du client sans réponse depuis ${daysWaiting} j`);
  }
  const files = Math.max(0, Math.trunc(signal.pendingFiles ?? 0));
  if (files) parts.push(files === 1 ? "1 pièce déposée à vérifier" : `${files} pièces déposées à vérifier`);
  const clarifications = Math.max(0, Math.trunc(signal.pendingClarifications ?? 0));
  if (clarifications) parts.push(clarifications === 1 ? "1 précision demandée sur une pièce" : `${clarifications} précisions demandées sur des pièces`);
  return parts.length ? { detail: parts.join(" · "), daysWaiting } : null;
}

export const normalizeWorkboardEmail = (value: string | null | undefined) => String(value ?? "").trim().toLowerCase();

/** Alerte de relance déjà calculée (shared/followUpAlerts) : seuls les champs utiles au tableau. */
export type WorkboardBlockInput = {
  ref: string;
  kind: FollowUpKind;
  idleDays: number;
  missingDocuments: string[];
  /** Pour une candidature études (fiche « account_… ») qui n'est pas dans la liste des dossiers. */
  fullName?: string;
  reference?: string;
  statusLabel?: string;
  institutionName?: string | null;
};

export type WorkboardItem = {
  ref: string;
  reference: string;
  fullName: string;
  countryKey: string;
  countryLabel: string;
  procedureKind: ProcedureKind;
  statusLabel: string;
  assignedTo: string | null;
  /** Raisons, la plus urgente d'abord. */
  reasons: WorkboardReason[];
  /** Phrase courte qui dit pourquoi le dossier est là (« Pièces manquantes depuis 9 j », « En retard de 3 j »…). */
  detail: string;
  missingDocuments: string[];
  daysIdle: number;
  nextActionLabel: string | null;
};

export type WorkboardGroup = {
  key: string;
  countryKey: string;
  countryLabel: string;
  procedureKind: ProcedureKind;
  procedureLabel: string;
  counts: Record<WorkboardReason, number>;
  items: WorkboardItem[];
};

export type Workboard = {
  groups: WorkboardGroup[];
  totals: Record<WorkboardReason, number> & { items: number };
};

const zeroCounts = (): Record<WorkboardReason, number> => ({ blocked: 0, client: 0, late: 0, due: 0, unassigned: 0 });
const rank = (reason: WorkboardReason) => WORKBOARD_REASONS.indexOf(reason);

function countryLabelOf(destination: string | null | undefined): string {
  const raw = String(destination ?? "").trim();
  return countryKeyOf(raw) === "non-precisee" ? "Non spécifiée" : formatDestinationLabel(raw);
}

/** Filtre de portée : « mine » = le conseiller connecté, « none » = dossiers sans responsable, « all » = tout. */
export function inWorkboardScope(assignedTo: string | null | undefined, scope: WorkboardScope, me: string | null | undefined): boolean {
  const owner = String(assignedTo ?? "").trim().toLowerCase();
  if (scope === "all") return true;
  if (scope === "none") return !owner;
  const self = String(me ?? "").trim().toLowerCase();
  return Boolean(self) && owner === self;
}

export function buildDailyWorkboard(input: { now: Date; dossiers: WorkboardDossierInput[]; blocks: WorkboardBlockInput[]; clientSignals?: WorkboardClientSignal[]; scope?: WorkboardScope; me?: string | null }): Workboard {
  const scope = input.scope ?? "all";
  const signalsByEmail = new Map<string, WorkboardClientSignal>();
  for (const signal of input.clientSignals ?? []) {
    const email = normalizeWorkboardEmail(signal.email);
    if (email) signalsByEmail.set(email, signal);
  }
  const blocksByRef = new Map<string, WorkboardBlockInput[]>();
  for (const block of input.blocks) blocksByRef.set(block.ref, [...(blocksByRef.get(block.ref) ?? []), block]);
  const items: WorkboardItem[] = [];
  const seen = new Set<string>();

  for (const dossier of input.dossiers) {
    if (dossier.source !== "web" && dossier.source !== "agence") continue;
    if ((CLOSED_STAGES as readonly string[]).includes(dossier.stage)) continue;
    seen.add(dossier.ref);
    const owner = dossier.assignedTo?.trim().toLowerCase() || null;
    if (!inWorkboardScope(owner, scope, input.me)) continue;
    const reasons: WorkboardReason[] = [];
    const details: string[] = [];
    const blocks = blocksByRef.get(dossier.ref) ?? [];
    let daysIdle = 0;
    if (blocks.length) {
      reasons.push("blocked");
      for (const block of blocks) {
        details.push(`${FOLLOW_UP_KIND_LABELS[block.kind]} depuis ${block.idleDays} j`);
        daysIdle = Math.max(daysIdle, block.idleDays);
      }
    }
    const clientSignal = describeClientSignal(dossier.email ? signalsByEmail.get(normalizeWorkboardEmail(dossier.email)) : undefined, input.now);
    if (clientSignal) {
      reasons.push("client");
      details.push(clientSignal.detail);
      daysIdle = Math.max(daysIdle, clientSignal.daysWaiting);
    }
    const delay = processingDelay({ stage: dossier.stage, source: dossier.source, lastMovementAt: dossier.lastMovementAt ?? dossier.createdAt, now: input.now });
    daysIdle = Math.max(daysIdle, delay.daysIn);
    if (delay.tone === "late") { reasons.push("late"); details.push(delay.label); }
    else if (delay.tone === "soon") { reasons.push("due"); details.push(delay.label); }
    if (!owner && dossier.stage === "nouveau") { reasons.push("unassigned"); details.push("Aucun conseiller responsable"); }
    if (!reasons.length) continue;
    items.push({
      ref: dossier.ref, reference: dossier.reference, fullName: dossier.fullName,
      countryKey: countryKeyOf(dossier.destination), countryLabel: countryLabelOf(dossier.destination), procedureKind: procedureKindOfVisa(dossier.visaType),
      statusLabel: dossier.statusLabel, assignedTo: owner, reasons, detail: details.join(" · "),
      missingDocuments: Array.from(new Set(blocks.flatMap((block) => block.missingDocuments))), daysIdle, nextActionLabel: dossier.nextActionLabel ?? null,
    });
  }

  // Candidatures études en attente de l'établissement : fiche « account_… », absente de la liste des dossiers. Sans responsable.
  for (const [ref, allBlocks] of Array.from(blocksByRef)) {
    const blocks = allBlocks.filter((block) => block.kind === "university_pending");
    if (!blocks.length || seen.has(ref) || !inWorkboardScope(null, scope, input.me)) continue;
    const first = blocks[0];
    items.push({
      ref, reference: first.reference ?? ref, fullName: first.fullName ?? "Candidat", countryKey: "non-precisee", countryLabel: "Non spécifiée", procedureKind: "etudes",
      statusLabel: first.statusLabel ?? "", assignedTo: null, reasons: ["blocked"],
      detail: blocks.map((block) => `${FOLLOW_UP_KIND_LABELS[block.kind]} depuis ${block.idleDays} j${block.institutionName ? ` (${block.institutionName})` : ""}`).join(" · "),
      missingDocuments: [], daysIdle: Math.max(...blocks.map((block) => block.idleDays)), nextActionLabel: null,
    });
  }

  const groups = new Map<string, WorkboardGroup>();
  const totals = { ...zeroCounts(), items: items.length };
  for (const item of items) {
    const key = `${item.countryKey}|${item.procedureKind}`;
    const group = groups.get(key) ?? { key, countryKey: item.countryKey, countryLabel: item.countryLabel, procedureKind: item.procedureKind, procedureLabel: procedureKindShortLabel(item.procedureKind), counts: zeroCounts(), items: [] };
    group.items.push(item);
    // un dossier compte une fois, sous sa raison la plus urgente
    group.counts[item.reasons[0]] += 1;
    totals[item.reasons[0]] += 1;
    groups.set(key, group);
  }
  const sortedGroups = Array.from(groups.values());
  for (const group of sortedGroups) {
    group.items.sort((a, b) => rank(a.reasons[0]) - rank(b.reasons[0]) || b.daysIdle - a.daysIdle || a.fullName.localeCompare(b.fullName, "fr"));
  }
  sortedGroups.sort((a, b) =>
    b.counts.blocked - a.counts.blocked || b.counts.client - a.counts.client || b.counts.late - a.counts.late || b.counts.due - a.counts.due || b.items.length - a.items.length
    || (a.countryKey === "non-precisee" ? 1 : 0) - (b.countryKey === "non-precisee" ? 1 : 0)
    || a.countryLabel.localeCompare(b.countryLabel, "fr") || PROCEDURE_KINDS.indexOf(a.procedureKind) - PROCEDURE_KINDS.indexOf(b.procedureKind));
  return { groups: sortedGroups, totals };
}
