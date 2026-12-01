/**
 * Affichage d'un nom : « Prénom Nom », pas en majuscules intégrales. Seuls les noms ENTIÈREMENT en majuscules (ou en minuscules) sont mis en forme ;
 * un nom déjà écrit en casse mixte est laissé tel quel (il peut contenir des particules ou une graphie voulue). L'ordre des mots n'est jamais modifié.
 */
const PARTICLES = new Set(["de", "du", "des", "la", "le", "van", "von", "der", "den", "di", "da", "dos", "el", "al", "bin", "ben", "ibn"]);

function capitalizeToken(token: string, first: boolean): string {
  const lower = token.toLowerCase();
  if (!first && PARTICLES.has(lower)) return lower;
  // mots composés et élisions : « jean-pierre » → « Jean-Pierre », « d'abord » → « D'Abord » (noms propres : d'Almeida → D'Almeida)
  return lower.replace(/(^|[-'’])([a-zà-öø-ÿœ])/g, (_, sep: string, letter: string) => sep + letter.toUpperCase());
}

export function displayPersonName(name: string | null | undefined): string {
  const text = (name ?? "").trim().replace(/\s+/g, " ");
  if (!text) return "";
  const hasUpper = /[A-ZÀ-ÖØ-Þ]/.test(text);
  const hasLower = /[a-zà-öø-ÿ]/.test(text);
  if (hasUpper && hasLower) return text; // casse mixte : déjà soignée
  return text.split(" ").map((token, index) => capitalizeToken(token, index === 0)).join(" ");
}
