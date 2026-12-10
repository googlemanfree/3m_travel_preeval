/**
 * Contrôle de cohérence « informations déclarées (CV, bilan, fiche) ↔ justificatifs réellement déposés ».
 *
 * Règles DÉTERMINISTES uniquement (aucune IA, aucune API payante). Le contrôle lit :
 *  - ce que le candidat a déclaré : compte, bilan d'évaluation, rubriques de la fiche synthèse (parcours, formation, langues) ;
 *  - les pièces du dossier : type, nom du fichier, statut de validation, dates éventuellement extraites ;
 *  - l'identité du passeport SAISIE PAR UN AGENT (jamais devinée) et le verdict « CV au nom du candidat » déjà calculé.
 *
 * Il ne lit PAS le contenu des scans (diplômes, attestations) : il ne peut donc pas prouver qu'une pièce est authentique
 * ni que son texte correspond au CV. Il le dit dans `limits`. Les alertes sont une aide à la décision réservée à
 * l'administration : elles ne contiennent jamais de coordonnées ni de numéro de pièce.
 */
import { comparePassportWithCandidate, nameTokens, normalizeFlexibleDate, passportExpiryStatus, type PassportIdentity } from "./passportIdentity";

export type CoherenceSeverity = "blocking" | "warning" | "info";
export type CoherenceCategory = "identite" | "formation" | "experience" | "langues" | "pieces";
export type CoherenceKind = "missing" | "orphan" | "mismatch" | "expired" | "overlap" | "rejected" | "requested" | "unverifiable";

export type CoherenceItem = {
  id: string;
  severity: CoherenceSeverity;
  category: CoherenceCategory;
  kind: CoherenceKind;
  message: string;
};

export type CoverageState = "verified" | "pending" | "missing" | "not_declared" | "orphan";
export type CoverageRow = { category: CoherenceCategory; label: string; declared: string; proofs: string[]; state: CoverageState };

export type CoherenceReport = {
  status: "ok" | "warnings" | "blocking";
  counts: Record<CoherenceSeverity, number>;
  items: CoherenceItem[];
  coverage: CoverageRow[];
  limits: string[];
  /** Pièces examinées (après dédoublonnage), pour l'affichage. */
  documentCount: number;
};

export type DocCategory = "passport" | "identity" | "cv" | "diploma" | "transcript" | "work" | "language" | "photo" | "police" | "other";

export type CoherenceDocument = {
  type?: string | null;
  name?: string | null;
  /** Statut brut (uploaded, pending, received, verified, approved, rejected, correction_required…). */
  status?: string | null;
  /** Dates extraites par le classement documentaire existant (si présentes). */
  expiryDate?: string | null;
  issueDate?: string | null;
  holderName?: string | null;
};

export type CoherenceInput = {
  account: { fullName?: string | null; dateOfBirth?: string | null };
  evaluation?: {
    fullName?: string | null;
    dateOfBirth?: string | null;
    educationLevel?: string | null;
    diplomaTitle?: string | null;
    fieldOfStudy?: string | null;
    graduationYear?: string | null;
    employmentStatus?: string | null;
    currentJobTitle?: string | null;
    yearsOfExperience?: string | null;
    languageTestsTaken?: string | null;
  } | null;
  /** Rubriques de la fiche synthèse (brouillon relu ou base). */
  draft?: { experiences?: string[]; education?: string[]; experience?: string | null; languages?: string | null } | null;
  documents: CoherenceDocument[];
  passportIdentity?: Pick<PassportIdentity, "surname" | "givenNames" | "dateOfBirth" | "expiryDate" | "plannedTravelDate"> | null;
  cvOwner?: { status: string; headerName?: string | null } | null;
  /** Pièces demandées (exigences du dossier 360) encore attendues ou refusées. */
  requested?: Array<{ documentType: string; status: string }>;
  today: Date;
};

// ---- Outils ---------------------------------------------------------------------------------------------------------

