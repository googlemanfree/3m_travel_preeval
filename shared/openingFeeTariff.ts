/**
 * Grille des frais d'ouverture par pays et par procédure, définie par l'agence (aucun montant n'est inventé ici).
 * Résolution du plus précis au plus général : pays + procédure, puis pays seul, puis procédure seule, puis le montant par défaut historique.
 * Le montant d'un dossier reste ajustable par l'administrateur et confirmé par écrit au candidat avant tout paiement.
 */

import { isValidOpeningFee, proposedOpeningFee } from "./openingFee";
import { resolveProcedureKind, type ProcedureKind } from "./procedureKind";

export type TariffEntry = {
  /** Pays tel qu'écrit dans le dossier (« Canada », « Luxembourg »…) ; vide : toutes les destinations. */
  country: string | null;
  /** Procédure ; vide : toutes les procédures de ce pays. */
  kind: ProcedureKind | null;
  amount: number;
};

export const TARIFF_KINDS: ProcedureKind[] = ["travail", "etudes", "visiteur", "famille", "residence", "evisa"];

const fold = (value: string | null | undefined): string => String(value ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

export function validateTariffs(entries: TariffEntry[]): string | null {
  const seen = new Set<string>();
  for (const entry of entries) {
    if (!isValidOpeningFee(entry.amount)) return `Montant invalide (${entry.amount}) : un entier entre 1 000 et 5 000 000 XAF.`;
    if (!entry.country && !entry.kind) return "Une ligne doit préciser un pays, une procédure, ou les deux.";
    if (entry.kind && !TARIFF_KINDS.includes(entry.kind)) return `Procédure inconnue : ${entry.kind}.`;
    const key = `${fold(entry.country)}|${entry.kind ?? ""}`;
    if (seen.has(key)) return `Deux lignes pour « ${entry.country ?? "tous pays"} · ${entry.kind ?? "toutes procédures"} » : une seule est possible.`;
    seen.add(key);
  }
  return null;
}

export function resolveOpeningFee(input: { visaType?: string | null; destination?: string | null; tariffs: TariffEntry[] }): { amount: number; source: "country_kind" | "country" | "kind" | "default" } {
  const kind = resolveProcedureKind(input.visaType);
  const country = fold(input.destination);
  const forKind = kind === "autre" ? null : kind;
  const find = (matchCountry: boolean, matchKind: boolean) => input.tariffs.find((entry) => {
    const countryOk = matchCountry ? Boolean(entry.country) && fold(entry.country) === country && country !== "" : !entry.country;
    const kindOk = matchKind ? Boolean(entry.kind) && entry.kind === forKind : !entry.kind;
    return countryOk && kindOk;
  });
  const exact = find(true, true);
  if (exact) return { amount: exact.amount, source: "country_kind" };
  const byCountry = find(true, false);
  if (byCountry) return { amount: byCountry.amount, source: "country" };
  const byKind = find(false, true);
  if (byKind) return { amount: byKind.amount, source: "kind" };
  return { amount: proposedOpeningFee(input.visaType), source: "default" };
}
