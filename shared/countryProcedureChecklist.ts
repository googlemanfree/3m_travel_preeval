/**
 * Checklist documentaire unifiée : pays + procédure (catalogue d’évaluation,
 * procédures 107 et pièces du parcours journey). Utilisée par l’admin 360°
 * et le moteur de création de checklist.
 */

import { agencyEvaluationsFor } from "./agencyEvaluations";
import { gridBaseLines, gridLinesFor } from "./countryDocumentGrids";
import { getEnrichedCandidateJourney } from "./candidateJourneyCatalog";
import { keywordGroupIndex, programChecklistLines, sameCorePiece } from "./dynamicForm/clientPlan";
import { MAX_CHECKLIST_DOCUMENTS, capDocumentList } from "./documentLimits";

export type ChecklistDocumentLine = {
  documentType: string;
  comment: string;
  source: "country" | "procedure" | "journey" | "custom" | "program";
};

export type ChecklistDocumentMatch = {
  documentType?: string | null;
  documentName?: string | null;
  verificationStatus?: string | null;
  status?: string | null;
};

export type ChecklistProgressSnapshot = {
  label: string;
  destination: string;
  procedure: string;
  total: number;
  missing: number;
  received: number;
  verified: number;
  replace: number;
  percent: number;
  lines: Array<{
    documentType: string;
    comment: string;
    source: ChecklistDocumentLine["source"];
    state: "missing" | "received" | "verified" | "replace";
  }>;
};

const fold = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const COUNTRY_BASE: Record<string, ChecklistDocumentLine[]> = {
  canada: [
    { documentType: "Passeport valide", comment: "Passeport en cours de validité pour toute la durée prévue du séjour (guide IRCC / PDF Canada).", source: "country" },
    { documentType: "Photo d’identité", comment: "Photo récente conforme aux exigences du portail IRCC.", source: "country" },
    { documentType: "Justificatifs de ressources", comment: "Relevés ou preuves de fonds adaptés au projet (travail, études ou visite).", source: "country" },
    { documentType: "Certificat médical / biométrie", comment: "À fournir uniquement lorsque IRCC le demande pour le type de demande.", source: "country" },
  ],
  luxembourg: [
    { documentType: "Passeport valide", comment: "Passeport valide pour la durée du séjour et des démarches.", source: "country" },
    { documentType: "Acte de naissance", comment: "Acte d’état civil exploitable, traduit si exigé.", source: "country" },
    { documentType: "Casier judiciaire", comment: "Extrait récent lorsque la procédure le demande.", source: "country" },
  ],
  france: [
    { documentType: "Passeport valide", comment: "Passeport valide couvrant le séjour et les délais consulaires.", source: "country" },
    { documentType: "Photo d’identité", comment: "Photo aux normes France-Visas / consulat compétent.", source: "country" },
    { documentType: "Justificatifs de ressources", comment: "Preuves de moyens adaptés au motif (visite, études ou travail).", source: "country" },
  ],
  italie: [
    { documentType: "Passeport valide", comment: "Passeport valide pour la durée du séjour en Italie.", source: "country" },
    { documentType: "Photo d’identité", comment: "Photo récente conforme aux exigences consulaires italiennes.", source: "country" },
    { documentType: "Assurance voyage", comment: "Couverture médicale Schengen lorsque exigée.", source: "country" },
  ],
  australie: [
    { documentType: "Passeport valide", comment: "Passeport valide pour toute la durée du séjour en Australie.", source: "country" },
    { documentType: "Photo d’identité", comment: "Photo conforme au portail Home Affairs / ImmiAccount.", source: "country" },
    { documentType: "Justificatifs de ressources", comment: "Preuves de fonds et confiance du voyageur selon le stream.", source: "country" },
  ],
  allemagne: [
    { documentType: "Passeport valide", comment: "Passeport valide pour le séjour et les démarches allemandes.", source: "country" },
    { documentType: "Photo d’identité", comment: "Photo biométrique aux normes allemandes.", source: "country" },
    { documentType: "Justificatifs de ressources", comment: "Preuves de financement ou de contrat selon la procédure.", source: "country" },
  ],
  belgique: [
    { documentType: "Passeport valide", comment: "Passeport valide pour le séjour en Belgique.", source: "country" },
    { documentType: "Photo d’identité", comment: "Photo conforme aux exigences de l’Office des étrangers.", source: "country" },
    { documentType: "Justificatifs de ressources", comment: "Preuves de moyens adaptés au motif de séjour.", source: "country" },
  ],
  default: [
    { documentType: "Passeport valide", comment: "Passeport en cours de validité.", source: "country" },
    { documentType: "Photo d’identité", comment: "Photo récente aux normes du pays de destination.", source: "country" },
    { documentType: "Justificatif de domicile", comment: "Adresse actuelle du candidat.", source: "country" },
  ],
};

