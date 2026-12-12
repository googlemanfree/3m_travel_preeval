/**
 * Conversions par pays (administration) : visites des fiches pays → évaluations lancées → dossiers ouverts.
 * Module pur : le serveur charge les lignes (server/services/countryConversionsLoader.ts), le calcul est ici pour être testé.
 *
 *  - visites : ouvertures de la fiche /destinations/<pays> (une par navigateur, par pays et par jour, sans cookie ni adresse IP) ;
 *  - évaluations lancées : évaluations créées pendant la période, pays de destination déclaré ;
 *  - dossiers ouverts : dossiers en ligne payés et dossiers agence créés pendant la période.
 * Les trois chiffres sont des volumes de la même période, pas une cohorte suivie personne par personne : un taux > 100 % est
 * possible (par exemple un dossier ouvert à l'agence sans visite du site) et il est affiché tel quel, sans être arrondi à 100.
 */
import { destinationKey } from "./corridorStats";

export type ConversionInput = {
  visits: Array<{ country: string; count: number }>;
  evaluations: Array<{ country: string | null }>;
  dossiers: Array<{ country: string | null }>;
};

export type ConversionRow = {
  key: string;
  label: string;
  visits: number;
  evaluations: number;
  dossiers: number;
  /** Évaluations / visites, en % ; null sans visite. */
  visitToEvaluation: number | null;
  /** Dossiers / évaluations, en % ; null sans évaluation. */
  evaluationToDossier: number | null;
};

const pct = (num: number, den: number): number | null => (den > 0 ? Math.round((num / den) * 1000) / 10 : null);

/** « Canada », « canada », « CANADA » : un seul pays ; le libellé retenu est le plus fréquent (à égalité, le premier vu). */
export function buildCountryConversions(input: ConversionInput, options: { limit?: number } = {}): { rows: ConversionRow[]; totals: Omit<ConversionRow, "key" | "label">; unknownCountry: { evaluations: number; dossiers: number } } {
  const table = new Map<string, { labels: Map<string, number>; visits: number; evaluations: number; dossiers: number }>();
  const unknown = { evaluations: 0, dossiers: 0 };
  const entry = (raw: string, weight: number) => {
    const key = destinationKey(raw);
    const current = table.get(key) ?? { labels: new Map<string, number>(), visits: 0, evaluations: 0, dossiers: 0 };
    const label = raw.trim();
    current.labels.set(label, (current.labels.get(label) ?? 0) + weight);
    table.set(key, current);
    return current;
  };
  const known = (value: string | null | undefined): value is string => Boolean(value && destinationKey(value) !== "non-precisee" && !/^(autre|other|non sp[eé]cifi)/i.test(value.trim()));
  for (const visit of input.visits) if (known(visit.country) && visit.count > 0) entry(visit.country, visit.count).visits += visit.count;
  for (const evaluation of input.evaluations) {
    if (known(evaluation.country)) entry(evaluation.country, 1).evaluations += 1;
    else unknown.evaluations += 1;
  }
  for (const dossier of input.dossiers) {
    if (known(dossier.country)) entry(dossier.country, 1).dossiers += 1;
    else unknown.dossiers += 1;
  }
  const rows: ConversionRow[] = Array.from(table.entries()).map(([key, value]) => {
    const label = Array.from(value.labels.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ?? key;
    const pretty = label === label.toLowerCase() ? label.charAt(0).toUpperCase() + label.slice(1) : label;
    return { key, label: pretty, visits: value.visits, evaluations: value.evaluations, dossiers: value.dossiers, visitToEvaluation: pct(value.evaluations, value.visits), evaluationToDossier: pct(value.dossiers, value.evaluations) };
  });
  rows.sort((a, b) => b.dossiers - a.dossiers || b.evaluations - a.evaluations || b.visits - a.visits || a.label.localeCompare(b.label, "fr"));
  const visits = rows.reduce((sum, row) => sum + row.visits, 0);
  const evaluations = rows.reduce((sum, row) => sum + row.evaluations, 0) + unknown.evaluations;
  const dossiers = rows.reduce((sum, row) => sum + row.dossiers, 0) + unknown.dossiers;
  return {
    rows: rows.slice(0, options.limit ?? 60),
    totals: { visits, evaluations, dossiers, visitToEvaluation: pct(evaluations, visits), evaluationToDossier: pct(dossiers, evaluations) },
    unknownCountry: unknown,
  };
}

/** Nom de pays accepté par le compteur de visites public : lettres (accents compris), espaces, tirets, apostrophes, « & » ; 2 à 60 caractères. */
export function cleanVisitCountry(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.replace(/\s+/g, " ").trim();
  if (trimmed.length < 2 || trimmed.length > 60) return null;
  return /^[A-Za-zÀ-ÖØ-öø-ÿŒœ][A-Za-zÀ-ÖØ-öø-ÿŒœ '’.&-]*$/.test(trimmed) ? trimmed : null;
}