const fold = (value: unknown) => String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const isPlaceholder = (value: unknown) => { const v = fold(value); return !v || /^(a preciser|aucun|aucune|non|neant|none|no|n\/a|-|0)$/.test(v); };

const TYPE_CATEGORY: Record<string, DocCategory> = {
  passeport: "passport", passport: "passport",
  national_id: "identity", cni: "identity", extrait_naissance: "identity", birth_certificate: "identity", acte_naissance: "identity",
  cv: "cv",
  diplome: "diploma", diploma: "diploma", certificate: "diploma",
  releve_notes: "transcript", educational_transcript: "transcript",
  contrat: "work", employment_contract: "work", employment_letter: "work", attestation_travail: "work", certificat_travail: "work",
  language_test: "language",
  photo: "photo",
  casier_judiciaire: "police", police_clearance: "police",
};

const NAME_RULES: Array<[DocCategory, RegExp]> = [
  ["passport", /passe?port/],
  ["identity", /\bcni\b|carte (nationale )?d.?identite|national id|acte de naissance|extrait de naissance|birth certificate/],
  ["language", /\b(tcf|tef|ielts|delf|dalf|toefl|toeic|goethe|testdaf|telc|celpip|osd)\b|test de langue|language test/],
  ["transcript", /releve(s)? de notes|transcript|bulletin de notes/],
  ["work", /attestation (de travail|d.?emploi|de stage)|certificat de (travail|stage)|contrat|bulletin(s)? de (paie|salaire)|fiche(s)? de paie|work certificate|employment|reference letter|lettre de recommandation/],
  ["diploma", /dipl[oô]me|diploma|attestation de reussite|baccalaureat|\bbac\b|licence|bachelor|master|doctorat|\bbts\b|\bdut\b|\bhnd\b|\bcap\b|\bbepc?\b|probatoire|certificat d.?aptitude|degree/],
  ["police", /casier|police clearance|certificat de bonne conduite/],
  ["cv", /\bcv\b|curriculum|resume/],
  ["photo", /photo/],
];

/** Catégorie d'une pièce : le type enregistré prime ; le nom du fichier ne sert que si le type est générique (« autre »). */
export function documentCategory(doc: Pick<CoherenceDocument, "type" | "name">): DocCategory {
  const type = fold(doc.type).replace(/[\s-]+/g, "_");
  const byType = TYPE_CATEGORY[type];
  if (byType) return byType;
  const text = fold(`${doc.type ?? ""} ${doc.name ?? ""}`).replace(/[_-]+/g, " ");
  for (const [category, pattern] of NAME_RULES) if (pattern.test(text)) return category;
  return "other";
}

type DocState = "verified" | "pending" | "rejected";
export function documentState(status?: string | null): DocState {
  const s = fold(status);
  if (s === "verified" || s === "approved" || s === "valide") return "verified";
  if (s === "rejected" || s === "correction_required" || s === "refuse") return "rejected";
  return "pending";
}

const CATEGORY_LABEL: Record<DocCategory, string> = {
  passport: "Passeport", identity: "Pièce d'identité / acte de naissance", cv: "CV", diploma: "Diplôme / attestation de réussite",
  transcript: "Relevé de notes", work: "Justificatif d'emploi (attestation, contrat, bulletin de paie)", language: "Test de langue",
  photo: "Photo", police: "Casier judiciaire", other: "Autre pièce",
};

// ---- Niveaux de diplôme (déclaré ↔ nom de la pièce) -----------------------------------------------------------------

const LEVELS: Array<{ key: string; label: string; rank: number; pattern: RegExp }> = [
  { key: "doctorat", label: "Doctorat", rank: 8, pattern: /doctorat|\bphd\b|ph\.d/ },
  { key: "master", label: "Master / Bac+5", rank: 7, pattern: /master|\bmba\b|ingenieur|\bdess\b|\bdea\b|bac ?\+ ?5/ },
  { key: "licence", label: "Licence / Bachelor / Bac+3", rank: 6, pattern: /licence|bachelor|bac ?\+ ?3/ },
  { key: "bac2", label: "BTS / DUT / HND / Bac+2", rank: 5, pattern: /\bbts\b|\bdut\b|\bhnd\b|bac ?\+ ?2|\bdeug\b/ },
  { key: "bac", label: "Baccalauréat", rank: 4, pattern: /baccalaureat|\bbac\b(?! ?\+)|gce ?a|advanced level/ },
  { key: "secondaire", label: "CAP / BEPC / Probatoire", rank: 3, pattern: /\bcap\b|\bbep\b|\bbepc\b|probatoire|gce ?o|ordinary level/ },
];

