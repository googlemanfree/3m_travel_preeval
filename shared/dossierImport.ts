/**
 * Import en masse de dossiers (fichier CSV/TSV ou Excel) : lecture, correspondance des colonnes, contrôle ligne par ligne.
 * Fonctions pures (navigateur et tests). L'import réel passe ligne par ligne par la même procédure que le formulaire à l'unité.
 */
import { resolveDossierProcedureSelection } from "./dossierProcedureSelection";

export const MAX_IMPORT_ROWS = 100;

/** Découpe un texte CSV/TSV (séparateur « , », « ; » ou tabulation détecté sur la première ligne ; guillemets et retours à la ligne internes gérés). */
export function parseDelimited(input: string): string[][] {
  const text = input.replace(/^﻿/, "").replace(/\r\n?/g, "\n");
  const firstLine = text.split("\n", 1)[0] ?? "";
  const counts = { ";": firstLine.split(";").length, "\t": firstLine.split("\t").length, ",": firstLine.split(",").length };
  const delimiter = (Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0]) as "," | ";" | "\t";
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char === '"') { if (text[i + 1] === '"') { cell += '"'; i += 1; } else quoted = false; } else cell += char;
    } else if (char === '"' && cell === "") quoted = true;
    else if (char === delimiter) { row.push(cell); cell = ""; }
    else if (char === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += char;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows.map((r) => r.map((value) => value.trim())).filter((r) => r.some((value) => value !== ""));
}

const fold = (value: string) => value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

export type ImportField = "fullName" | "email" | "whatsapp" | "city" | "destinationCountry" | "projectType" | "documentsReceived" | "assignedToAdmin" | "depositDate" | "initialPaymentStatus";
const SYNONYMS: Record<ImportField, string[]> = {
  fullName: ["nom", "nom complet", "nom et prenom", "nom prenom", "full name", "fullname", "name", "candidat", "client"],
  email: ["email", "e mail", "mail", "courriel", "adresse mail", "adresse email", "adresse e mail"],
  whatsapp: ["whatsapp", "telephone", "tel", "phone", "mobile", "numero", "numero whatsapp", "contact"],
  city: ["ville", "city"],
  destinationCountry: ["pays", "destination", "pays de destination", "destination country", "country"],
  projectType: ["procedure", "projet", "type de projet", "type de visa", "visa", "type", "project type"],
  documentsReceived: ["pieces", "pieces remises", "documents", "documents remis", "documents recus"],
  assignedToAdmin: ["conseiller", "agent", "responsable", "assigne a"],
  depositDate: ["date de depot", "depot", "date depot", "date"],
  initialPaymentStatus: ["paiement", "statut paiement", "statut de paiement", "payment"],
};
export const IMPORT_FIELD_LABELS: Record<ImportField, string> = {
  fullName: "Nom complet", email: "E-mail", whatsapp: "WhatsApp", city: "Ville", destinationCountry: "Pays de destination", projectType: "Procédure", documentsReceived: "Pièces remises",
  assignedToAdmin: "Conseiller", depositDate: "Date de dépôt", initialPaymentStatus: "Paiement",
};
export const REQUIRED_IMPORT_FIELDS: ImportField[] = ["fullName", "email", "whatsapp", "destinationCountry", "projectType"];

/** Colonne du fichier → champ connu (null si la colonne n'est pas reconnue : elle est ignorée). */
export function mapHeaders(headers: string[]): Array<ImportField | null> {
  const used = new Set<ImportField>();
  return headers.map((header) => {
    const key = fold(header);
    const found = (Object.keys(SYNONYMS) as ImportField[]).find((field) => !used.has(field) && (SYNONYMS[field].includes(key) || fold(IMPORT_FIELD_LABELS[field]) === key));
    if (found) used.add(found);
    return found ?? null;
  });
}

export type ImportRow = {
  line: number; // numéro de ligne dans le fichier (l'en-tête est la ligne 1)
  values: { fullName: string; email: string; whatsapp: string; city: string; destinationCountry: string; projectType: string; documentsReceived: string; assignedToAdmin: string; depositDate: string; initialPaymentStatus: "unknown" | "pending" | "paid" };
  errors: string[];
  warnings: string[];
  resolved: { destination: string; visaType: string } | null;
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const paymentOf = (raw: string): ImportRow["values"]["initialPaymentStatus"] => {
  const key = fold(raw);
  if (/^(paye|payee|paid|oui|ok)$/.test(key)) return "paid";
  if (/^(en attente|attente|pending)$/.test(key)) return "pending";
  return "unknown";
};
/** « 28/11/2026 », « 2026-11-28 » ou numéro de série Excel → « 2026-11-28 » ; chaîne vide si illisible. */
export function normalizeImportDate(raw: string): string {
  const value = raw.trim();
  if (!value) return "";
  let match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (match) return `${match[1]}-${match[2]}-${match[3]}`;
  match = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(value);
  if (match) return `${match[3]}-${match[2].padStart(2, "0")}-${match[1].padStart(2, "0")}`;
  if (/^\d{5}(\.\d+)?$/.test(value)) return new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(value)) * 86_400_000).toISOString().slice(0, 10);
  return "";
}

