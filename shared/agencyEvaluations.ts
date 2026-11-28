/**
 * Évaluations réalisées PAR L'AGENCE pour le candidat, selon le pays et la procédure (équivalence du diplôme en Belgique, évaluation des
 * diplômes — WES ou autre organisme désigné — au Canada…). Ce ne sont pas des pièces que le candidat dépose : il fournit ses diplômes et relevés,
 * l'agence fait la démarche, puis téléverse le résultat et l'envoie dans l'espace du candidat.
 *
 * Les organismes cités reprennent les repères déjà enregistrés par pays (profils des formulaires d'évaluation) : ils sont indicatifs et à confirmer
 * sur la source officielle avant toute démarche, jamais présentés comme une règle consulaire.
 */

import { resolveProcedureKind, type ProcedureKind } from "./procedureKind";

export type AgencyEvaluationLevel = "required" | "conditional" | "optional";

export type AgencyEvaluationDef = {
  key: string;
  /** Nom de l'évaluation, tel que le candidat le voit. */
  label: string;
  /** Qui la délivre (indicatif). */
  body: string;
  level: AgencyEvaluationLevel;
  /** Pourquoi / quand elle s'applique. */
  condition: string;
  /** Pièces que le candidat doit fournir pour que l'agence puisse la faire. */
  inputs: string[];
  /** Intitulé du document remis au candidat. */
  resultLabel: string;
};

type Rule = { country: string; kinds: ProcedureKind[]; def: AgencyEvaluationDef };

