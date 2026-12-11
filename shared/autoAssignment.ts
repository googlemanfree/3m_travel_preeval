/**
 * Affectation automatique des dossiers aux conseillers, selon le pays et le type de procédure, en tenant compte de la charge.
 *
 * Règles de sécurité (verrouillées par server/affectationAutomatique.test.ts) :
 *  - seul un dossier SANS responsable peut recevoir une proposition : un dossier déjà confié n'est jamais réaffecté ;
 *  - l'affectation reste modifiable à la main (fiche 360 : « M'assigner » / réassigner), comme avant ;
 *  - un conseiller n'est proposé que s'il a une règle active qui couvre le pays et la procédure du dossier ;
 *  - à règle égale, le conseiller le moins chargé (dossiers ouverts) est choisi ; une capacité maximale peut être fixée.
 *
 * Le pays et la procédure sont lus comme dans la liste (shared/dossierClassification). Calcul pur, sans base de données.
 */
import { CLOSED_STAGES } from "./adminTracking";
import { countryKeyOf, procedureKindOfVisa, procedureKindShortLabel, PROCEDURE_KINDS } from "./dossierClassification";
import { formatDestinationLabel } from "./dossierStages";
import type { ProcedureKind } from "./procedureKind";

export type AssignmentRule = {
  adminEmail: string;
  adminName: string;
  /** Pays couverts, tels que saisis (comparés sans casse ni accents, voir countryKeyOf). Vide = tous les pays. */
  countries: string[];
  /** Types de procédure. Vide = toutes les procédures. */
  procedures: ProcedureKind[];
  /** Nombre maximal de dossiers ouverts confiés ; null = sans limite. */
  maxOpen: number | null;
  active: boolean;
};

export type AssignmentDossier = {
  ref: string;
  reference: string;
  fullName: string;
  source: string;
  stage: string;
  destination: string | null | undefined;
  visaType: string | null | undefined;
  assignedTo?: string | null;
  createdAt?: Date | string | null;
};

export type AssignmentProposal = {
  ref: string;
  reference: string;
  fullName: string;
  countryLabel: string;
  procedureKind: ProcedureKind;
  procedureLabel: string;
  advisorEmail: string;
  advisorName: string;
  /** Charge du conseiller avant cette affectation. */
  loadBefore: number;
  reason: string;
};

export type AssignmentUnmatched = { ref: string; reference: string; fullName: string; countryLabel: string; procedureLabel: string; reason: string };

export type AssignmentPlan = {
  proposals: AssignmentProposal[];
  unmatched: AssignmentUnmatched[];
  /** Dossiers ouverts qui ont déjà un responsable : laissés tels quels. */
  alreadyAssigned: number;
  /** Charge par conseiller après application des propositions. */
  loadAfter: Record<string, number>;
};

const MAX_CAPACITY = 500;

/** Nettoie une règle saisie (pays en clés, procédures connues, capacité bornée). */
export function normalizeAssignmentRule(rule: { countries?: unknown; procedures?: unknown; maxOpen?: unknown }): { countries: string[]; procedures: ProcedureKind[]; maxOpen: number | null } {
  const list = (value: unknown) => (Array.isArray(value) ? value : typeof value === "string" ? value.split(/[,;\n]/) : []).map((entry) => String(entry ?? "").trim()).filter(Boolean);
  const byKey = new Map<string, string>();
  for (const country of list(rule.countries)) {
    const key = countryKeyOf(country);
    if (key !== "non-precisee" && !byKey.has(key)) byKey.set(key, formatDestinationLabel(country.slice(0, 120)));
  }
  const countries = Array.from(byKey.values()).sort((a, b) => a.localeCompare(b, "fr"));
  const procedures = PROCEDURE_KINDS.filter((kind) => list(rule.procedures).includes(kind));
  const max = Number(rule.maxOpen);
  return { countries, procedures, maxOpen: rule.maxOpen === null || rule.maxOpen === undefined || rule.maxOpen === "" || !Number.isFinite(max) || max <= 0 ? null : Math.min(MAX_CAPACITY, Math.floor(max)) };
}

/** Un dossier ouvert (en ligne ou agence, non décidé) : même périmètre que la charge par conseiller. */
export function isOpenDossier(dossier: Pick<AssignmentDossier, "source" | "stage">): boolean {
  return (dossier.source === "web" || dossier.source === "agence") && !(CLOSED_STAGES as readonly string[]).includes(dossier.stage);
}