const PROCEDURE_EXTRA: Record<string, { label: string; documents: ChecklistDocumentLine[] }> = {
  work_permit: {
    label: "Travail / permis de travail",
    documents: [
      { documentType: "CV actualisé", comment: "CV lisible, daté et cohérent avec le projet.", source: "procedure" },
      { documentType: "Diplômes et attestations", comment: "Diplômes et preuves d’expérience utiles au métier visé.", source: "procedure" },
      { documentType: "Offre ou projet d’emploi", comment: "Offre, lettre d’intention ou projet professionnel documenté.", source: "procedure" },
    ],
  },
  study_permit: {
    label: "Études / permis d’études",
    documents: [
      { documentType: "Lettre d’admission", comment: "Admission ou pré-admission de l’établissement.", source: "procedure" },
      { documentType: "Relevés de notes", comment: "Parcours scolaire ou universitaire à jour.", source: "procedure" },
      { documentType: "Plan de financement études", comment: "Preuves de ressources pour scolarité et séjour.", source: "procedure" },
    ],
  },
  visitor_visa: {
    label: "Visite / tourisme",
    documents: [
      { documentType: "Itinéraire de voyage", comment: "Dates, hébergement et programme cohérents.", source: "procedure" },
      { documentType: "Preuves d’attaches", comment: "Emploi, famille ou biens démontrant le retour prévu.", source: "procedure" },
    ],
  },
  permanent_residence: {
    label: "Résidence / installation",
    documents: [
      { documentType: "État civil complet", comment: "Actes d’état civil exigés par la procédure.", source: "procedure" },
      { documentType: "Preuves de compétences linguistiques", comment: "Tests ou attestations lorsque requis.", source: "procedure" },
    ],
  },
  family_reunification: {
    label: "Regroupement familial",
    documents: [
      { documentType: "Preuve du lien familial", comment: "Acte de mariage, naissance ou preuve du lien.", source: "procedure" },
      { documentType: "Statut du répondant", comment: "Titre de séjour ou statut du proche à l’étranger.", source: "procedure" },
    ],
  },
  evisa: {
    label: "e‑Visa / autorisation électronique",
    documents: [
      { documentType: "Réservation de voyage", comment: "Vol ou hébergement selon le portail.", source: "procedure" },
      { documentType: "Assurance voyage", comment: "Couverture médicale conforme à la destination.", source: "procedure" },
    ],
  },
};

/**
 * Pièces propres à UN pays et à UNE procédure. Elles n'apparaissent jamais ailleurs : l'EIMT, le CAQ et le DLI sont des notions canadiennes
 * (elles étaient demandées à tout candidat « travail » ou « études », pour la France comme pour l'Allemagne).
 */
const COUNTRY_PROCEDURE_EXTRA: Record<string, Partial<Record<keyof typeof PROCEDURE_EXTRA, ChecklistDocumentLine[]>>> = {
  canada: {
    work_permit: [{ documentType: "Référence EIMT / LMIA ou exemption", comment: "Volet employeur (EIMT) ou exemption selon IRCC / EDSC.", source: "procedure" }],
    study_permit: [
      { documentType: "Lettre d’admission d’un établissement désigné (DLI)", comment: "Admission ou pré-admission d’un établissement d’enseignement désigné (DLI).", source: "procedure" },
      { documentType: "CAQ si Québec", comment: "Certificat d’acceptation du Québec lorsque le programme d’études est au Québec.", source: "procedure" },
    ],
  },
};

function countryKeyOfDestination(destination?: string | null): string | null {
  const key = fold(String(destination || ""));
  if (key.includes("canada") || key.includes("quebec")) return "canada";
  return null;
}

/** Pièces que le candidat doit fournir pour que l'AGENCE puisse réaliser une évaluation (diplômes, relevés…), selon le pays et la procédure. */
function evaluationInputLines(destination?: string | null, procedureType?: string | null): ChecklistDocumentLine[] {
  return agencyEvaluationsFor(destination, procedureType)
    .filter((evaluation) => evaluation.level !== "optional")
    .flatMap((evaluation) => evaluation.inputs.map((input): ChecklistDocumentLine => ({ documentType: input, comment: `Nécessaire à l’agence pour réaliser : ${evaluation.label}.`, source: "procedure" })));
}

