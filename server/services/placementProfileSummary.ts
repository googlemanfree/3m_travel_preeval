import { createHash } from "node:crypto";
import { jsPDF } from "jspdf";
import { applyLetterhead, letterheadLayout, type LetterheadOptions } from "../../shared/brandLetterhead";
import { loadBrandLogoSync } from "../utils/brandLogo";
import { z } from "zod";
import type { CvDraft } from "../../shared/cvDraft";
import { SUMMARY_RECIPIENTS, SUMMARY_RECIPIENT_LABELS, recipientFromProcedure, summaryMissingForRecipient, type SummaryRecipient } from "../../shared/placementSummaryRecipients";
import { SUMMARY_PDF_TEXT, englishCountryName, englishGeneratedText, englishProcedure, summaryLocaleOrDefault, type SummaryLocale } from "./placementSummaryLocale";

export { SUMMARY_RECIPIENTS, SUMMARY_RECIPIENT_LABELS, recipientFromProcedure, summaryMissingForRecipient, type SummaryRecipient };

/**
 * Fiche de synthèse d'un candidat, remise aux employeurs et agences de placement (PDF d'une page).
 *
 * - identité externe = prénom + initiale du nom, jamais le nom complet ni une coordonnée ;
 * - le portrait n'est imprimé que si le candidat a donné son accord distinct « photo » ET qu'une photo exploitable existe ;
 * - tout texte est expurgé des e-mails, téléphones et numéros d'identité avant d'entrer dans la fiche ;
 * - la fiche est relue, corrigée et validée par un administrateur avant toute diffusion.
 */

type SummaryDocument = {
  type?: string | null;
  name?: string | null;
  status?: string | null;
  comment?: string | null;
};

export type PlacementSummaryInput = {
  fullName: string;
  destination: string;
  procedure: string;
  sector?: string | null;
  yearsExperience?: string | null;
  languages?: string | null;
  profileSummary?: string | null;
  documents?: SummaryDocument[];
};

export type PlacementSummaryDraft = {
  firstName: string;
  identity: string;
  destination: string;
  procedure: string;
  sector: string;
  experience: string;
  languages: string;
  profileSummary: string;
  /** Pièces avec leur statut réel ; `translation` = mention de traduction (« Traduction vérifiée par 3M (allemand) »), jamais le contenu. */
  documents: Array<{ type: string; status: string; translation?: string }>;
  /** Intitulé du profil (ex. « Gestionnaire logistique »), tiré du CV. */
  headline?: string;
  /** Points clés (3 à 5) : expériences, formation, compétences. */
  highlights?: string[];
  /** Synthèse complète pour les employeurs (tous facultatifs) : parcours détaillé, formation, compétences, disponibilité. */
  experiences?: string[];
  education?: string[];
  skills?: string[];
  availability?: string;
  /** Destinataire de la fiche : commande les rubriques, leur ordre et leurs intitulés. */
  recipient?: SummaryRecipient;
  /** Projet visé : poste (employeur), formation ou programme (admission), objectif de placement, ou objet de la fiche (autre). */
  objective?: string;
};

const TYPE_LABELS: Record<string, string> = {
  cv: "CV",
  passeport: "Passeport",
  diplome: "Diplôme",
  releve_notes: "Relevé de notes",
  photo: "Photo",
  contrat: "Contrat",
  autre: "Autre",
};

export const MAX_HIGHLIGHTS = 5;
export const MAX_EXPERIENCES = 6;
export const MAX_EDUCATION = 4;
export const MAX_SKILLS = 12;

export function identityFromName(fullName: string) {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  const firstName = parts[0] || "Candidat";
  const lastName = parts.slice(1).join(" ");
  return { firstName, identity: lastName ? `${firstName} ${lastName[0].toUpperCase()}.` : firstName };
}