/** Précision de la règle pour ce dossier : 3 = pays et procédure nommés, 2 = pays seul, 1 = procédure seule, 0 = générale, -1 = ne couvre pas. */
export function ruleSpecificity(rule: Pick<AssignmentRule, "countries" | "procedures" | "active">, countryKey: string, kind: ProcedureKind): number {
  if (!rule.active) return -1;
  if (rule.countries.length && !rule.countries.some((country) => countryKeyOf(country) === countryKey)) return -1;
  if (rule.procedures.length && !rule.procedures.includes(kind)) return -1;
  return (rule.countries.length ? 2 : 0) + (rule.procedures.length ? 1 : 0);
}

/** Charge actuelle (dossiers ouverts confiés) par adresse de conseiller. */
export function currentAdvisorLoad(dossiers: AssignmentDossier[]): Record<string, number> {
  const load: Record<string, number> = {};
  for (const dossier of dossiers) {
    const owner = dossier.assignedTo?.trim().toLowerCase();
    if (!owner || !isOpenDossier(dossier)) continue;
    load[owner] = (load[owner] ?? 0) + 1;
  }
  return load;
}

export function planAutoAssignment(input: { dossiers: AssignmentDossier[]; rules: AssignmentRule[]; onlyRefs?: string[] }): AssignmentPlan {
  const rules = input.rules.filter((rule) => rule.active && rule.adminEmail.trim()).map((rule) => ({ ...rule, adminEmail: rule.adminEmail.trim().toLowerCase() }));
  const load = currentAdvisorLoad(input.dossiers);
  for (const rule of rules) load[rule.adminEmail] = load[rule.adminEmail] ?? 0;
  const only = input.onlyRefs ? new Set(input.onlyRefs) : null;
  const proposals: AssignmentProposal[] = [];
  const unmatched: AssignmentUnmatched[] = [];
  let alreadyAssigned = 0;

  // le plus ancien d'abord : il attend depuis plus longtemps
  const queue = input.dossiers.filter(isOpenDossier).sort((a, b) => new Date(a.createdAt ?? 0).getTime() - new Date(b.createdAt ?? 0).getTime() || a.ref.localeCompare(b.ref));
  for (const dossier of queue) {
    if (dossier.assignedTo?.trim()) { alreadyAssigned += 1; continue; }
    if (only && !only.has(dossier.ref)) continue;
    const countryKey = countryKeyOf(dossier.destination);
    const kind = procedureKindOfVisa(dossier.visaType);
    const rawCountry = String(dossier.destination ?? "").trim();
    const countryLabel = countryKey === "non-precisee" ? "Non spécifiée" : formatDestinationLabel(rawCountry);
    const procedureLabel = procedureKindShortLabel(kind);
    const covering = rules.map((rule) => ({ rule, specificity: ruleSpecificity(rule, countryKey, kind) })).filter((entry) => entry.specificity >= 0);
    const base = { ref: dossier.ref, reference: dossier.reference, fullName: dossier.fullName, countryLabel, procedureLabel };
    if (!covering.length) { unmatched.push({ ...base, reason: `Aucun conseiller ne couvre ${countryLabel} · ${procedureLabel}` }); continue; }
    const available = covering.filter((entry) => entry.rule.maxOpen === null || (load[entry.rule.adminEmail] ?? 0) < entry.rule.maxOpen);
    if (!available.length) { unmatched.push({ ...base, reason: `Conseillers de ${countryLabel} · ${procedureLabel} à pleine charge` }); continue; }
    available.sort((a, b) => b.specificity - a.specificity || (load[a.rule.adminEmail] ?? 0) - (load[b.rule.adminEmail] ?? 0) || a.rule.adminEmail.localeCompare(b.rule.adminEmail));
    const chosen = available[0].rule;
    const loadBefore = load[chosen.adminEmail] ?? 0;
    load[chosen.adminEmail] = loadBefore + 1;
    const scope = [chosen.countries.length ? countryLabel : null, chosen.procedures.length ? procedureLabel : null].filter(Boolean).join(" · ") || "tous pays et procédures";
    proposals.push({ ...base, procedureKind: kind, advisorEmail: chosen.adminEmail, advisorName: chosen.adminName || chosen.adminEmail, loadBefore, reason: `Couvre ${scope} · ${loadBefore} dossier(s) ouvert(s) avant` });
  }
  return { proposals, unmatched, alreadyAssigned, loadAfter: load };
}