export function diplomaLevels(text: string): Array<{ key: string; label: string; rank: number }> {
  const t = fold(text).replace(/[_-]+/g, " ");
  return LEVELS.filter((level) => level.pattern.test(t)).map(({ key, label, rank }) => ({ key, label, rank }));
}

// ---- Périodes d'emploi ----------------------------------------------------------------------------------------------

const MONTHS: Record<string, number> = {
  janv: 1, jan: 1, janvier: 1, january: 1, fevr: 2, fev: 2, fevrier: 2, feb: 2, february: 2, mars: 3, mar: 3, march: 3,
  avr: 4, avril: 4, apr: 4, april: 4, mai: 5, may: 5, juin: 6, jun: 6, june: 6, juil: 7, juillet: 7, jul: 7, july: 7,
  aout: 8, aug: 8, august: 8, sept: 9, sep: 9, septembre: 9, september: 9, oct: 10, octobre: 10, october: 10,
  nov: 11, novembre: 11, november: 11, dec: 12, decembre: 12, december: 12,
};
const MONTH_WORD = Object.keys(MONTHS).sort((a, b) => b.length - a.length).join("|");
const DATE_PART = `(?:(?:(\\d{1,2})[/.])|(?:(${MONTH_WORD})\\.?\\s+))?((?:19|20)\\d{2})`;
const ONGOING = "present|presente|aujourd.?hui|actuel(?:lement)?|en cours|ce jour|now|today|current|a ce jour";
const PERIOD_RE = new RegExp(`${DATE_PART}\\s*(?:[–—-]+|\\bau\\b|\\bto\\b|\\ba\\b)\\s*(?:${DATE_PART}|(${ONGOING}))`);

export type Period = { start: number; end: number; ongoing: boolean; label: string };

/** Période « 2018 – 2021 », « 03/2019 - présent », « janv. 2018 – mars 2020 » (mois de début = janvier, de fin = décembre par défaut). */
export function parsePeriod(line: string, today: Date): Period | null {
  const text = fold(line);
  const match = PERIOD_RE.exec(text);
  if (!match) return null;
  const month = (num?: string, word?: string, fallback = 1) => (num ? Math.min(12, Math.max(1, Number(num))) : word ? MONTHS[word] ?? fallback : fallback);
  const start = Number(match[3]) * 12 + month(match[1], match[2], 1) - 1;
  const ongoing = Boolean(match[7]);
  const end = ongoing ? today.getUTCFullYear() * 12 + today.getUTCMonth() : Number(match[6]) * 12 + month(match[4], match[5], 12) - 1;
  return { start, end, ongoing, label: match[0] };
}

const monthLabel = (value: number) => `${String((value % 12) + 1).padStart(2, "0")}/${Math.floor(value / 12)}`;
const shortLine = (line: string) => { const head = line.split(/\s:\s/)[0].trim(); return head.length > 90 ? `${head.slice(0, 87)}…` : head; };

function mergedMonths(periods: Period[]): number {
  const sorted = [...periods].filter((p) => p.end >= p.start).sort((a, b) => a.start - b.start);
  let total = 0, curStart = -1, curEnd = -1;
  for (const p of sorted) {
    if (p.start > curEnd + 1) { if (curEnd >= curStart && curStart >= 0) total += curEnd - curStart + 1; curStart = p.start; curEnd = p.end; }
    else curEnd = Math.max(curEnd, p.end);
  }
  if (curStart >= 0) total += curEnd - curStart + 1;
  return total;
}