/** Contrôle chaque ligne : champs obligatoires, e-mail, téléphone, pays reconnu du catalogue, doublon dans le fichier ou avec un dossier existant. */
export function buildImportRows(table: string[][], existingKeys: ReadonlySet<string> = new Set()): { rows: ImportRow[]; missingColumns: ImportField[]; ignoredColumns: string[]; truncated: boolean } {
  if (table.length === 0) return { rows: [], missingColumns: [...REQUIRED_IMPORT_FIELDS], ignoredColumns: [], truncated: false };
  const [headers, ...body] = table;
  const mapping = mapHeaders(headers);
  const present = new Set(mapping.filter((field): field is ImportField => Boolean(field)));
  const missingColumns = REQUIRED_IMPORT_FIELDS.filter((field) => !present.has(field));
  const ignoredColumns = headers.filter((_, index) => !mapping[index]);
  const seen = new Set<string>();
  const rows = body.slice(0, MAX_IMPORT_ROWS).map((cells, index): ImportRow => {
    const get = (field: ImportField) => {
      const at = mapping.indexOf(field);
      return at >= 0 ? (cells[at] ?? "").trim() : "";
    };
    const values: ImportRow["values"] = {
      fullName: get("fullName"), email: get("email").toLowerCase(), whatsapp: get("whatsapp"), city: get("city") || "Yaoundé", destinationCountry: get("destinationCountry"),
      projectType: get("projectType"), documentsReceived: get("documentsReceived"), assignedToAdmin: get("assignedToAdmin").toLowerCase(), depositDate: normalizeImportDate(get("depositDate")), initialPaymentStatus: paymentOf(get("initialPaymentStatus")),
    };
    const errors: string[] = [], warnings: string[] = [];
    if (values.fullName.length < 2) errors.push("Nom manquant.");
    if (!EMAIL.test(values.email)) errors.push("E-mail invalide.");
    if (values.whatsapp.replace(/\D/g, "").length < 5) errors.push("Numéro WhatsApp invalide.");
    if (!values.projectType) errors.push("Procédure manquante.");
    let resolved: ImportRow["resolved"] = null;
    if (!values.destinationCountry) errors.push("Pays de destination manquant.");
    else {
      const procedure = resolveDossierProcedureSelection({ destination: values.destinationCountry, visaType: values.projectType });
      if (!procedure.recognized || !procedure.destination) errors.push(`Pays « ${values.destinationCountry} » non reconnu du catalogue.`);
      else resolved = { destination: procedure.destination, visaType: procedure.visaType };
    }
    if (values.assignedToAdmin && !EMAIL.test(values.assignedToAdmin)) { warnings.push("Conseiller ignoré (e-mail invalide)."); values.assignedToAdmin = ""; }
    if (get("depositDate") && !values.depositDate) warnings.push("Date de dépôt illisible : la date du jour sera utilisée.");
    if (resolved && errors.length === 0) {
      const key = `${values.email}|${resolved.destination.toLowerCase()}`;
      if (seen.has(key)) errors.push("Doublon dans le fichier (même e-mail et même pays) : ligne ignorée.");
      else if (existingKeys.has(key)) errors.push("Un dossier existe déjà pour cet e-mail et ce pays : ligne ignorée.");
      seen.add(key);
    }
    return { line: index + 2, values, errors, warnings, resolved };
  });
  return { rows, missingColumns, ignoredColumns, truncated: body.length > MAX_IMPORT_ROWS };
}

export const IMPORT_TEMPLATE_CSV = [
  "Nom complet;E-mail;WhatsApp;Ville;Pays de destination;Procédure;Pièces remises;Conseiller;Date de dépôt;Paiement",
  "Awa Ndiaye;awa.ndiaye@exemple.cm;+237 655 00 00 00;Douala;Canada;Études;passeport, diplôme;conseiller@3mtravelagency.com;28/11/2026;en attente",
].join("\r\n");
