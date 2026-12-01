/**
 * Un dossier est « qualifié » quand son pays de destination et son type de visa sont précis.
 * Aucun protocole ne peut être envoyé ou signé sur un dossier non qualifié (valeurs vides ou génériques comme « europe »).
 */
const GENERIC_DESTINATIONS = new Set(["europe", "afrique", "asie", "amerique", "monde", "international", "autre", "autres", "a preciser", "non precise", "non precisee", "inconnu", "n/a", "na", "tbd", "procedure non qualifiee", "non qualifiee", "non defini", "non definie", "test"]);
const GENERIC_VISA = new Set(["autre", "autres", "a preciser", "non precise", "non precisee", "inconnu", "n/a", "na", "tbd", "non qualifiee", "procedure non qualifiee", "non defini", "non definie", "visa", "test"]);

const normalise = (value: string | null | undefined) => (value ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9/ ]+/g, " ").replace(/\s+/g, " ").trim();

export type QualificationInput = { destination?: string | null; visaType?: string | null };

/** Phrase d'erreur lisible (ce qui manque), ou null si le dossier est qualifié. */
export function dossierQualificationError(input: QualificationInput): string | null {
  const destination = normalise(input.destination);
  const visa = normalise(input.visaType);
  const missing: string[] = [];
  if (!destination || GENERIC_DESTINATIONS.has(destination)) missing.push("le pays de destination");
  if (!visa || GENERIC_VISA.has(visa)) missing.push("le type de visa");
  if (missing.length === 0) return null;
  return `Dossier non qualifié : précisez ${missing.join(" et ")} avant d'envoyer ou de faire signer un protocole.`;
}