function birthYear(...values: Array<string | null | undefined>): number | null {
  for (const value of values) {
    const iso = normalizeFlexibleDate(value);
    if (iso) return Number(iso.slice(0, 4));
  }
  return null;
}

function sameName(a?: string | null, b?: string | null): boolean | null {
  const ta = nameTokens(a), tb = nameTokens(b);
  if (ta.length === 0 || tb.length === 0) return null;
  const sa = new Set(ta), sb = new Set(tb);
  return ta.every((t) => sb.has(t)) || tb.every((t) => sa.has(t)) || ta.filter((t) => sb.has(t)).length >= 2;
}

export const COHERENCE_LIMITS = [
  "Le contenu des scans (diplômes, attestations, relevés) n'est pas lu : le contrôle rapproche le type de pièce, le nom du fichier et le statut de validation. Seul un agent peut confirmer qu'une pièce correspond à l'information déclarée.",
  "L'authenticité d'une pièce (falsification, établissement réel, signature) n'est jamais vérifiée automatiquement.",
  "Le nom et la date de naissance du passeport ne sont comparés que s'ils ont été saisis par un agent (bloc « Identité du passeport »).",
  "Les périodes d'emploi ne sont contrôlées que si elles sont écrites dans le parcours (ex. « 2018 – 2021 », « 03/2019 – présent »).",
  "Les dates d'expiration ne sont connues que pour le passeport saisi et les pièces dont la date a été extraite au classement.",
];

// ---- Moteur ---------------------------------------------------------------------------------------------------------