export function sanitizeSummaryText(value?: string | null, fallback = "À préciser", maxLength = 900) {
  return String(value || fallback)
    .replace(/[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/g, "[coordonnée masquée]")
    .replace(/(?:\+?\d[\d .()/-]{7,}\d)/g, "[coordonnée masquée]")
    .replace(/\b(?:passeport|passport|n[°o]\s*)[A-Z0-9 -]{4,}\b/gi, "[identifiant masqué]")
    .replace(/\b[A-Z]{1,4}[ -]?\d{5,}\b/g, "[identifiant masqué]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
}

function normalizeType(value?: string | null) {
  const key = String(value || "autre").trim().toLowerCase().replace(/[éèêë]/g, "e").replace(/\s+/g, "_");
  return TYPE_LABELS[key] || value?.trim() || "Autre";
}

export function buildPlacementSummaryDraft(input: PlacementSummaryInput): PlacementSummaryDraft {
  const identity = identityFromName(input.fullName);
  const documents = new Map<string, { type: string; status: string }>();
  for (const document of input.documents || []) {
    const type = normalizeType(document.type || document.name);
    const status = document.status === "verified" || document.status === "approved" ? "Validé" : document.status === "rejected" ? "À corriger" : "En vérification";
    const existing = documents.get(type);
    const rank = { "Validé": 3, "À corriger": 2, "En vérification": 1 } as const;
    if (!existing || rank[status as keyof typeof rank] > rank[existing.status as keyof typeof rank]) documents.set(type, { type, status });
  }
  return {
    ...identity,
    destination: sanitizeSummaryText(input.destination),
    procedure: sanitizeSummaryText(input.procedure),
    sector: sanitizeSummaryText(input.sector),
    experience: sanitizeSummaryText(input.yearsExperience),
    languages: sanitizeSummaryText(input.languages),
    profileSummary: sanitizeSummaryText(input.profileSummary, "Profil préparé et suivi par 3M."),
    recipient: recipientFromProcedure(input.procedure),
    documents: Array.from(documents.values()).sort((a, b) => a.type.localeCompare(b.type, "fr")),
  };
}

/** Réponses du bilan (colonnes de l'évaluation) utiles à la fiche. Toutes facultatives. */
export type EvaluationProfileColumns = Partial<Record<
  "educationLevel" | "diplomaTitle" | "fieldOfStudy" | "graduationYear" | "employmentStatus" | "currentJobTitle" | "yearsOfExperience" | "industrySector" | "mainTasks" | "frenchLevel" | "englishLevel" | "languageTestsTaken",
  string | null | undefined
>>;

const isPlaceholder = (value?: string | null) => !value || !value.trim() || /^(à|a) préciser$/i.test(value.trim());
const col = (value: unknown) => (typeof value === "string" ? value.trim() : "");

/**
 * Complète la fiche avec ce que le candidat a déclaré dans son bilan, sans jamais écraser une valeur existante :
 * secteur, expérience, langues, intitulé, parcours et formation. Évite les « À préciser » quand le bilan contient la réponse.
 */
export function enrichDraftFromEvaluation(draft: PlacementSummaryDraft, columns: EvaluationProfileColumns | null | undefined): PlacementSummaryDraft {
  if (!columns) return draft;
  const next: PlacementSummaryDraft = { ...draft };
  const sector = col(columns.industrySector);
  const years = col(columns.yearsOfExperience);
  const job = col(columns.currentJobTitle);
  const tasks = col(columns.mainTasks);
  if (isPlaceholder(next.sector) && sector) next.sector = sanitizeSummaryText(sector);
  if (isPlaceholder(next.experience) && years) next.experience = sanitizeSummaryText(/^\d+([.,]\d+)?$/.test(years) ? `${years} an${Number(years.replace(",", ".")) >= 2 ? "s" : ""}` : years);
  const languages = [col(columns.frenchLevel) && `Français ${col(columns.frenchLevel)}`, col(columns.englishLevel) && `Anglais ${col(columns.englishLevel)}`, col(columns.languageTestsTaken) && `Tests : ${col(columns.languageTestsTaken)}`].filter(Boolean).join(" · ");
  if (isPlaceholder(next.languages) && languages) next.languages = sanitizeSummaryText(languages);
  if (!next.headline && job) next.headline = sanitizeSummaryText(job, "", 160);
  if (!next.experiences?.length && job) {
    next.experiences = [sanitizeSummaryText(`${job}${sector ? ` - ${sector}` : ""}${tasks ? ` : ${tasks}` : ""}`, "", 420)];
  }
  const diploma = col(columns.diplomaTitle) || col(columns.educationLevel);
  if (!next.education?.length && diploma) {
    const field = col(columns.fieldOfStudy);
    const year = col(columns.graduationYear);
    next.education = [sanitizeSummaryText(`${diploma}${field && field !== diploma ? ` - ${field}` : ""}${year ? ` (${year})` : ""}`, "", 240)];
  }
  return next;
}

/** Rubriques facultatives absentes du brouillon relu : reprises de la base (bilan) sans toucher au texte de l'administrateur. */
export function fillMissingFromBase(draft: PlacementSummaryDraft, base: PlacementSummaryDraft): PlacementSummaryDraft {
  return {
    ...draft,
    ...(!draft.headline && base.headline ? { headline: base.headline } : {}),
    ...(!draft.experiences?.length && base.experiences?.length ? { experiences: base.experiences } : {}),
    ...(!draft.education?.length && base.education?.length ? { education: base.education } : {}),
    ...(isPlaceholder(draft.sector) && !isPlaceholder(base.sector) ? { sector: base.sector } : {}),
    ...(isPlaceholder(draft.experience) && !isPlaceholder(base.experience) ? { experience: base.experience } : {}),
    ...(isPlaceholder(draft.languages) && !isPlaceholder(base.languages) ? { languages: base.languages } : {}),
  };
}

/** Origine de la photo imprimée sur la fiche. */
export type PortraitSource = "passport_photo" | "dossier_photo" | "profile_photo";

/**
 * Choix de la photo (toujours sous réserve de l'accord « photo » du candidat) :
 * 1. la photo type passeport demandée par l'administration et déposée par le candidat (photo de profil validée) ;
 * 2. une photo d'identité déposée parmi les pièces du dossier ;
 * 3. à défaut, la photo de profil validée (portrait vérifié).
 */
export function choosePortraitSource(input: { avatarUrl?: string | null; avatarStatus?: string | null; passportPhotoDeposited: boolean; dossierPhotoId?: number | null }): { source: PortraitSource; ref: number | string } | null {
  const avatarOk = Boolean(input.avatarUrl) && input.avatarStatus === "verified";
  if (avatarOk && input.passportPhotoDeposited) return { source: "passport_photo", ref: `avatar:${input.avatarUrl}` };
  if (input.dossierPhotoId) return { source: "dossier_photo", ref: input.dossierPhotoId }; // même empreinte qu'avant pour les fiches déjà validées
  if (avatarOk) return { source: "profile_photo", ref: `avatar:${input.avatarUrl}` };
  return null;
}

// ---- Brouillon relu par l'administrateur ---------------------------------------------------------------------------

const shortText = (max: number) => z.string().trim().max(max).optional();

/** Forme acceptée pour un brouillon corrigé par l'administrateur (tout le reste est refusé). */
export const PlacementSummaryDraftSchema = z.object({
  destination: z.string().trim().max(200),
  procedure: z.string().trim().max(200),
  sector: z.string().trim().max(200),
  experience: z.string().trim().max(200),
  languages: z.string().trim().max(300),
  profileSummary: z.string().trim().min(10).max(900),
  headline: shortText(160),
  highlights: z.array(z.string().trim().max(240)).max(MAX_HIGHLIGHTS).optional(),
  experiences: z.array(z.string().trim().max(420)).max(MAX_EXPERIENCES).optional(),
  education: z.array(z.string().trim().max(240)).max(MAX_EDUCATION).optional(),
  skills: z.array(z.string().trim().max(60)).max(MAX_SKILLS).optional(),
  availability: shortText(160),
  recipient: z.enum(SUMMARY_RECIPIENTS).optional(),
  objective: shortText(200),
});

/**
 * Brouillon final = champs relus par l'administrateur (nettoyés des coordonnées) + éléments imposés par le dossier :
 * identité externe (prénom + initiale) et pièces avec leur statut réel.
 */
export function normalizePlacementSummaryDraft(
  edited: unknown,
  base: Pick<PlacementSummaryDraft, "firstName" | "identity" | "documents">,
): PlacementSummaryDraft {
  const parsed = PlacementSummaryDraftSchema.parse(edited);
  const highlights = (parsed.highlights ?? []).map((line) => sanitizeSummaryText(line, "", 240)).filter(Boolean);
  const headline = parsed.headline ? sanitizeSummaryText(parsed.headline, "", 160) : "";
  const clean = (lines: string[] | undefined, max: number) => (lines ?? []).map((line) => sanitizeSummaryText(line, "", max)).filter(Boolean);
  const experiences = clean(parsed.experiences, 420);
  const education = clean(parsed.education, 240);
  const skills = clean(parsed.skills, 60);
  const availability = parsed.availability ? sanitizeSummaryText(parsed.availability, "", 160) : "";
  const objective = parsed.objective ? sanitizeSummaryText(parsed.objective, "", 200) : "";
  return {
    firstName: base.firstName,
    identity: base.identity,
    destination: sanitizeSummaryText(parsed.destination),
    procedure: sanitizeSummaryText(parsed.procedure),
    sector: sanitizeSummaryText(parsed.sector),
    experience: sanitizeSummaryText(parsed.experience),
    languages: sanitizeSummaryText(parsed.languages),
    profileSummary: sanitizeSummaryText(parsed.profileSummary, "Profil préparé et suivi par 3M."),
    ...(headline ? { headline } : {}),
    ...(highlights.length ? { highlights } : {}),
    ...(experiences.length ? { experiences } : {}),
    ...(education.length ? { education } : {}),
    ...(skills.length ? { skills } : {}),
    ...(availability ? { availability } : {}),
    recipient: parsed.recipient ?? recipientFromProcedure(parsed.procedure),
    ...(objective ? { objective } : {}),
    documents: base.documents,
  };
}

/** Empreinte de ce que la fiche dit. */
export function fingerprintPlacementSummary(draft: PlacementSummaryDraft) {
  return createHash("sha256").update(JSON.stringify(draft)).digest("hex");
}

/**
 * Empreinte des SOURCES de la fiche (dossier, pièces, accord photo, photo disponible). Elle ne dépend pas des
 * corrections de l'administrateur : une fiche validée repasse « à revalider » seulement si le dossier a changé.
 */
export function fingerprintPlacementSources(input: { draft: PlacementSummaryDraft; fullName: string; photoConsent: boolean; photoId: number | string | null }) {
  const sources = {
    fullName: input.fullName,
    destination: input.draft.destination,
    procedure: input.draft.procedure,
    sector: input.draft.sector,
    experience: input.draft.experience,
    languages: input.draft.languages,
    documents: input.draft.documents,
    photoConsent: input.photoConsent,
    photoId: input.photoConsent ? input.photoId : null,
  };
  return createHash("sha256").update(JSON.stringify(sources)).digest("hex");
}

// ---- Résumé tiré du CV -----------------------------------------------------------------------------------------------

export type SummaryFieldsFromCv = Pick<PlacementSummaryDraft, "headline" | "profileSummary" | "highlights" | "languages" | "experiences" | "education" | "skills">;

/**
 * Transforme le brouillon de CV (déjà généré à partir du CV du candidat, avec ses consentements) en champs de fiche.
 * Rien n'est inventé : seuls des éléments présents dans le brouillon de CV sont repris.
 */
export function summaryFieldsFromCvDraft(cv: CvDraft): SummaryFieldsFromCv {
  const period = (start?: string | null, end?: string | null) => (start || end ? ` (${[start, end].filter(Boolean).join(" – ")})` : "");
  const experiences = cv.experiences
    .filter((item) => item.role?.trim() || item.employer?.trim())
    .slice(0, 3)
    .map((item) => `${[item.role?.trim(), item.employer?.trim()].filter(Boolean).join(" — ")}${period(item.start, item.end)}`);
  const education = cv.education
    .filter((item) => item.degree?.trim())
    .slice(0, 1)
    .map((item) => `Formation : ${item.degree.trim()}${item.institution?.trim() ? `, ${item.institution.trim()}` : ""}${item.year ? ` (${item.year})` : ""}`);
  const skills = cv.skills.map((skill) => skill.trim()).filter(Boolean).slice(0, 6);
  const highlights = [...experiences, ...education, ...(skills.length ? [`Compétences : ${skills.join(", ")}`] : [])].slice(0, MAX_HIGHLIGHTS).map((line) => sanitizeSummaryText(line, "", 240));
  const languages = cv.languages
    .filter((item) => item.language?.trim())
    .map((item) => `${item.language.trim()}${item.level?.trim() ? ` (${item.level.trim()})` : ""}`)
    .join(", ");
  // Synthèse complète : parcours détaillé (poste, employeur, période, deux réalisations au plus), formation et compétences, tels que dans le CV.
  const fullExperiences = cv.experiences
    .filter((item) => item.role?.trim() || item.employer?.trim())
    .slice(0, MAX_EXPERIENCES)
    .map((item) => {
      const head = `${[item.role?.trim(), item.employer?.trim()].filter(Boolean).join(" — ")}${period(item.start, item.end)}`;
      const bullets = (item.bullets ?? []).map((bullet) => bullet.trim()).filter(Boolean).slice(0, 2);
      return sanitizeSummaryText(bullets.length ? `${head} : ${bullets.join(" ; ")}` : head, "", 420);
    });
  const fullEducation = cv.education
    .filter((item) => item.degree?.trim())
    .slice(0, MAX_EDUCATION)
    .map((item) => sanitizeSummaryText(`${item.degree.trim()}${item.institution?.trim() ? `, ${item.institution.trim()}` : ""}${item.year ? ` (${item.year})` : ""}`, "", 240));
  const allSkills = cv.skills.map((skill) => sanitizeSummaryText(skill, "", 60)).filter(Boolean).slice(0, MAX_SKILLS);
  const headline = cv.headline?.trim() || cv.experiences[0]?.role?.trim() || "";
  return {
    headline: headline ? sanitizeSummaryText(headline, "", 160) : undefined,
    profileSummary: sanitizeSummaryText(cv.summary, "Profil préparé et suivi par 3M."),
    highlights: highlights.length ? highlights : undefined,
    languages: languages ? sanitizeSummaryText(languages, "", 300) : "",
    experiences: fullExperiences.length ? fullExperiences : undefined,
    education: fullEducation.length ? fullEducation : undefined,
    skills: allSkills.length ? allSkills : undefined,
  };
}

// ---- PDF ---------------------------------------------------------------------------------------------------------------

export type SummaryPortrait = { data: Buffer; mime: "image/jpeg" | "image/png" };

const MAX_PORTRAIT_BYTES = 5 * 1024 * 1024;

/** Reconnaît JPEG / PNG par leur signature (jamais par l'extension ni le type annoncé). */
export function detectPortrait(buffer: Buffer | null | undefined): SummaryPortrait | null {
  if (!buffer || buffer.length < 8 || buffer.length > MAX_PORTRAIT_BYTES) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return { data: buffer, mime: "image/jpeg" };
  if (buffer[0] === 0x89 && buffer.subarray(1, 4).toString("ascii") === "PNG") return { data: buffer, mime: "image/png" };
  return null;
}

/** Les polices standard du PDF ne couvrent que Windows-1252 : les signes typographiques sont ramenés à leur forme simple. */
export function pdfSafe(value: string): string {
  return value
    .replace(/[‘’ʼ]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—−]/g, "-")
    .replace(/…/g, "...")
    .replace(/[   ]/g, " ")
    .replace(/[^\x20-\x7e¡-ÿ]/g, "");
}

export type SummaryPdfOptions = {
  portrait?: SummaryPortrait | null;
  reference?: string | null;
  generatedAt?: Date;
  /** Langue du PDF : français par défaut (fiche validée) ; « en » produit la version anglaise du même brouillon. */
  locale?: SummaryLocale;
};

const NAVY: [number, number, number] = [23, 55, 94];
const BLUE: [number, number, number] = [43, 108, 184];
const INK: [number, number, number] = [30, 41, 59];
const MUTED: [number, number, number] = [100, 116, 139];

const PHOTO_WIDTH = 35;
const PHOTO_HEIGHT = 45;

type SummarySection = "objective" | "profile" | "highlights" | "experiences" | "education" | "skills" | "availability" | "languages" | "documents";

/** Ordre des rubriques selon le destinataire (l'ordre « employeur » est celui de la fiche d'origine). Intitulés : placementSummaryLocale.ts. */
const RECIPIENT_ORDER: Record<SummaryRecipient, SummarySection[]> = {
  employeur: ["objective", "profile", "highlights", "experiences", "education", "skills", "availability", "languages", "documents"],
  admission: ["objective", "profile", "education", "languages", "highlights", "experiences", "skills", "availability", "documents"],
  placement: ["profile", "objective", "skills", "experiences", "education", "languages", "availability", "highlights", "documents"],
  autre: ["objective", "profile", "highlights", "experiences", "education", "skills", "languages", "availability", "documents"],
};

/** Version anglaise : libellés traduits ; texte libre conservé, sauf les fragments générés par le site et le pays reconnu. */
function localizeDraft(draft: PlacementSummaryDraft, locale: SummaryLocale): PlacementSummaryDraft {
  if (locale === "fr") return draft;
  const text = SUMMARY_PDF_TEXT[locale];
  const line = (value: string) => englishGeneratedText(value);
  const lines = (values?: string[]) => values?.map(line);
  return {
    ...draft,
    destination: englishCountryName(line(draft.destination)),
    procedure: englishProcedure(line(draft.procedure)),
    sector: line(draft.sector),
    experience: line(draft.experience),
    languages: line(draft.languages),
    profileSummary: line(draft.profileSummary),
    ...(draft.headline ? { headline: line(draft.headline) } : {}),
    ...(draft.highlights ? { highlights: lines(draft.highlights) } : {}),
    ...(draft.experiences ? { experiences: lines(draft.experiences) } : {}),
    ...(draft.education ? { education: lines(draft.education) } : {}),
    ...(draft.skills ? { skills: lines(draft.skills) } : {}),
    ...(draft.availability ? { availability: line(draft.availability) } : {}),
    ...(draft.objective ? { objective: line(draft.objective) } : {}),
    documents: draft.documents.map((document) => ({ type: text.documentTypes[document.type] ?? document.type, status: document.status })),
  };
}

export function buildPlacementSummaryPdf(sourceDraft: PlacementSummaryDraft, options: SummaryPdfOptions = {}): Buffer {
  const locale = summaryLocaleOrDefault(options.locale);
  const text = SUMMARY_PDF_TEXT[locale];
  const draft = localizeDraft(sourceDraft, locale);
  const pdf = new jsPDF({ unit: "mm", format: "a4" });
  const pageWidth = 210;
  const logo = loadBrandLogoSync();
  const letterhead: LetterheadOptions = {
    logoDataUri: logo?.dataUri,
    logoFormat: logo?.format,
    documentKind: `${text.documentKind}${text.titleSuffixes[sourceDraft.recipient ?? recipientFromProcedure(sourceDraft.procedure)]}`,
    reference: options.reference ?? null,
    locale,
    dateLabel: (options.generatedAt ?? new Date()).toLocaleDateString(text.dateLocale, { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Douala" }),
  };
  const layout = letterheadLayout(letterhead);
  const margin = layout.marginLeft;
  const bottom = layout.contentBottom;
  const portrait = options.portrait && detectPortrait(options.portrait.data) ? options.portrait : null;
  const textWidthFull = pageWidth - margin * 2;
  let y = 0;
  let page = 1;

  const ensureRoom = (needed: number) => {
    if (y + needed <= bottom) return;
    pdf.addPage();
    page += 1;
    y = layout.nextPageTop;
  };
  const write = (text: string, x: number, size: number, style: "normal" | "bold" | "italic", color: [number, number, number]) => {
    pdf.setFont("helvetica", style);
    pdf.setFontSize(size);
    pdf.setTextColor(...color);
    pdf.text(pdfSafe(text), x, y);
  };
  const paragraph = (text: string, size: number, width: number, lineHeight: number, color = INK, indent = 0) => {
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(size);
    const lines = pdf.splitTextToSize(pdfSafe(text), width - indent) as string[];
    for (const line of lines) {
      ensureRoom(lineHeight);
      pdf.setTextColor(...color);
      pdf.text(line, margin + indent, y);
      y += lineHeight;
    }
  };
  const sectionTitle = (title: string) => {
    ensureRoom(14);
    y += 4;
    write(title.toUpperCase(), margin, 8.5, "bold", BLUE);
    pdf.setDrawColor(203, 213, 225);
    pdf.line(margin, y + 1.5, pageWidth - margin, y + 1.5);
    y += 6.5;
  };

  // Le destinataire se lit sur le brouillon d'origine (procédure non traduite).
  const recipient: SummaryRecipient = sourceDraft.recipient ?? recipientFromProcedure(sourceDraft.procedure);
  const plan = { cardLabel: text.cardLabels[recipient], order: RECIPIENT_ORDER[recipient], titles: text.sectionTitles[recipient] };

  // Demi-carte d'identité : à gauche la carte (photo d'identité 35 x 45 mm si autorisée), à droite les faits du dossier et son état.
  const cardTop = layout.firstPageTop + 1;
  const cardWidth = textWidthFull / 2 - 2;
  const stripHeight = 6;
  const cardHeight = stripHeight + 4 + PHOTO_HEIGHT + 4;
  pdf.setDrawColor(148, 163, 184);
  pdf.setLineWidth(0.3);
  pdf.roundedRect(margin, cardTop, cardWidth, cardHeight, 2, 2, "S");
  pdf.setFillColor(...NAVY);
  pdf.roundedRect(margin, cardTop, cardWidth, stripHeight, 2, 2, "F");
  pdf.rect(margin, cardTop + stripHeight - 2, cardWidth, 2, "F");
  y = cardTop + 4.1;
  write(`${text.candidateCard}  |  ${plan.cardLabel}`, margin + 3, 7, "bold", [255, 255, 255]);
  const photoX = margin + 4;
  const photoY = cardTop + stripHeight + 4;
  let photoDrawn = false;
  if (portrait) {
    try {
      const data = portrait.data.toString("base64");
      const format = portrait.mime === "image/png" ? "PNG" : "JPEG";
      const properties = pdf.getImageProperties(data);
      // Recadrage « couvrir » : la photo n'est jamais déformée ; le cadrage garde le haut du cliché (visage).
      const scale = Math.max(PHOTO_WIDTH / properties.width, PHOTO_HEIGHT / properties.height);
      const drawWidth = properties.width * scale;
      const drawHeight = properties.height * scale;
      pdf.saveGraphicsState();
      pdf.rect(photoX, photoY, PHOTO_WIDTH, PHOTO_HEIGHT, null);
      pdf.clip();
      pdf.discardPath();
      pdf.addImage(data, format, photoX + (PHOTO_WIDTH - drawWidth) / 2, photoY + (PHOTO_HEIGHT - drawHeight) * 0.2, drawWidth, drawHeight, undefined, "FAST");
      pdf.restoreGraphicsState();
      photoDrawn = true;
    } catch {
      // Photo illisible : la carte reste complète, avec le cadre vide.
    }
  }
  pdf.setDrawColor(148, 163, 184);
  pdf.setLineWidth(0.3);
  if (photoDrawn) {
    pdf.rect(photoX, photoY, PHOTO_WIDTH, PHOTO_HEIGHT, "S");
  } else {
    pdf.setFillColor(241, 245, 249);
    pdf.setLineDashPattern([1.2, 1.2], 0);
    pdf.rect(photoX, photoY, PHOTO_WIDTH, PHOTO_HEIGHT, "FD");
    pdf.setLineDashPattern([], 0);
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(6.5);
    pdf.setTextColor(...MUTED);
    pdf.text(text.photoMissing, photoX + PHOTO_WIDTH / 2, photoY + PHOTO_HEIGHT / 2 - 1, { align: "center" });
  }
  const cardTextX = photoX + PHOTO_WIDTH + 4;
  const cardTextWidth = cardWidth - (cardTextX - margin) - 3;
  y = photoY + 5;
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(14);
  pdf.setTextColor(...NAVY);
  for (const line of (pdf.splitTextToSize(pdfSafe(draft.identity), cardTextWidth) as string[]).slice(0, 2)) { pdf.text(line, cardTextX, y); y += 6; }
  y += 0.5;
  if (draft.headline) {
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(9);
    pdf.setTextColor(...INK);
    for (const line of (pdf.splitTextToSize(pdfSafe(draft.headline), cardTextWidth) as string[]).slice(0, 4)) { pdf.text(line, cardTextX, y); y += 4.2; }
  }
  y += 0.5;
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(7.5);
  pdf.setTextColor(...MUTED);
  for (const line of (pdf.splitTextToSize(pdfSafe([draft.destination, draft.sector].filter(Boolean).join("  |  ")), cardTextWidth) as string[]).slice(0, 3)) { pdf.text(line, cardTextX, y); y += 3.6; }

  // Moitié droite : destinataire, procédure, état du dossier (calculé depuis les pièces réelles, jamais saisi à la main).
  const sideX = margin + cardWidth + 6;
  const sideWidth = textWidthFull - cardWidth - 6;
  y = cardTop + 4;
  write(text.recipientHeading, sideX, 7, "bold", BLUE);
  y += 5;
  write(text.recipientLabels[recipient], sideX, 12, "bold", NAVY);
  y += 6;
  write(text.procedureHeading, sideX, 7, "bold", BLUE);
  y += 4.2;
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(9);
  pdf.setTextColor(...INK);
  for (const line of (pdf.splitTextToSize(pdfSafe(draft.procedure), sideWidth) as string[]).slice(0, 2)) { pdf.text(line, sideX, y); y += 4.2; }
  const totalDocuments = draft.documents.length;
  const validatedDocuments = draft.documents.filter((document) => document.status === "Validé").length;
  const complete = totalDocuments > 0 && validatedDocuments === totalDocuments;
  const bannerText = complete ? text.bannerComplete(totalDocuments) : totalDocuments > 0 ? text.bannerInProgress(validatedDocuments, totalDocuments) : text.bannerCollecting;
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(8.5);
  const bannerLines = pdf.splitTextToSize(pdfSafe(bannerText), sideWidth - 6) as string[];
  const bannerHeight = bannerLines.length * 4 + 4;
  const bannerTop = cardTop + cardHeight - bannerHeight;
  pdf.setFillColor(...(complete ? ([220, 252, 231] as [number, number, number]) : ([254, 243, 199] as [number, number, number])));
  pdf.roundedRect(sideX, bannerTop, sideWidth, bannerHeight, 1.5, 1.5, "F");
  pdf.setTextColor(...(complete ? ([21, 128, 61] as [number, number, number]) : ([180, 83, 9] as [number, number, number])));
  bannerLines.forEach((line, index) => pdf.text(line, sideX + 3, bannerTop + 5 + index * 4));
  y = cardTop + cardHeight + 2;

  // Rubriques : l'ordre et les intitulés dépendent du destinataire ; une rubrique sans contenu n'est jamais imprimée.
  const bulletList = (lines: string[]) => {
    for (const line of lines) {
      ensureRoom(6);
      write("-", margin, 10, "bold", BLUE);
      paragraph(line, 10, textWidthFull, 5, INK, 4);
      y += 0.8;
    }
  };
  const sections: Record<SummarySection, () => void> = {
    objective: () => { if (draft.objective) { sectionTitle(plan.titles.objective); paragraph(draft.objective, 10, textWidthFull, 5, INK); } },
    profile: () => { sectionTitle(text.profile); paragraph(draft.profileSummary, 10, textWidthFull, 5, INK); },
    highlights: () => { if (draft.highlights?.length) { sectionTitle(text.highlights); bulletList(draft.highlights); } },
    experiences: () => { if (draft.experiences?.length) { sectionTitle(plan.titles.experiences); bulletList(draft.experiences); } },
    education: () => { if (draft.education?.length) { sectionTitle(plan.titles.education); bulletList(draft.education); } },
    skills: () => { if (draft.skills?.length) { sectionTitle(text.skills); paragraph(draft.skills.join("  |  "), 10, textWidthFull, 5, INK); } },
    availability: () => { if (draft.availability) { sectionTitle(plan.titles.availability); paragraph(draft.availability, 10, textWidthFull, 5, INK); } },
    languages: () => {
      sectionTitle(text.experienceAndLanguages);
      const colon = locale === "fr" ? " : " : ": ";
      paragraph(`${text.experienceLabel}${colon}${draft.experience}`, 10, textWidthFull, 5, INK);
      paragraph(`${text.languagesLabel}${colon}${draft.languages}`, 10, textWidthFull, 5, INK);
    },
    documents: () => {
      sectionTitle(plan.titles.documents);
      if (draft.documents.length === 0) {
        paragraph(text.noDocuments, 10, textWidthFull, 5, MUTED);
      } else {
        // Deux colonnes : la liste des pièces tient sur la page au lieu de déborder sur une seconde page presque vide.
        const column = textWidthFull / 2;
        for (let index = 0; index < draft.documents.length; index += 2) {
          ensureRoom(5.5);
          draft.documents.slice(index, index + 2).forEach((document, offset) => {
            const x = margin + offset * column;
            const statusX = x + Math.min(55, column - 22);
            pdf.setFont("helvetica", "normal"); pdf.setFontSize(10);
            const label = (pdf.splitTextToSize(pdfSafe(document.type), statusX - x - 3) as string[])[0] ?? "";
            write(label, x, 10, "normal", INK);
            write(text.documentStatuses[document.status] ?? document.status, statusX, 10, "bold", document.status === "Validé" ? [21, 128, 61] : document.status === "À corriger" ? [185, 28, 28] : [180, 83, 9]);
          });
          y += 5.5;
          // Mention de traduction sous la pièce (vérifiée ou traduite) : jamais le texte ni le fichier traduit.
          const pair = draft.documents.slice(index, index + 2);
          if (pair.some((document) => document.translation)) {
            pair.forEach((document, offset) => {
              if (!document.translation) return;
              pdf.setFont("helvetica", "italic"); pdf.setFontSize(8);
              const line = (pdf.splitTextToSize(pdfSafe(document.translation), column - 4) as string[])[0] ?? "";
              write(line, margin + offset * column, 8, "italic", MUTED);
            });
            y += 4;
          }
        }
      }
    },
  };
  for (const section of plan.order) sections[section]();

  y += 4;
  paragraph(text.contact, 8.5, textWidthFull, 4, MUTED);
  applyLetterhead(pdf, letterhead);

  return Buffer.from(pdf.output("arraybuffer"));
}
