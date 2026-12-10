/**
 * Pièces exigées par programme d'études (catalogue études), saisies par 3M dans l'administration.
 *
 * - La liste est propre à chaque programme : 3M la recopie depuis les exigences publiées par l'établissement.
 *   Aucune liste n'est inventée : un programme sans liste n'affiche rien de plus qu'avant.
 * - Le candidat la voit dans la vitrine, dans sa demande d'admission (avec ou sans compte) et dans ses candidatures.
 * - La fiche 360 la compare aux pièces réellement déposées (type enregistré, sinon nom du fichier) et signale les manques.
 *
 * Règles DÉTERMINISTES : aucune lecture du contenu des scans. Une pièce « Autre » se reconnaît uniquement à son nom ;
 * sinon elle reste « à vérifier » par un agent.
 */
import { documentCategory, documentState, type CoherenceDocument, type DocCategory } from "./justificatifCoherence";

export const PROGRAM_DOCUMENT_KINDS = [
  "passport",
  "birth_certificate",
  "cv",
  "last_diploma",
  "transcripts",
  "language_test",
  "motivation_letter",
  "recommendation_letter",
  "financial_proof",
  "photo",
  "police_record",
  "other",
] as const;
export type ProgramDocumentKind = (typeof PROGRAM_DOCUMENT_KINDS)[number];

export const PROGRAM_DOCUMENT_LABELS: Record<ProgramDocumentKind, { fr: string; en: string }> = {
  passport: { fr: "Passeport", en: "Passport" },
  birth_certificate: { fr: "Acte de naissance", en: "Birth certificate" },
  cv: { fr: "CV", en: "CV / résumé" },
  last_diploma: { fr: "Dernier diplôme obtenu", en: "Latest diploma" },
  transcripts: { fr: "Relevés de notes", en: "Academic transcripts" },
  language_test: { fr: "Test de langue", en: "Language test" },
  motivation_letter: { fr: "Lettre de motivation", en: "Motivation letter" },
  recommendation_letter: { fr: "Lettre de recommandation", en: "Recommendation letter" },
  financial_proof: { fr: "Justificatif de ressources (relevé bancaire, prise en charge, bourse)", en: "Proof of funds (bank statement, sponsorship, scholarship)" },
  photo: { fr: "Photo d'identité", en: "ID photo" },
  police_record: { fr: "Casier judiciaire", en: "Police clearance" },
  other: { fr: "Autre pièce", en: "Other document" },
};

export const MAX_PROGRAM_DOCUMENTS = 20;
export const PROGRAM_DOCUMENT_LABEL_MAX = 120;
export const PROGRAM_DOCUMENT_NOTE_MAX = 300;

export type ProgramDocumentItem = {
  kind: ProgramDocumentKind;
  /** Intitulé libre : obligatoire pour « Autre », sinon précision facultative (ex. « Relevés des 3 dernières années »). */
  label: string | null;
  required: boolean;
  /** Consigne affichée au candidat (traduction certifiée, copie légalisée…). */
  note: string | null;
};

const clean = (value: unknown, max: number) => {
  const text = typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "";
  return text || null;
};

