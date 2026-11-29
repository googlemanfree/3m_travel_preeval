import { agencyEvaluationsFor } from "../shared/agencyEvaluations";

/** Toutes les évaluations de l'agence (une par pays et procédure prévus) : pour vérifier leur traduction. */
export function AGENCY_EVALUATION_RULES_FOR_TESTS() {
  const countries = ["Canada", "Belgique", "France", "Royaume-Uni", "États-Unis", "Suisse", "Portugal", "Australie", "Nouvelle-Zélande"];
  const procedures = ["Travail", "Visa d'études", "Résidence permanente"];
  const seen = new Map<string, ReturnType<typeof agencyEvaluationsFor>[number]>();
  for (const country of countries) for (const procedure of procedures) for (const def of agencyEvaluationsFor(country, procedure)) seen.set(`${country}:${def.key}:${def.level}`, def);
  return Array.from(seen.values());
}
