import { sql } from "drizzle-orm";
import { agencyDossiers, candidates } from "../../drizzle/schema";

/**
 * Rattachement dossier agence ↔ compte client par l'e-mail.
 *
 * Les comptes sont toujours en minuscules, mais l'e-mail d'un dossier agence est saisi à la main par l'équipe
 * (« Jean.Dupont@Gmail.com »). Sur l'hébergement, la collation peut être binaire : un `eq()` exact ne retrouvait
 * alors pas le dossier côté client, alors que l'administration (qui compare avec LOWER) voyait le compte rattaché.
 * Résultat : le client ne voyait ni son dossier, ni les pièces déposées par l'agence.
 *
 * Toute lecture « dossiers agence de ce compte » passe par ce prédicat, insensible à la casse et aux espaces.
 */
export function normalizeAgencyEmail(email: string | null | undefined): string {
  return String(email ?? "").trim().toLowerCase();
}

export function agencyEmailMatches(email: string | null | undefined) {
  return sql`LOWER(TRIM(${agencyDossiers.email})) = ${normalizeAgencyEmail(email)}`;
}

/** Compte client d'un dossier (agence ou en ligne) retrouvé par l'e-mail du dossier, sans tenir compte de la casse ni des espaces. */
export function candidateEmailMatches(email: string | null | undefined) {
  return sql`LOWER(TRIM(${candidates.email})) = ${normalizeAgencyEmail(email)}`;
}

/** Jointure dossier agence → compte client, insensible à la casse et aux espaces. */
export const agencyDossierCandidateJoin = sql`LOWER(TRIM(${candidates.email})) = LOWER(TRIM(${agencyDossiers.email}))`;