const fold = (value: string | null | undefined) => (value ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const DIPLOMA_INPUTS = ["Diplômes", "Relevés de notes"];

const RULES: Rule[] = [
  { country: "canada", kinds: ["residence"], def: { key: "diploma_assessment", label: "Évaluation des diplômes (EDE / ECA)", body: "Rapport d'un organisme désigné par IRCC (WES, IQAS, ICES, CES…)", level: "required", condition: "Nécessaire pour faire reconnaître les diplômes obtenus hors du Canada dans l'Entrée express.", inputs: DIPLOMA_INPUTS, resultLabel: "Rapport d'évaluation des diplômes (EDE / ECA)" } },
  { country: "canada", kinds: ["travail"], def: { key: "diploma_assessment", label: "Évaluation des diplômes (EDE / ECA)", body: "Rapport d'un organisme désigné par IRCC (WES, IQAS, ICES, CES…)", level: "conditional", condition: "Selon la voie choisie (Entrée express) ou si l'employeur ou la province l'exige.", inputs: DIPLOMA_INPUTS, resultLabel: "Rapport d'évaluation des diplômes (EDE / ECA)" } },
  { country: "belgique", kinds: ["etudes"], def: { key: "diploma_equivalence", label: "Équivalence du diplôme", body: "Reconnaissance par la Communauté compétente (française, flamande ou germanophone) selon l'établissement visé", level: "required", condition: "Nécessaire pour s'inscrire avec un diplôme obtenu hors de Belgique.", inputs: DIPLOMA_INPUTS, resultLabel: "Décision d'équivalence du diplôme" } },
  { country: "belgique", kinds: ["travail", "residence"], def: { key: "diploma_equivalence", label: "Équivalence du diplôme", body: "NARIC Belgique / équivalence selon la Communauté", level: "conditional", condition: "Métier réglementé, ou exigée par l'employeur ou l'administration.", inputs: DIPLOMA_INPUTS, resultLabel: "Décision d'équivalence du diplôme" } },
  { country: "france", kinds: ["travail", "residence"], def: { key: "comparability", label: "Attestation de comparabilité du diplôme", body: "ENIC-NARIC France", level: "conditional", condition: "Reconnaissance professionnelle si le métier est réglementé, ou si l'employeur la demande.", inputs: DIPLOMA_INPUTS, resultLabel: "Attestation de comparabilité (ENIC-NARIC)" } },
  { country: "france", kinds: ["etudes"], def: { key: "comparability", label: "Attestation de comparabilité du diplôme", body: "ENIC-NARIC France", level: "optional", condition: "Utile si l'établissement la demande.", inputs: DIPLOMA_INPUTS, resultLabel: "Attestation de comparabilité (ENIC-NARIC)" } },
  { country: "royaume-uni", kinds: ["travail", "etudes"], def: { key: "uk_enic", label: "Équivalence UK ENIC", body: "UK ENIC (anciennement UK NARIC)", level: "conditional", condition: "Si l'employeur, l'établissement ou l'autorité la demande.", inputs: DIPLOMA_INPUTS, resultLabel: "Équivalence UK ENIC" } },
  { country: "etats-unis", kinds: ["travail", "etudes"], def: { key: "credential_evaluation", label: "Évaluation des diplômes", body: "WES, ECE ou autre membre NACES", level: "conditional", condition: "Si l'employeur ou l'école l'exige.", inputs: DIPLOMA_INPUTS, resultLabel: "Rapport d'évaluation des diplômes" } },
  { country: "suisse", kinds: ["travail", "etudes", "residence"], def: { key: "swiss_recognition", label: "Reconnaissance du diplôme", body: "Swiss ENIC / autorités cantonales", level: "conditional", condition: "Selon le métier (réglementé) ou l'établissement.", inputs: DIPLOMA_INPUTS, resultLabel: "Reconnaissance du diplôme (Swiss ENIC)" } },
  { country: "portugal", kinds: ["travail", "etudes", "residence"], def: { key: "pt_recognition", label: "Reconnaissance des habilitations", body: "DGES / NARIC Portugal", level: "conditional", condition: "Selon l'établissement ou le métier.", inputs: DIPLOMA_INPUTS, resultLabel: "Reconnaissance des habilitations (DGES)" } },
  { country: "australie", kinds: ["travail", "residence"], def: { key: "skills_assessment", label: "Évaluation des compétences (skills assessment)", body: "Autorité métier désignée / AEI-NOOSR selon le cas", level: "conditional", condition: "Exigée pour de nombreux visas qualifiés selon le métier.", inputs: [...DIPLOMA_INPUTS, "Preuves d'expérience"], resultLabel: "Résultat de l'évaluation des compétences" } },
  { country: "nouvelle-zelande", kinds: ["travail", "etudes", "residence"], def: { key: "nzqa", label: "Évaluation NZQA des diplômes", body: "NZQA", level: "conditional", condition: "Si elle est exigée pour le visa ou l'établissement.", inputs: DIPLOMA_INPUTS, resultLabel: "Évaluation NZQA" } },
];

const COUNTRY_ALIASES: Record<string, RegExp> = {
  canada: /canada|quebec/, belgique: /belgique|belgium|belgie/, france: /^france$|^france\b/, "royaume-uni": /royaume.?uni|united kingdom|^uk$|angleterre|great britain/,
  "etats-unis": /etats.?unis|united states|^usa$|^us$/, suisse: /suisse|switzerland/, portugal: /portugal/, australie: /australi/, "nouvelle-zelande": /nouvelle.?zelande|new zealand/,
};

export function countryKeyForEvaluations(destination: string | null | undefined): string | null {
  const text = fold(destination).trim();
  if (!text) return null;
  for (const [key, pattern] of Object.entries(COUNTRY_ALIASES)) if (pattern.test(text)) return key;
  return null;
}

/** Évaluations que l'agence doit (ou peut) réaliser pour ce pays et cette procédure. */
export function agencyEvaluationsFor(destination: string | null | undefined, procedureLabel: string | null | undefined): AgencyEvaluationDef[] {
  const country = countryKeyForEvaluations(destination);
  const kind = resolveProcedureKind(procedureLabel);
  if (!country || kind === "autre") return [];
  return RULES.filter((rule) => rule.country === country && rule.kinds.includes(kind)).map((rule) => rule.def);
}

export type DeliverableStatus = "pending" | "in_progress" | "delivered" | "not_applicable";
export type DeliverableRecord = {
  status: DeliverableStatus;
  startedAt?: string | null; startedBy?: string | null;
  deliveredAt?: string | null; deliveredBy?: string | null;
  reference?: string | null; note?: string | null;
  fileId?: number | null; fileName?: string | null;
  naReason?: string | null;
};
export type DeliverablesState = { items: Record<string, DeliverableRecord> };

export const EMPTY_DELIVERABLES: DeliverablesState = { items: {} };

/** Un livrable « obligatoire » encore non remis bloque l'avancement du dossier ; un non applicable (motivé) ou livré ne le bloque plus. */
export function pendingRequiredEvaluations(defs: AgencyEvaluationDef[], state: DeliverablesState): AgencyEvaluationDef[] {
  return defs.filter((def) => def.level === "required" && !["delivered", "not_applicable"].includes(state.items[def.key]?.status ?? "pending"));
}

export type DeliverableView = AgencyEvaluationDef & { status: DeliverableStatus; record: DeliverableRecord; visibleToCandidate: boolean };

export function buildDeliverableViews(defs: AgencyEvaluationDef[], state: DeliverablesState): DeliverableView[] {
  return defs.map((def) => {
    const record = state.items[def.key] ?? { status: "pending" as const };
    // Obligatoire : toujours annoncé au candidat. Conditionnelle ou facultative : visible seulement quand l'agence s'en occupe.
    const visibleToCandidate = record.status !== "not_applicable" && (def.level === "required" || record.status === "in_progress" || record.status === "delivered");
    return { ...def, status: record.status, record, visibleToCandidate };
  });
}
