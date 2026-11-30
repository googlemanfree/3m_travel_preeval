/**
 * Relecture automatique d'un bilan avant validation : attrape les restes d'un autre dossier (nom, pays, montant), un total qui ne
 * correspond pas aux critères et l'ancienne marque. Une ERREUR bloque la validation ; un AVERTISSEMENT est signalé à l'administrateur.
 * Module pur : même code dans l'éditeur (en direct) et sur le serveur (garde finale).
 */
import { bilanPlainText } from "./bilanContent";

export type ReviewLevel = "error" | "warning";
export type ReviewIssue = { level: ReviewLevel; code: string; message: string };
export type ReviewContext = { fullName: string; destinations?: Array<string | null | undefined>; expectedAmount?: number | null; /** E-mail du candidat : toute autre adresse (hors agence) dans le texte est signalée. */ email?: string | null };

const fold = (value: string | null | undefined) => String(value ?? "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase();
const tokensOf = (value: string) => fold(value).split(/[^a-z0-9]+/).filter((token) => token.length >= 2);
const decode = (value: string) => value.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim();

type ScoreRow = { label: string; score: number; max: number };

/** Lignes « libellé | n / m » des tableaux de scores (une liste par tableau). */
function scoreTables(html: string): Array<{ rows: ScoreRow[]; plain: Array<{ label: string; value: string }> }> {
  const tables: Array<{ rows: ScoreRow[]; plain: Array<{ label: string; value: string }> }> = [];
  for (const table of html.match(/<table\b[\s\S]*?<\/table>/g) ?? []) {
    const rows: ScoreRow[] = [];
    const plain: Array<{ label: string; value: string }> = [];
    for (const row of table.match(/<tr>[\s\S]*?<\/tr>/g) ?? []) {
      const cells = Array.from(row.matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/g), (match) => decode(match[1]));
      if (cells.length !== 2) continue;
      plain.push({ label: cells[0], value: cells[1] });
      const fraction = /^(\d{1,3})\s*\/\s*(\d{1,3})$/.exec(cells[1]);
      if (fraction) rows.push({ label: cells[0], score: Number(fraction[1]), max: Number(fraction[2]) });
    }
    if (plain.length) tables.push({ rows, plain });
  }
  return tables;
}

const TOTAL_LABEL = /^(?:note globale|total|score global)\b/i;
const SALUTATION = /\b(?:Cher|Chère|Chers|Chères|Dear)\s+(?:(?:Monsieur|Madame|Mademoiselle|Mme|Mr|Mrs|Ms|M\.)\s+)?(?!(?:Monsieur|Madame|Mademoiselle|Mme|Mr|Mrs|Ms)\b)([A-ZÀ-ÖØ-Þ][A-Za-zÀ-ÖØ-öø-ÿ'’-]+(?:\s+[A-ZÀ-ÖØ-Þ][A-Za-zÀ-ÖØ-öø-ÿ'’-]+){0,3})/g;
/** Mots qui suivent « Monsieur / Madame » sans être un nom de personne. */
const NOT_A_NAME = new Set(["le", "la", "les", "l", "de", "du", "des", "et", "ou", "directeur", "directrice", "president", "presidente", "responsable", "conseiller", "conseillere", "client", "cliente", "candidat", "candidate", "monsieur", "madame", "mademoiselle", "vous", "nous", "votre", "notre", "chef", "gerant", "gerante"]);
const TITLE = "(?:Monsieur|Madame|Mademoiselle|Mme|Mlle|M\\.|Mr|Mrs|Ms)";
/** Ligne « CLIENT : … », « CANDIDAT(E) : … », « NOM : … » (avec ou sans civilité). */
const LABELED_NAME = new RegExp(`^[ \\t•*-]*(?:CLIENT(?:E)?|CANDIDAT(?:E)?|B[ÉE]N[ÉE]FICIAIRE|DESTINATAIRE|NOM(?: ET PR[ÉE]NOMS?)?)[ \\t]*:[ \\t]*(?:${TITLE}[ \\t]+)?([^\\n|]{2,80})$`, "gim");
/** « Monsieur TEMNANG ISSA CLOVIS » : une civilité suivie d'au moins deux mots en majuscule initiale (hors mots courants). */
const TITLED_NAME = new RegExp(`\\b${TITLE}[ \\t]+((?:[A-ZÀ-ÖØ-Þ][A-Za-zÀ-ÖØ-öø-ÿ'’-]+)(?:[ \\t]+[A-ZÀ-ÖØ-Þ][A-Za-zÀ-ÖØ-öø-ÿ'’-]+)+)`, "g");

