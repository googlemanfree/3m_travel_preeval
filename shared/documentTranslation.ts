/**
 * Traduction des pièces d'un dossier (diplômes, attestations, actes…) avant leur remise aux agences de placement
 * et aux employeurs. Une ligne par pièce et par langue cible : statut, texte ou fichier traduit, traducteur, validation 3M.
 *
 * Règles :
 * - « Vérifiée » ne s'obtient que par la validation d'un administrateur, et seulement si une traduction existe (texte ou fichier) ;
 * - la fiche synthèse ne reçoit qu'une MENTION (« Traduction vérifiée par 3M (allemand) »), jamais le texte ni le fichier ;
 * - aucun service de traduction externe payant n'est appelé : la traduction est faite ou déposée par l'équipe.
 */

export const TRANSLATION_STATUSES = ["a_traduire", "en_cours", "traduit", "verifie"] as const;
export type TranslationStatus = (typeof TRANSLATION_STATUSES)[number];

export const TRANSLATION_STATUS_LABELS: Record<TranslationStatus, string> = {
  a_traduire: "À traduire",
  en_cours: "En cours",
  traduit: "Traduit",
  verifie: "Vérifié",
};

/** Statuts qu'un membre de l'équipe peut choisir lui-même (« Vérifié » passe par la validation). */
export const EDITABLE_TRANSLATION_STATUSES = ["a_traduire", "en_cours", "traduit"] as const;

export const TRANSLATION_LANGUAGES = ["de", "fr", "en", "lb", "nl", "it", "es", "pt"] as const;
export type TranslationLanguage = (typeof TRANSLATION_LANGUAGES)[number];

export const TRANSLATION_LANGUAGE_LABELS: Record<TranslationLanguage, string> = {
  de: "allemand",
  fr: "français",
  en: "anglais",
  lb: "luxembourgeois",
  nl: "néerlandais",
  it: "italien",
  es: "espagnol",
  pt: "portugais",
};

export const languageLabel = (code: string) => TRANSLATION_LANGUAGE_LABELS[code as TranslationLanguage] ?? code;

export const TRANSLATED_TEXT_MAX = 20000;

export type TranslationLike = {
  documentType: string;
  targetLanguage: string;
  status: string;
  certified?: boolean | null;
  translatedText?: string | null;
  translatedFileKey?: string | null;
};

export const hasTranslationContent = (row: Pick<TranslationLike, "translatedText" | "translatedFileKey">) =>
  Boolean(row.translatedText?.trim() || row.translatedFileKey);

/** Une traduction ne peut être validée que si elle existe. Renvoie un message d'erreur, ou null si la validation est possible. */
export function validationBlocker(row: Pick<TranslationLike, "translatedText" | "translatedFileKey" | "status">): string | null {
  if (!hasTranslationContent(row)) return "Ajoutez le texte traduit ou le fichier traduit avant de valider.";
  if (row.status === "verifie") return "Cette traduction est déjà vérifiée.";
  return null;
}

/**
 * Statut après un enregistrement par l'équipe. « Vérifié » reste acquis tant que le contenu ne change pas et que l'équipe
 * laisse « Traduit » ; toute modification du texte, de la langue ou de la mention assermentée renvoie à une revalidation.
 */
export function statusAfterSave(previous: string, requested: string, contentChanged: boolean): TranslationStatus {
  if (previous === "verifie" && !contentChanged && requested === "traduit") return "verifie";
  return (EDITABLE_TRANSLATION_STATUSES as readonly string[]).includes(requested) ? (requested as TranslationStatus) : "a_traduire";
}

/** Clé de rapprochement d'un type de pièce : « Diplôme », « diplome », « DIPLÔME » désignent la même pièce. */
export function documentTypeKey(value?: string | null) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * Mention imprimée dans la fiche synthèse pour une pièce : seulement « vérifiée » ou « traduite », jamais le contenu.
 * Retourne null quand aucune traduction n'est au moins traduite.
 */
export function translationMention(rows: TranslationLike[]): string | null {
  const verified = rows.filter((row) => row.status === "verifie");
  const translated = rows.filter((row) => row.status === "traduit");
  const languages = (list: TranslationLike[]) => Array.from(new Set(list.map((row) => languageLabel(row.targetLanguage)))).join(", ");
  if (verified.length) {
    const certified = verified.some((row) => row.certified);
    return `Traduction ${certified ? "assermentée " : ""}vérifiée par 3M (${languages(verified)})`;
  }
  if (translated.length) return `Traduite (${languages(translated)})`;
  return null;
}

/** Mentions par type de pièce (clé normalisée), pour enrichir la liste des pièces de la fiche synthèse. */
export function translationMentionsByDocument(rows: TranslationLike[]): Map<string, string> {
  const groups = new Map<string, TranslationLike[]>();
  for (const row of rows) {
    const key = documentTypeKey(row.documentType);
    if (!key) continue;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  const mentions = new Map<string, string>();
  groups.forEach((list, key) => {
    const mention = translationMention(list);
    if (mention) mentions.set(key, mention);
  });
  return mentions;
}

/** Ajoute la mention de traduction aux pièces de la fiche (la clé n'apparaît que si une mention existe). */
export function withTranslationMentions<T extends { type: string }>(documents: T[], rows: TranslationLike[]): Array<T & { translation?: string }> {
  const mentions = translationMentionsByDocument(rows);
  if (mentions.size === 0) return documents;
  return documents.map((document) => {
    const mention = mentions.get(documentTypeKey(document.type));
    return mention ? { ...document, translation: mention } : document;
  });
}