/** Normalise une liste (saisie admin ou JSON stocké) : types inconnus ignorés, « Autre » sans intitulé ignoré, doublons retirés. */
export function normalizeProgramDocuments(raw: unknown): ProgramDocumentItem[] {
  let value = raw;
  if (typeof raw === "string") {
    try { value = JSON.parse(raw); } catch { return []; }
  }
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const result: ProgramDocumentItem[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== "object") continue;
    const record = entry as Record<string, unknown>;
    const kind = PROGRAM_DOCUMENT_KINDS.find((item) => item === record.kind);
    if (!kind) continue;
    const label = clean(record.label, PROGRAM_DOCUMENT_LABEL_MAX);
    if (kind === "other" && !label) continue;
    const key = `${kind}|${kind === "other" ? fold(label) : ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({ kind, label, required: record.required !== false, note: clean(record.note, PROGRAM_DOCUMENT_NOTE_MAX) });
    if (result.length >= MAX_PROGRAM_DOCUMENTS) break;
  }
  return result;
}

export function programDocumentLabel(item: Pick<ProgramDocumentItem, "kind" | "label">, locale: "fr" | "en" = "fr"): string {
  if (item.kind === "other") return item.label ?? PROGRAM_DOCUMENT_LABELS.other[locale];
  const base = PROGRAM_DOCUMENT_LABELS[item.kind][locale];
  return item.label ? `${base} — ${item.label}` : base;
}

/** Vue publique (candidat) : intitulé, obligatoire ou non, consigne. */
export type ProgramDocumentView = { kind: ProgramDocumentKind; label: string; required: boolean; note: string | null };
export function programDocumentsView(items: ProgramDocumentItem[], locale: "fr" | "en" = "fr"): ProgramDocumentView[] {
  return items.map((item) => ({ kind: item.kind, label: programDocumentLabel(item, locale), required: item.required, note: item.note }));
}

// ---- Dépôt sans compte : type de pièce et préfixe du nom de fichier -------------------------------------------------

/** Types acceptés par evaluation.uploadSupportingDocument. */
export type EvaluationUploadType = "passport" | "cv" | "diploma" | "certificate" | "birth_certificate" | "bank_statement" | "language_test" | "educational_transcript" | "proof_of_residence" | "other";

const UPLOAD_TYPE: Record<ProgramDocumentKind, EvaluationUploadType> = {
  passport: "passport", birth_certificate: "birth_certificate", cv: "cv", last_diploma: "diploma", transcripts: "educational_transcript",
  language_test: "language_test", financial_proof: "bank_statement",
  motivation_letter: "other", recommendation_letter: "other", photo: "other", police_record: "other", other: "other",
};
/** Préfixe ASCII ajouté au nom du fichier quand le type stocké est générique : c'est lui qui permet de reconnaître la pièce. */
const NAME_PREFIX: Partial<Record<ProgramDocumentKind, string>> = {
  motivation_letter: "lettre_motivation", recommendation_letter: "lettre_recommandation", photo: "photo_identite", police_record: "casier_judiciaire",
};

export function slugify(value: string | null | undefined): string {
  return fold(value).replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40);
}

export function uploadTargetFor(item: Pick<ProgramDocumentItem, "kind" | "label">, originalName: string): { documentType: EvaluationUploadType; fileName: string } {
  const prefix = item.kind === "other" ? `piece_${slugify(item.label)}` : NAME_PREFIX[item.kind];
  const tail = originalName.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-60) || "document";
  return { documentType: UPLOAD_TYPE[item.kind], fileName: prefix ? `${prefix}_${tail}` : tail };
}

// ---- Comparaison avec les pièces déposées ---------------------------------------------------------------------------

function fold(value: unknown): string {
  return String(value ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
}

const CATEGORY_OF: Partial<Record<ProgramDocumentKind, DocCategory>> = {
  passport: "passport", birth_certificate: "identity", cv: "cv", last_diploma: "diploma", transcripts: "transcript",
  language_test: "language", photo: "photo", police_record: "police",
};
const NAME_PATTERN: Partial<Record<ProgramDocumentKind, RegExp>> = {
  motivation_letter: /lettre (de )?motivation|motivation letter|cover letter|personal statement|statement of purpose/,
  recommendation_letter: /recommandation|recommendation|reference letter/,
  financial_proof: /releve(s)? bancaire|bank statement|prise en charge|attestation de ressources|bourse|scholarship|sponsor|garant|solvabilit|proof of funds|blocked account|compte bloque/,
  birth_certificate: /acte de naissance|extrait de naissance|birth certificate/,
};
const TYPE_MATCH: Partial<Record<ProgramDocumentKind, string[]>> = {
  motivation_letter: ["cover_letter", "lettre_motivation"],
  financial_proof: ["bank_statement"],
};

export function documentMatchesKind(item: Pick<ProgramDocumentItem, "kind" | "label">, doc: Pick<CoherenceDocument, "type" | "name">): boolean {
  const type = fold(doc.type).replace(/ /g, "_");
  const name = fold(doc.name);
  if (TYPE_MATCH[item.kind]?.includes(type)) return true;
  const pattern = NAME_PATTERN[item.kind];
  if (pattern && pattern.test(name)) return true;
  if (item.kind === "other") {
    const slug = slugify(item.label).replace(/_/g, " ");
    return slug.length >= 3 && name.includes(slug);
  }
  const category = CATEGORY_OF[item.kind];
  if (!category) return false;
  // « Lettre de recommandation » est rangée en justificatif d'emploi par le contrôle général : ici elle ne vaut pas diplôme.
  return documentCategory(doc) === category;
}

export type ProgramDocumentState = "verified" | "received" | "rejected" | "missing" | "to_check";
export type ProgramDocumentRow = ProgramDocumentView & { state: ProgramDocumentState; proofs: string[] };
export type ProgramDocumentComparison = {
  rows: ProgramDocumentRow[];
  counts: { required: number; requiredMissing: number; requiredRejected: number; received: number; verified: number };
  /** Intitulés des pièces obligatoires manquantes ou refusées, pour la relance. */
  missingLabels: string[];
};

export const PROGRAM_DOCUMENT_STATE_LABELS: Record<ProgramDocumentState, string> = {
  verified: "Validée",
  received: "Reçue, à vérifier",
  rejected: "Refusée, à remplacer",
  missing: "Manquante",
  to_check: "À vérifier manuellement",
};

export function compareProgramDocuments(items: ProgramDocumentItem[], documents: CoherenceDocument[], locale: "fr" | "en" = "fr"): ProgramDocumentComparison {
  const rows: ProgramDocumentRow[] = items.map((item) => {
    const matches = documents.filter((doc) => documentMatchesKind(item, doc));
    const states = matches.map((doc) => documentState(doc.status));
    const state: ProgramDocumentState = states.includes("verified")
      ? "verified"
      : states.includes("pending")
        ? "received"
        : states.includes("rejected")
          ? "rejected"
          : item.kind === "other" && documents.length > 0 ? "to_check" : "missing";
    const proofs = Array.from(new Set(matches.map((doc) => String(doc.name ?? doc.type ?? "").trim()).filter(Boolean))).slice(0, 5);
    return { kind: item.kind, label: programDocumentLabel(item, locale), required: item.required, note: item.note, state, proofs };
  });
  const required = rows.filter((row) => row.required);
  return {
    rows,
    counts: {
      required: required.length,
      requiredMissing: required.filter((row) => row.state === "missing").length,
      requiredRejected: required.filter((row) => row.state === "rejected").length,
      received: rows.filter((row) => row.state === "received").length,
      verified: rows.filter((row) => row.state === "verified").length,
    },
    missingLabels: required.filter((row) => row.state === "missing" || row.state === "rejected").map((row) => row.label),
  };
}