/** Noms de personnes que le texte désigne : « fort » = ligne « CLIENT : … » (c'est le client), « faible » = « Monsieur/Madame NOM Prénom » dans le texte (peut être un conseiller). */
export function namesAddressedIn(text: string): Array<{ name: string; strong: boolean }> {
  const found: Array<{ name: string; strong: boolean }> = [];
  for (const match of Array.from(text.matchAll(LABELED_NAME))) {
    const value = match[1].replace(/[.;,]+$/, "").trim();
    // une zone à compléter ou une valeur sans lettre n'est pas un nom
    if (/^\[|compl[ée]t|confirmer|xxx|\.\.\./i.test(value) || !/[A-Za-zÀ-ÿ]{2,}/.test(value)) continue;
    if (tokensOf(value).some((token) => !NOT_A_NAME.has(token))) found.push({ name: value, strong: true });
  }
  for (const match of Array.from(text.matchAll(TITLED_NAME))) {
    const words = match[1].split(/[ \t]+/).filter((word) => !NOT_A_NAME.has(fold(word)));
    if (words.length >= 2) found.push({ name: words.join(" "), strong: false });
  }
  return found;
}

/** Premier nom du texte qui ne partage AUCUN mot avec le candidat du dossier (les noms « forts » d'abord) ; null si tout concorde ou si rien n'est identifiable. */
export function foreignNameIn(text: string, fullName: string): { name: string; strong: boolean } | null {
  const own = new Set(tokensOf(fullName));
  if (own.size === 0) return null;
  const foreign = namesAddressedIn(text).filter(({ name }) => {
    const tokens = tokensOf(name).filter((token) => !NOT_A_NAME.has(token));
    return tokens.length > 0 && !tokens.some((token) => own.has(token));
  });
  return foreign.find((entry) => entry.strong) ?? foreign[0] ?? null;
}

const OLD_BRAND = /3M\s+TRAVEL\s*(?:&|ET|AND)\s*SERVICES/i;

export function reviewBilan(html: string, context: ReviewContext): ReviewIssue[] {
  const issues: ReviewIssue[] = [];
  const text = bilanPlainText(html);
  if (text.trim().length < 20) return issues;
  const own = new Set(tokensOf(context.fullName));

  // 1. Nom : le bilan doit s'adresser au candidat du dossier.
  for (const match of Array.from(text.matchAll(SALUTATION))) {
    const addressed = tokensOf(match[1]);
    if (addressed.length && own.size && !addressed.some((token) => own.has(token))) {
      issues.push({ level: "error", code: "name_mismatch", message: `Le bilan s'adresse à « ${match[1].trim()} » alors que le dossier est celui de « ${context.fullName} » : reste d'un autre dossier ?` });
      break;
    }
  }
  // Le bilan désigne un autre client (« CLIENT : Monsieur X », « Monsieur X Y ») : reste d'un autre dossier, jamais à envoyer.
  if (!issues.some((issue) => issue.code === "name_mismatch")) {
    const foreign = foreignNameIn(text, context.fullName);
    if (foreign?.strong) issues.push({ level: "error", code: "name_mismatch", message: `Le bilan désigne « ${foreign.name} » comme client alors que le dossier est celui de « ${context.fullName} » : bilan d'un autre client ?` });
    else if (foreign) issues.push({ level: "warning", code: "name_mention", message: `Le bilan mentionne « ${foreign.name} », qui n'est pas le candidat du dossier (« ${context.fullName} ») : vérifiez que ce n'est pas un reste d'un autre dossier.` });
  }
  if (text.length > 300 && own.size && !Array.from(own).some((token) => token.length >= 3 && fold(text).includes(token)) && !SALUTATION.test(text)) {
    issues.push({ level: "warning", code: "name_absent", message: "Le nom du candidat n'apparaît nulle part dans le bilan." });
  }
  SALUTATION.lastIndex = 0;

  // 2. Scores : chaque note ≤ son maximum, la note globale = somme des critères, le score affiché = la note globale.
  const tables = scoreTables(html);
  let headline: ScoreRow | null = null;
  let total: ScoreRow | null = null;
  for (const table of tables) {
    const totalRow = table.rows.find((row) => TOTAL_LABEL.test(row.label));
    const others = table.rows.filter((row) => row !== totalRow);
    for (const row of others) if (row.score > row.max) issues.push({ level: "error", code: "score_over_max", message: `« ${row.label} » : ${row.score} dépasse le maximum de ${row.max}.` });
    if (totalRow && others.length >= 2) {
      total = totalRow;
      const sum = others.reduce((acc, row) => acc + row.score, 0);
      const sumMax = others.reduce((acc, row) => acc + row.max, 0);
      if (sum !== totalRow.score || sumMax !== totalRow.max) issues.push({ level: "error", code: "score_total", message: `La note globale (${totalRow.score} / ${totalRow.max}) ne correspond pas à la somme des critères (${sum} / ${sumMax}).` });
    }
    const score = table.rows.find((row) => /^votre score$/i.test(row.label));
    if (score) headline = score;
  }
  if (headline && total && headline.score !== total.score) issues.push({ level: "error", code: "score_headline", message: `« Votre score » (${headline.score}) diffère de la note globale (${total.score}).` });

  // 3. Orientation et montant du dossier.
  const wanted = (context.destinations ?? []).map((value) => fold(value)).filter(Boolean);
  for (const table of tables) {
    const orientation = table.plain.find((row) => /^orientation principale$/i.test(row.label));
    if (orientation && wanted.length && !wanted.some((destination) => fold(orientation.value).includes(destination) || destination.includes(fold(orientation.value)))) {
      issues.push({ level: "warning", code: "destination_mismatch", message: `Orientation principale « ${orientation.value} » : le dossier vise « ${(context.destinations ?? []).filter(Boolean).join(", ")} ».` });
    }
    const amount = table.plain.find((row) => /^montant$/i.test(row.label));
    const typed = amount ? Number(amount.value.replace(/[^\d]/g, "")) : NaN;
    if (amount && Number.isFinite(typed) && typed > 0 && context.expectedAmount && typed !== context.expectedAmount) {
      issues.push({ level: "warning", code: "amount_mismatch", message: `Montant du bilan (${typed}) différent du montant du dossier (${context.expectedAmount}).` });
    }
  }

  // 3 bis. Adresse e-mail d'un autre client : donnée personnelle qui n'a rien à faire dans ce bilan (les adresses de l'agence sont admises).
  if (context.email) {
    const own = context.email.trim().toLowerCase();
    const foreignEmails = Array.from(new Set((text.match(/[\w.+-]+@[\w-]+\.[\w.-]+/g) ?? []).map((email) => email.toLowerCase().replace(/[.,;:!?)]+$/, "")).filter((email) => email !== own && !/@(?:[\w-]+\.)*3mtravelagency\.com$/.test(email))));
    if (foreignEmails.length) issues.push({ level: "warning", code: "foreign_email", message: `Le bilan contient l'adresse e-mail « ${foreignEmails[0]} »${foreignEmails.length > 1 ? ` (et ${foreignEmails.length - 1} autre(s))` : ""}, qui n'est pas celle du candidat : donnée d'un autre client ?` });
  }

  // 4. Ancienne marque et restes de rédaction.
  if (OLD_BRAND.test(text)) issues.push({ level: "warning", code: "old_brand", message: "L'ancien nom « 3M TRAVEL & SERVICES » figure encore dans le texte : la marque est « 3M TRAVEL AGENCY »." });
  if (/\b(?:lorem ipsum|todo|a completer|à compléter)\b/i.test(text)) issues.push({ level: "warning", code: "draft_marker", message: "Un marqueur de brouillon (« à compléter », « todo ») figure encore dans le texte." });
  return issues;
}
