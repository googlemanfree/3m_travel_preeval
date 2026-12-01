/**
 * Contrôle du CONTENU d'un message (messagerie candidat ↔ équipe) : refuse ce qui n'a aucun sens
 * (rien que des symboles ou un bandeau décoratif, un caractère répété, une suite de lettres tapée au hasard).
 * Le message part tel quel s'il est lisible ; aucune interprétation du fond.
 */
const VOWELS = /[aeiouyàâäéèêëîïôöùûüœæ]/i;
const KEYBOARD_MASH = /(azerty|qwerty|qsdfg|asdfg|wxcvb|zxcvb|hjkl|jklm|poiuy)/i;
// Le plus long mot français sans voyelle est très court ; un mot d'au moins 5 lettres sans aucune voyelle n'est pas une langue.
const VOWELLESS_WORD = 5;

/** Phrase d'erreur lisible, ou null si le message est valide. */
export function messageContentError(content: string): string | null {
  const text = content.replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").trim();
  if (text.length < 2) return "Écrivez un message d'au moins quelques mots.";
  const letters = text.match(/[A-Za-z0-9À-ÖØ-öø-ÿŒœ]/g) ?? [];
  if (letters.length < 2) return "Le message ne contient aucun texte lisible (uniquement des symboles).";
  if (new Set(letters.map((char) => char.toLowerCase())).size < 2) return "Le message répète un seul caractère : écrivez votre demande avec des mots.";
  const words = text.split(/\s+/).map((word) => word.replace(/[^A-Za-zÀ-ÖØ-öø-ÿŒœ]/g, "")).filter((word) => word.length > 0);
  const longWords = words.filter((word) => word.length >= VOWELLESS_WORD);
  if (longWords.length > 0 && longWords.every((word) => !VOWELS.test(word)) && words.length === longWords.length) return "Ce message ne ressemble pas à du texte : reformulez votre demande avec des mots.";
  if (words.length <= 3 && KEYBOARD_MASH.test(text.replace(/\s+/g, ""))) return "Ce message ne ressemble pas à du texte : reformulez votre demande avec des mots.";
  return null;
}
