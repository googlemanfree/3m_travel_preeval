/**
 * Classement des dossiers par pays et par type de procédure (liste des candidats de l'administration).
 *
 * Le type de procédure n'est pas une colonne : il est lu dans le libellé libre (« Canada RP », « Entrée Express »,
 * « Visa visiteur »…) par le même résolveur que le parcours, le reçu et le protocole (shared/procedureKind).
 * La base renvoie donc des effectifs par (pays, libellé), et ce module les regroupe par pays puis par type de procédure.
 * Le filtre « Type de procédure » s'appuie sur la même lecture : on retient les libellés qui donnent ce type.
 *
 * Calculs purs, sans base de données : testés dans server/classementPaysProcedure.test.ts.
 */
import { formatDestinationLabel } from "./dossierStages";
import { procedureKindLabel, resolveProcedureKind, type ProcedureKind } from "./procedureKind";

/** Ordre d'affichage des types de procédure (filtre et classement). */
export const PROCEDURE_KINDS = ["residence", "travail", "etudes", "visiteur", "famille", "evisa", "autre"] as const satisfies readonly ProcedureKind[];

export type ProcedureFilter = "all" | ProcedureKind;

export function isProcedureFilter(value: unknown): value is ProcedureFilter {
  return value === "all" || (PROCEDURE_KINDS as readonly string[]).includes(String(value));
}

/** Libellé court pour les pastilles et le filtre. */
export function procedureKindShortLabel(kind: ProcedureKind): string {
  switch (kind) {
    case "residence": return "Résidence permanente";
    case "travail": return "Travail";
    case "etudes": return "Études";
    case "visiteur": return "Visiteur";
    case "famille": return "Famille";
    case "evisa": return "e-Visa";
    default: return "À qualifier";
  }
}

/** Type de procédure d'un dossier de la liste (libellé « Non spécifié » = à qualifier). */
export function procedureKindOfVisa(visaType: string | null | undefined): ProcedureKind {
  const text = String(visaType ?? "").trim();
  if (!text || /^non sp[eé]cifi[eé]/i.test(text)) return "autre";
  return resolveProcedureKind(text);
}

/** Libellés (en minuscules) qui donnent ce type de procédure : sert au filtre côté base (LOWER(visa) IN …). */
export function visaLabelsOfKind(labels: ReadonlyArray<string | null | undefined>, kind: ProcedureKind): string[] {
  const result = new Set<string>();
  for (const label of labels) {
    const lower = String(label ?? "").trim().toLowerCase();
    if (procedureKindOfVisa(lower) === kind) result.add(lower);
  }
  return Array.from(result).sort();
}

/** « Canada », « canada », « CANADA » : un seul pays (même règle que shared/corridorStats.destinationKey). */
function destinationKey(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim() || "non-precisee";
}

/** Clé de regroupement d'un pays (casse et accents ignorés, « Non spécifiée » et vide confondus). */
export function countryKeyOf(destination: string | null | undefined): string {
  const raw = String(destination ?? "").trim();
  return /^non sp[eé]cifi[eé]e?$/i.test(raw) ? "non-precisee" : destinationKey(raw);
}

export type ClassificationInputRow = { destination: string | null | undefined; visa: string | null | undefined; count: number };

export type ClassificationProcedure = { kind: ProcedureKind; label: string; shortLabel: string; count: number };
export type ClassificationCountry = {
  key: string;
  /** Valeur à mettre dans le filtre « Destination » (même pays quelle que soit la casse). */
  label: string;
  total: number;
  procedures: ClassificationProcedure[];
};
export type DossierClassification = {
  countries: ClassificationCountry[];
  /** Effectifs par type de procédure, tous pays confondus. */
  procedureTotals: ClassificationProcedure[];
  total: number;
};

/** Regroupe les effectifs (pays, libellé) en pays → types de procédure. Pays triés du plus fourni au moins fourni, « Non spécifiée » en dernier. */
export function buildDossierClassification(rows: ClassificationInputRow[]): DossierClassification {
  type Bucket = { labels: Map<string, number>; total: number; kinds: Map<ProcedureKind, number> };
  const byCountry = new Map<string, Bucket>();
  const totals = new Map<ProcedureKind, number>();
  let total = 0;
  for (const row of rows) {
    const count = Number(row.count) || 0;
    if (count <= 0) continue;
    const raw = String(row.destination ?? "").trim();
    const key = countryKeyOf(raw);
    const kind = procedureKindOfVisa(row.visa);
    const bucket = byCountry.get(key) ?? { labels: new Map(), total: 0, kinds: new Map() };
    const label = key === "non-precisee" ? "Non spécifiée" : formatDestinationLabel(raw);
    bucket.labels.set(label, (bucket.labels.get(label) ?? 0) + count);
    bucket.total += count;
    bucket.kinds.set(kind, (bucket.kinds.get(kind) ?? 0) + count);
    byCountry.set(key, bucket);
    totals.set(kind, (totals.get(kind) ?? 0) + count);
    total += count;
  }
  const toProcedures = (kinds: Map<ProcedureKind, number>): ClassificationProcedure[] => PROCEDURE_KINDS
    .filter((kind) => (kinds.get(kind) ?? 0) > 0)
    .map((kind) => ({ kind, label: procedureKindLabel(kind), shortLabel: procedureKindShortLabel(kind), count: kinds.get(kind) ?? 0 }));
  const countries = Array.from(byCountry.entries()).map(([key, bucket]) => {
    // libellé le plus fréquent (« Canada » plutôt que « canada ») ; à égalité celui qui garde ses accents (« Québec »), puis l'ordre alphabétique
    const accents = (text: string) => text.normalize("NFD").length - text.length;
    const label = Array.from(bucket.labels.entries()).sort((a, b) => b[1] - a[1] || accents(b[0]) - accents(a[0]) || a[0].localeCompare(b[0], "fr"))[0][0];
    return { key, label, total: bucket.total, procedures: toProcedures(bucket.kinds) };
  }).sort((a, b) => {
    if ((a.key === "non-precisee") !== (b.key === "non-precisee")) return a.key === "non-precisee" ? 1 : -1;
    return b.total - a.total || a.label.localeCompare(b.label, "fr");
  });
  return { countries, procedureTotals: toProcedures(totals), total };
}

/** Comparaison du tri « Pays puis procédure » (même ordre que la base : pays, puis libellé, sans tenir compte de la casse ni des accents). */
export function compareCountryThenProcedure(left: { destination: string; visa: string }, right: { destination: string; visa: string }): number {
  return left.destination.toLowerCase().localeCompare(right.destination.toLowerCase(), "fr", { sensitivity: "base" })
    || left.visa.toLowerCase().localeCompare(right.visa.toLowerCase(), "fr", { sensitivity: "base" });
}
