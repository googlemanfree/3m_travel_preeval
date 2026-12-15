import { sql } from "drizzle-orm";
import { evaluations } from "../../drizzle/schema";
import { normalizeAgencyEmail } from "./agencyDossierEmail";

/**
 * Évaluation ↔ compte client par l'e-mail, sans tenir compte de la casse ni des espaces.
 *
 * Les comptes sont enregistrés en minuscules, mais l'évaluation gratuite gardait l'e-mail tel que tapé
 * (« Awa.Mbarga@Gmail.com »). Sur l'hébergement, la collation de la base est binaire : un `eq()` exact ne
 * retrouvait alors pas l'évaluation depuis Mon espace (pas de suivi d'évaluation, CV et compléments introuvables,
 * pièces du bilan absentes). Les nouvelles évaluations sont désormais enregistrées en minuscules ; ce prédicat
 * couvre aussi les anciennes lignes.
 *
 * Toute lecture « évaluations de cet e-mail » passe par ce prédicat — jamais `eq(evaluations.email, …)`.
 */
export function evaluationEmailMatches(email: string | null | undefined) {
  return sql`LOWER(TRIM(${evaluations.email})) = ${normalizeAgencyEmail(email)}`;
}
