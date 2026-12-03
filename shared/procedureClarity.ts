/**
 * Destination ou procédure « générique » : valeurs techniques du formulaire (« autre », « immigration »…) qui ne désignent pas
 * une vraie procédure. Le candidat ne doit pas lire « autre · immigration » : on affiche « à confirmer » et on explique que la
 * liste de pièces est indicative tant que le conseiller n'a pas qualifié la procédure.
 */
const norm = (value: string | null | undefined) => (value ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

const GENERIC_DESTINATIONS = new Set(["", "autre", "autres", "other", "others", "non precise", "a definir", "a preciser", "inconnu", "indifferent"]);
const GENERIC_PROCEDURES = new Set(["", "autre", "autres", "other", "immigration", "non precise", "a definir", "a preciser", "inconnu", "general", "generique"]);

export const isGenericDestination = (destination: string | null | undefined) => GENERIC_DESTINATIONS.has(norm(destination));
export const isGenericProcedure = (procedure: string | null | undefined) => GENERIC_PROCEDURES.has(norm(procedure));

export const DESTINATION_TO_CONFIRM_LABEL = "Destination à confirmer";
export const PROCEDURE_TO_CONFIRM_LABEL = "Procédure à qualifier";

export type ProcedureClarity = {
  destinationLabel: string;
  procedureLabel: string;
  /** Vrai quand la destination ou la procédure n'est pas encore qualifiée. */
  needsConfirmation: boolean;
  /** Phrase à afficher au candidat quand needsConfirmation est vrai. */
  notice: string | null;
};

export function describeProcedureClarity(destination: string | null | undefined, procedure: string | null | undefined): ProcedureClarity {
  const genericDestination = isGenericDestination(destination);
  const genericProcedure = isGenericProcedure(procedure);
  const destinationLabel = genericDestination ? DESTINATION_TO_CONFIRM_LABEL : String(destination).trim();
  const procedureLabel = genericProcedure ? PROCEDURE_TO_CONFIRM_LABEL : String(procedure).trim();
  const missing = [genericDestination ? "la destination" : null, genericProcedure ? "le type de procédure" : null].filter(Boolean).join(" et ");
  return {
    destinationLabel,
    procedureLabel,
    needsConfirmation: genericDestination || genericProcedure,
    notice: missing
      ? `Votre dossier n'indique pas encore ${missing}. Votre liste de pièces est donc indicative : elle sera ajustée dès que votre conseiller aura qualifié la procédure (par exemple Canada travail, Canada études, Europe études). Aucun délai ni résultat n'est promis à ce stade.`
      : null,
  };
}