export function buildCoherenceReport(input: CoherenceInput): CoherenceReport {
  const items: CoherenceItem[] = [];
  const push = (item: CoherenceItem) => { if (!items.some((existing) => existing.id === item.id)) items.push(item); };
  const today = input.today;
  const todayIso = today.toISOString().slice(0, 10);
  const currentYear = today.getUTCFullYear();
  const evaluation = input.evaluation ?? {};

  // Pièces classées ; un même fichier vu par plusieurs sources (espace candidat, 360, agence) n'est compté qu'une fois.
  const seen = new Set<string>();
  const docs = input.documents
    .map((doc) => ({ ...doc, category: documentCategory(doc), state: documentState(doc.status), label: String(doc.name || doc.type || "Pièce").trim() }))
    .filter((doc) => { const key = `${doc.category}|${fold(doc.label)}|${doc.state}`; if (seen.has(key)) return false; seen.add(key); return true; });
  const usable = (category: DocCategory) => docs.filter((doc) => doc.category === category && doc.state !== "rejected");
  const rejectedOnly = (category: DocCategory) => docs.some((doc) => doc.category === category) && usable(category).length === 0;
  const proofState = (list: typeof docs): CoverageState => (list.some((doc) => doc.state === "verified") ? "verified" : list.length ? "pending" : "missing");
  const proofNames = (list: typeof docs) => list.map((doc) => `${doc.label} (${doc.state === "verified" ? "validée" : "en vérification"})`);

  // ---------- Identité ----------
  const passports = usable("passport");
  const accountName = input.account.fullName;
  const accountBirth = input.account.dateOfBirth;
  const pid = input.passportIdentity ?? null;
  if (pid) {
    for (const discrepancy of comparePassportWithCandidate({ fullName: accountName, dateOfBirth: accountBirth || evaluation.dateOfBirth }, pid)) {
      push({ id: `identite-passeport-${discrepancy.field}`, severity: "blocking", category: "identite", kind: "mismatch", message: discrepancy.message });
    }
    const expiry = passportExpiryStatus(pid.expiryDate, today, pid.plannedTravelDate);
    if (expiry.status === "expired") push({ id: "identite-passeport-expire", severity: "blocking", category: "identite", kind: "expired", message: expiry.message });
    else if (expiry.status === "too_short") push({ id: "identite-passeport-validite", severity: "warning", category: "identite", kind: "expired", message: expiry.message });
  } else if (passports.length > 0) {
    push({ id: "identite-passeport-non-saisi", severity: "info", category: "identite", kind: "unverifiable", message: "Passeport déposé mais identité non saisie : nom, date de naissance et expiration ne peuvent pas être comparés. Renseignez le bloc « Identité du passeport »." });
  }
  if (passports.length === 0) {
    push({ id: "identite-passeport-manquant", severity: "warning", category: "identite", kind: rejectedOnly("passport") ? "rejected" : "missing", message: rejectedOnly("passport") ? "Passeport refusé et non remplacé : identité non justifiée." : "Aucun passeport déposé : l'identité déclarée n'est pas justifiée." });
  }
  if (evaluation.fullName && sameName(accountName, evaluation.fullName) === false) {
    push({ id: "identite-nom-bilan", severity: "warning", category: "identite", kind: "mismatch", message: `Nom du compte « ${accountName} » différent de celui du bilan « ${evaluation.fullName} » : à confirmer avec le candidat.` });
  }
  const accountBirthIso = normalizeFlexibleDate(accountBirth);
  const evalBirthIso = normalizeFlexibleDate(evaluation.dateOfBirth);
  if (accountBirthIso && evalBirthIso && accountBirthIso !== evalBirthIso) {
    push({ id: "identite-naissance-bilan", severity: "warning", category: "identite", kind: "mismatch", message: `Date de naissance du compte (${accountBirthIso}) différente de celle du bilan (${evalBirthIso}).` });
  }
  if (input.cvOwner?.status === "mismatch") {
    push({ id: "identite-cv-autre-nom", severity: "blocking", category: "identite", kind: "mismatch", message: `Le CV déposé semble porter un autre nom${input.cvOwner.headerName ? ` (« ${input.cvOwner.headerName} »)` : ""} que celui du dossier : vérifiez qu'il s'agit bien du CV du candidat.` });
  } else if (input.cvOwner && (input.cvOwner.status === "unreadable" || input.cvOwner.status === "not_pdf")) {
    push({ id: "identite-cv-illisible", severity: "info", category: "identite", kind: "unverifiable", message: "CV non lisible automatiquement (scan ou image) : le nom en tête du CV n'a pas pu être comparé au dossier." });
  }
  // Pièces dont le titulaire ou l'expiration a été extrait au classement.
  for (const doc of docs) {
    if (doc.state === "rejected") continue;
    if (doc.holderName && sameName(accountName, doc.holderName) === false) {
      push({ id: `piece-titulaire-${fold(doc.label)}`, severity: doc.category === "passport" || doc.category === "identity" ? "blocking" : "warning", category: doc.category === "passport" || doc.category === "identity" ? "identite" : "pieces", kind: "mismatch", message: `« ${doc.label} » : titulaire lu « ${doc.holderName} », différent du nom du dossier « ${accountName} ».` });
    }
    const expiry = normalizeFlexibleDate(doc.expiryDate);
    if (expiry && expiry < todayIso) {
      const isId = doc.category === "passport" || doc.category === "identity";
      push({ id: `piece-expiree-${fold(doc.label)}`, severity: isId ? "blocking" : "warning", category: isId ? "identite" : "pieces", kind: "expired", message: `« ${doc.label} » est expirée depuis le ${expiry} : une pièce en cours de validité est à demander.` });
    }
    const issued = normalizeFlexibleDate(doc.issueDate);
    if (doc.category === "language" && issued) {
      const ageDays = (today.getTime() - Date.parse(`${issued}T00:00:00Z`)) / 86_400_000;
      if (ageDays > 730) push({ id: `langue-test-ancien-${fold(doc.label)}`, severity: "warning", category: "langues", kind: "expired", message: `« ${doc.label} » date du ${issued} (plus de 2 ans) : la plupart des tests (TCF, TEF, IELTS…) ne sont plus acceptés après 2 ans.` });
    }
  }

  // ---------- Formation ----------
  const educationLines = (input.draft?.education ?? []).map((line) => line.trim()).filter(Boolean);
  const declaredDiploma = [evaluation.diplomaTitle, evaluation.educationLevel, evaluation.fieldOfStudy].filter((v) => !isPlaceholder(v)).join(" ");
  const educationDeclared = educationLines.length > 0 || Boolean(declaredDiploma);
  const diplomas = usable("diploma");
  const transcripts = usable("transcript");
  const educationText = [declaredDiploma, ...educationLines].join(" · ");
  if (educationDeclared && diplomas.length === 0) {
    push({ id: "formation-justificatif-manquant", severity: "warning", category: "formation", kind: rejectedOnly("diploma") ? "rejected" : "missing", message: `Formation déclarée (${shortLine(educationText)}) sans diplôme ni attestation de réussite ${rejectedOnly("diploma") ? "valable (pièce refusée non remplacée)" : "déposé"}.${transcripts.length ? " Un relevé de notes existe mais ne remplace pas le diplôme." : ""}` });
  } else if (educationLines.length > 1 && diplomas.length < educationLines.length) {
    push({ id: "formation-justificatifs-partiels", severity: "warning", category: "formation", kind: "missing", message: `${educationLines.length} formations déclarées dans la fiche, ${diplomas.length} diplôme(s) déposé(s) : vérifiez que chaque formation citée est justifiée.` });
  }
  if (!educationDeclared && diplomas.length > 0) {
    push({ id: "formation-piece-sans-declaration", severity: "info", category: "formation", kind: "orphan", message: `Diplôme déposé (${diplomas.map((d) => d.label).join(", ")}) sans formation déclarée dans la fiche ni le bilan : complétez la rubrique « Formation » si pertinent.` });
  }
  const declaredLevels = diplomaLevels(educationText);
  const docLevels = diplomaLevels(diplomas.map((d) => d.label).join(" "));
  if (declaredLevels.length && docLevels.length) {
    const highest = declaredLevels.reduce((a, b) => (b.rank > a.rank ? b : a));
    if (!docLevels.some((level) => level.key === highest.key)) {
      push({ id: "formation-niveau-different", severity: "warning", category: "formation", kind: "mismatch", message: `Diplôme le plus élevé déclaré : ${highest.label}. D'après le nom des fichiers, les pièces déposées évoquent : ${docLevels.map((l) => l.label).join(", ")}. Vérifiez que le diplôme déclaré est bien justifié.` });
    }
  }
  const birth = birthYear(pid?.dateOfBirth, accountBirth, evaluation.dateOfBirth);
  const graduationYears = [evaluation.graduationYear, ...educationLines]
    .flatMap((value) => Array.from(String(value ?? "").matchAll(/\b((?:19|20)\d{2})\b/g)).map((m) => Number(m[1])));
  for (const year of Array.from(new Set(graduationYears))) {
    if (year > currentYear) push({ id: `formation-annee-future-${year}`, severity: "warning", category: "formation", kind: "mismatch", message: `Année de formation ${year} postérieure à aujourd'hui : formation en cours ? Le justificatif attendu est alors une attestation d'inscription, pas un diplôme.` });
    if (birth && year - birth < 15) push({ id: `formation-age-${year}`, severity: "warning", category: "formation", kind: "mismatch", message: `Formation datée de ${year}, soit à ${year - birth} ans d'après la date de naissance : date à vérifier.` });
  }

  // ---------- Expérience ----------
  const experienceLines = (input.draft?.experiences ?? []).map((line) => line.trim()).filter(Boolean);
  const yearsRaw = evaluation.yearsOfExperience || input.draft?.experience || "";
  const yearsMatch = /(\d+(?:[.,]\d+)?)/.exec(String(yearsRaw));
  const declaredYears = yearsMatch ? Number(yearsMatch[1].replace(",", ".")) : null;
  const experienceDeclared = experienceLines.length > 0 || (declaredYears !== null && declaredYears > 0) || !isPlaceholder(evaluation.currentJobTitle);
  const workProofs = usable("work");
  if (experienceDeclared && workProofs.length === 0) {
    push({ id: "experience-justificatif-manquant", severity: "warning", category: "experience", kind: rejectedOnly("work") ? "rejected" : "missing", message: `Expérience déclarée (${declaredYears ? `${declaredYears} an(s)` : shortLine(experienceLines[0] || String(evaluation.currentJobTitle || ""))}) sans attestation de travail, contrat ni bulletin de paie ${rejectedOnly("work") ? "valable (pièce refusée non remplacée)" : "déposé"}.` });
  } else if (experienceLines.length > 1 && workProofs.length < experienceLines.length) {
    push({ id: "experience-justificatifs-partiels", severity: "info", category: "experience", kind: "missing", message: `${experienceLines.length} postes déclarés, ${workProofs.length} justificatif(s) d'emploi déposé(s) : les employeurs demandent souvent une attestation par poste.` });
  }
  if (!experienceDeclared && workProofs.length > 0) {
    push({ id: "experience-piece-sans-declaration", severity: "info", category: "experience", kind: "orphan", message: `Justificatif d'emploi déposé (${workProofs.map((d) => d.label).join(", ")}) sans expérience déclarée : complétez le parcours si pertinent.` });
  }
  const periods: Array<Period & { line: string }> = [];
  for (const line of experienceLines) {
    const period = parsePeriod(line, today);
    if (!period) continue;
    periods.push({ ...period, line });
    const nowMonth = currentYear * 12 + today.getUTCMonth();
    if (period.end < period.start) push({ id: `experience-dates-inversees-${fold(shortLine(line))}`, severity: "warning", category: "experience", kind: "mismatch", message: `« ${shortLine(line)} » : la date de fin précède la date de début.` });
    if (!period.ongoing && period.end > nowMonth) push({ id: `experience-fin-future-${fold(shortLine(line))}`, severity: "warning", category: "experience", kind: "mismatch", message: `« ${shortLine(line)} » : date de fin ${monthLabel(period.end)} postérieure à aujourd'hui.` });
    if (birth && Math.floor(period.start / 12) - birth < 14) push({ id: `experience-age-${fold(shortLine(line))}`, severity: "warning", category: "experience", kind: "mismatch", message: `« ${shortLine(line)} » commence en ${Math.floor(period.start / 12)}, à ${Math.floor(period.start / 12) - birth} ans d'après la date de naissance : date à vérifier.` });
  }
  for (let i = 0; i < periods.length; i += 1) {
    for (let j = i + 1; j < periods.length; j += 1) {
      const a = periods[i], b = periods[j];
      const overlap = Math.min(a.end, b.end) - Math.max(a.start, b.start) + 1;
      if (overlap > 6) push({ id: `experience-chevauchement-${i}-${j}`, severity: "warning", category: "experience", kind: "overlap", message: `Postes qui se chevauchent sur ${overlap} mois : « ${shortLine(a.line)} » et « ${shortLine(b.line)} ». Normal pour un temps partiel ou une mission parallèle, sinon à faire expliquer.` });
    }
  }
  if (periods.length && declaredYears !== null && declaredYears > 0) {
    const computed = mergedMonths(periods) / 12;
    if (Math.abs(computed - declaredYears) > 2) {
      push({ id: "experience-annees-ecart", severity: "warning", category: "experience", kind: "mismatch", message: `${declaredYears} an(s) d'expérience déclarés, mais les périodes du parcours totalisent environ ${computed.toFixed(1).replace(".", ",")} an(s).` });
    }
  }

  // ---------- Langues ----------
  const testsDeclared = !isPlaceholder(evaluation.languageTestsTaken) && !/^(pas encore|aucun test|non passe)/.test(fold(evaluation.languageTestsTaken));
  const languageDocs = usable("language");
  if (testsDeclared && languageDocs.length === 0) {
    push({ id: "langues-test-manquant", severity: "warning", category: "langues", kind: rejectedOnly("language") ? "rejected" : "missing", message: `Test de langue déclaré (${String(evaluation.languageTestsTaken).trim()}) sans attestation de résultat déposée.` });
  }
  if (!testsDeclared && languageDocs.length > 0) {
    push({ id: "langues-piece-sans-declaration", severity: "info", category: "langues", kind: "orphan", message: `Attestation de test de langue déposée (${languageDocs.map((d) => d.label).join(", ")}) sans test déclaré dans le bilan : mentionnez le résultat dans la rubrique « Langues » si pertinent.` });
  }

  // ---------- Pièces refusées et pièces demandées ----------
  for (const doc of docs) {
    if (doc.state !== "rejected") continue;
    if (usable(doc.category).length > 0) continue;
    push({ id: `piece-refusee-${doc.category}`, severity: "warning", category: "pieces", kind: "rejected", message: `${CATEGORY_LABEL[doc.category]} refusé(e) (« ${doc.label} ») et non remplacé(e).` });
  }
  for (const requirement of input.requested ?? []) {
    const status = fold(requirement.status);
    if (status !== "pending" && status !== "rejected") continue;
    const category = documentCategory({ type: requirement.documentType, name: requirement.documentType });
    if (category !== "other" && usable(category).length > 0) continue;
    push({ id: `piece-demandee-${fold(requirement.documentType)}`, severity: "warning", category: "pieces", kind: "requested", message: `Pièce demandée au candidat non reçue${status === "rejected" ? " (refusée)" : ""} : ${requirement.documentType.replace(/_/g, " ")}.` });
  }

  // ---------- Couverture déclaré ↔ déposé ----------
  const coverage: CoverageRow[] = [
    { category: "identite", label: "Identité", declared: accountName ? String(accountName) : "—", proofs: proofNames([...passports, ...usable("identity")]), state: proofState([...passports, ...usable("identity")]) },
    { category: "formation", label: "Formation", declared: educationDeclared ? shortLine(educationText) : "Non déclarée", proofs: proofNames([...diplomas, ...transcripts]), state: educationDeclared ? proofState(diplomas) : diplomas.length ? "orphan" : "not_declared" },
    { category: "experience", label: "Expérience", declared: experienceDeclared ? (declaredYears ? `${declaredYears} an(s)${experienceLines.length ? `, ${experienceLines.length} poste(s)` : ""}` : `${experienceLines.length || 1} poste(s)`) : "Non déclarée", proofs: proofNames(workProofs), state: experienceDeclared ? proofState(workProofs) : workProofs.length ? "orphan" : "not_declared" },
    { category: "langues", label: "Tests de langue", declared: testsDeclared ? String(evaluation.languageTestsTaken).trim() : "Aucun test déclaré", proofs: proofNames(languageDocs), state: testsDeclared ? proofState(languageDocs) : languageDocs.length ? "orphan" : "not_declared" },
  ];

  const order: Record<CoherenceSeverity, number> = { blocking: 0, warning: 1, info: 2 };
  items.sort((a, b) => order[a.severity] - order[b.severity]);
  const counts = { blocking: 0, warning: 0, info: 0 } as Record<CoherenceSeverity, number>;
  for (const item of items) counts[item.severity] += 1;
  return {
    status: counts.blocking > 0 ? "blocking" : counts.warning > 0 ? "warnings" : "ok",
    counts,
    items,
    coverage,
    limits: COHERENCE_LIMITS,
    documentCount: docs.length,
  };
}

/** Motif exigé pour valider ou transmettre une fiche malgré des alertes bloquantes. */
export const COHERENCE_OVERRIDE_MIN_CHARS = 15;

export function coherenceBlockingMessage(report: Pick<CoherenceReport, "counts" | "items">): string {
  const first = report.items.find((item) => item.severity === "blocking");
  return `Contrôle des justificatifs : ${report.counts.blocking} incohérence(s) bloquante(s)${first ? ` (${first.message})` : ""}. Corrigez le dossier, ou indiquez le motif de la levée (${COHERENCE_OVERRIDE_MIN_CHARS} caractères au moins) après vérification.`;
}