export function resolveProcedureChecklistKey(procedureType?: string | null): keyof typeof PROCEDURE_EXTRA | undefined {
  const normalized = fold(String(procedureType || ""));
  if (!normalized) return undefined;
  if (normalized.includes("travail") || normalized.includes("work") || normalized.includes("emploi") || normalized.includes("worker")) return "work_permit";
  if (normalized.includes("etude") || normalized.includes("study") || normalized.includes("academ") || normalized.includes("formation") || normalized.includes("ausbildung")) return "study_permit";
  if (normalized.includes("visiteur") || normalized.includes("visitor") || normalized.includes("touris")) return "visitor_visa";
  if (normalized.includes("permanent") || normalized.includes("residence") || normalized.includes("installation")) return "permanent_residence";
  if (normalized.includes("famille") || normalized.includes("family") || normalized.includes("regroupement")) return "family_reunification";
  if (normalized.includes("evisa") || normalized.includes("electronique") || normalized.includes("electronic")) return "evisa";
  if (procedureType && procedureType in PROCEDURE_EXTRA) return procedureType as keyof typeof PROCEDURE_EXTRA;
  return undefined;
}

function countryLines(destination?: string | null): ChecklistDocumentLine[] {
  const key = fold(String(destination || ""));
  if (key.includes("canada") || key.includes("quebec")) return COUNTRY_BASE.canada;
  if (key.includes("luxembourg")) return COUNTRY_BASE.luxembourg;
  if (key.includes("france")) return COUNTRY_BASE.france;
  if (key.includes("italie") || key.includes("italy")) return COUNTRY_BASE.italie;
  if (key.includes("australie") || key.includes("australia")) return COUNTRY_BASE.australie;
  if (key.includes("allemagne") || key.includes("germany")) return COUNTRY_BASE.allemagne;
  if (key.includes("belgique") || key.includes("belgium")) return COUNTRY_BASE.belgique;
  // Pays avec grille propre (Royaume-Uni, États-Unis, Irlande, Émirats…) : sa base remplace la liste par défaut.
  const gridBase = gridBaseLines(destination);
  if (gridBase) return gridBase.map((line): ChecklistDocumentLine => ({ ...line, source: "country" }));
  return COUNTRY_BASE.default;
}

function journeyLines(destination?: string | null, procedureType?: string | null): ChecklistDocumentLine[] {
  const journey = getEnrichedCandidateJourney(destination, procedureType, procedureType);
  const seen = new Set<string>();
  const lines: ChecklistDocumentLine[] = [];
  for (const step of journey.steps) {
    for (const document of step.documents) {
      if (document.kind !== "to_prepare") continue;
      const key = fold(document.label);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      lines.push({
        documentType: document.label,
        comment: `Pièce du parcours « ${step.label} » (${journey.title}).`,
        source: "journey",
      });
    }
  }
  return lines;
}

/** Fusion pays + procédure + pièces du parcours, sans doublon. */
export function buildCountryProcedureDocumentChecklist(input: {
  destination?: string | null;
  procedureType?: string | null;
  customDocuments?: string[];
  /** Visa ou programme et domaine choisis dans l'évaluation : ajoutent les pièces propres au parcours. */
  programId?: string | null;
  domainId?: string | null;
}): { label: string; documents: ChecklistDocumentLine[] } {
  const procedureKey = resolveProcedureChecklistKey(input.procedureType);
  const procedure = procedureKey ? PROCEDURE_EXTRA[procedureKey] : undefined;
  const merged = new Map<string, ChecklistDocumentLine>();
  for (const line of [
    ...countryLines(input.destination),
    ...gridLinesFor(input.destination, input.procedureType)
      .filter((line) => !countryLines(input.destination).some((existing) => fold(existing.documentType).includes(fold(line.documentType)) || fold(line.documentType).includes(fold(existing.documentType))))
      .map((line): ChecklistDocumentLine => ({ ...line, source: "country" })),
    ...(procedure?.documents ?? []),
    ...((procedureKey && COUNTRY_PROCEDURE_EXTRA[countryKeyOfDestination(input.destination) ?? ""]?.[procedureKey]) || []),
    ...evaluationInputLines(input.destination, input.procedureType),
    ...journeyLines(input.destination, input.procedureType),
    ...(input.customDocuments ?? []).map((documentType) => ({
      documentType,
      comment: "Pièce ajoutée spécifiquement par l’administration pour cette procédure.",
      source: "custom" as const,
    })),
  ]) {
    const key = fold(line.documentType);
    if (!key || merged.has(key)) continue;
    merged.set(key, line);
  }
  // Pièces du parcours choisi : ajoutées seulement si le même type de pièce (passeport, diplôme…) n'est pas déjà demandé.
  const takenGroups = new Set(Array.from(merged.values()).map((line) => keywordGroupIndex(line.documentType)).filter((index) => index >= 0));
  const programLines: ChecklistDocumentLine[] = [];
  for (const line of programChecklistLines(input.programId, input.domainId)) {
    const key = fold(line.documentType);
    const group = keywordGroupIndex(line.documentType);
    if (!key || merged.has(key) || (group >= 0 && takenGroups.has(group))) continue;
    if (group >= 0) takenGroups.add(group);
    merged.set(key, line);
    programLines.push(line);
  }
  const all = Array.from(merged.values());
  const customs = all.filter((line) => line.source === "custom");
  const country = all.filter((line) => line.source === "country");
  const procedureLines = all.filter((line) => line.source === "procedure");
  const journey = all.filter((line) => line.source === "journey");
  // Priorité : demandes admin → pays → parcours choisi → procédure → étapes du guide (jamais plus de 16).
  return {
    label: procedure?.label ?? (input.procedureType?.trim() || "Procédure standard"),
    documents: capDocumentList([...customs, ...country, ...programLines, ...procedureLines, ...journey], MAX_CHECKLIST_DOCUMENTS),
  };
}

