/**
 * Variables des réponses types : {{nom_complet}}, {{pieces_manquantes}}… remplacées par les données du dossier ouvert.
 * Pas de variable « prénom » : la fiche ne distingue pas prénom et nom, et l'ordre varie selon les pays ; deviner exposerait à écrire le mauvais nom.
 * Une variable inconnue ou sans valeur n'est JAMAIS remplacée par du vide : elle reste visible et bloque l'envoi,
 * pour qu'un message ne parte pas avec « Bonjour , » ou une liste de pièces vide.
 */
export const MESSAGE_VARIABLES = [
  { key: "nom_complet", label: "Nom complet" },
  { key: "dossier", label: "Numéro de dossier" },
  { key: "destination", label: "Destination" },
  { key: "pieces_manquantes", label: "Liste des pièces manquantes ou à remplacer" },
  { key: "nb_pieces", label: "Nombre de pièces manquantes ou à remplacer" },
] as const;

export type MessageVariableKey = (typeof MESSAGE_VARIABLES)[number]["key"];
export type MessageVariables = Partial<Record<MessageVariableKey, string>>;

const PLACEHOLDER = /\{\{\s*([a-z_]+)\s*\}\}/gi;

const escapeHtml = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Remplace les variables connues ET renseignées ; les autres restent telles quelles. Les valeurs sont échappées (le contenu est du HTML). */
export function applyMessageVariables(content: string, variables: MessageVariables): string {
  return content.replace(PLACEHOLDER, (whole, rawKey: string) => {
    const value = variables[rawKey.toLowerCase() as MessageVariableKey];
    return value && value.trim() ? escapeHtml(value.trim()) : whole;
  });
}

/** Variables encore présentes dans le message (à compléter ou à retirer avant l'envoi). */
export function unresolvedVariables(content: string): string[] {
  const found = new Set<string>();
  for (const match of Array.from(content.matchAll(PLACEHOLDER))) found.add(`{{${match[1].toLowerCase()}}}`);
  return Array.from(found);
}

export function buildMessageVariables(input: {
  fullName?: string | null;
  dossier?: string | null;
  destination?: string | null;
  missingDocuments?: string[];
}): MessageVariables {
  const missing = (input.missingDocuments ?? []).map((name) => name.trim()).filter(Boolean);
  return {
    nom_complet: (input.fullName ?? "").trim(),
    dossier: (input.dossier ?? "").trim(),
    destination: (input.destination ?? "").trim(),
    pieces_manquantes: missing.length ? missing.map((name) => `• ${name}`).join("\n") : "",
    nb_pieces: missing.length ? String(missing.length) : "",
  };
}

/** Réponse type « pièces manquantes » : nécessite au moins une pièce ; le numéro de dossier n'est cité que s'il existe. */
export function buildMissingDocumentsMessage(variables: MessageVariables): string | null {
  if (!variables.pieces_manquantes) return null;
  const greeting = variables.nom_complet ? `Bonjour ${variables.nom_complet},` : "Bonjour,";
  const dossier = variables.dossier ? ` votre dossier ${variables.dossier}` : " votre dossier";
  return `${greeting}\n\nIl nous manque encore ${variables.nb_pieces} pièce(s) pour avancer${dossier} :\n${variables.pieces_manquantes}\n\nVous pouvez les déposer directement dans votre espace.`;
}