function matchState(line: ChecklistDocumentLine, documents: ChecklistDocumentMatch[]): ChecklistProgressSnapshot["lines"][number]["state"] {
  const target = fold(line.documentType);
  const matches = documents.filter((document) => {
    const source = fold(`${document.documentType ?? ""} ${document.documentName ?? ""}`);
    return Boolean(source) && (source.includes(target) || target.split(" ").every((token) => token.length < 3 || source.includes(token)));
  });
  if (!matches.length) return "missing";
  if (matches.some((document) => ["rejected", "refuse"].includes(fold(String(document.verificationStatus || document.status || ""))))) return "replace";
  if (matches.some((document) => ["verified", "approved", "valide"].includes(fold(String(document.verificationStatus || document.status || ""))))) return "verified";
  return "received";
}

const STATE_RANK: Record<ChecklistProgressSnapshot["lines"][number]["state"], number> = { missing: 0, received: 1, verified: 2, replace: 3 };

/** Une pièce déposée sous un autre nom que celui de la liste (« CV du candidat » pour « CV actualisé ») est reconnue par son mot-clé précis. */
function keywordState(line: ChecklistDocumentLine, documents: ChecklistDocumentMatch[]): ChecklistProgressSnapshot["lines"][number]["state"] {
  const matches = documents.filter((document) => sameCorePiece(line.documentType, `${document.documentType ?? ""} ${document.documentName ?? ""}`));
  if (!matches.length) return "missing";
  const statuses = matches.map((document) => fold(String(document.verificationStatus || document.status || "")));
  if (statuses.some((status) => /reject|refus/.test(status))) return "replace";
  if (statuses.some((status) => /verif|approv|valide/.test(status))) return "verified";
  return "received";
}

export function summarizeCountryProcedureChecklist(input: {
  destination?: string | null;
  procedureType?: string | null;
  customDocuments?: string[];
  documents?: ChecklistDocumentMatch[];
  programId?: string | null;
  domainId?: string | null;
}): ChecklistProgressSnapshot {
  const template = buildCountryProcedureDocumentChecklist(input);
  // Une même pièce demandée sous deux libellés (« CV actualisé » / « CV exploitable », « Diplômes » / « Diplômes et attestations ») compte une seule fois,
  // avec le meilleur état : tous les écrans (fiche, cockpit, synthèse, contrôle avant dépôt) comptent donc les mêmes pièces.
  const lines: ChecklistProgressSnapshot["lines"] = [];
  for (const line of template.documents) {
    let state = matchState(line, input.documents ?? []);
    if (state === "missing") state = keywordState(line, input.documents ?? []);
    const twin = lines.find((existing) => sameCorePiece(existing.documentType, line.documentType));
    if (twin) {
      if (STATE_RANK[state] > STATE_RANK[twin.state]) twin.state = state;
      continue;
    }
    lines.push({ ...line, state });
  }
  const missing = lines.filter((line) => line.state === "missing").length;
  const replace = lines.filter((line) => line.state === "replace").length;
  const verified = lines.filter((line) => line.state === "verified").length;
  const received = lines.filter((line) => line.state === "received").length;
  const done = verified + received;
  return {
    label: template.label,
    destination: input.destination?.trim() || "Destination à préciser",
    procedure: template.label,
    total: lines.length,
    missing,
    received,
    verified,
    replace,
    percent: lines.length ? Math.round((done / lines.length) * 100) : 0,
    lines,
  };
}
