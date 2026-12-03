/**
 * Messages vides ou de test (« ssssssA », « test », « ... ») : jamais envoyés au candidat, jamais affichés dans son espace.
 * Rien n'est supprimé en base : le message reste visible côté équipe, il est seulement masqué côté candidat.
 */
export function isJunkMessage(content: string | null | undefined): boolean {
  const text = String(content ?? "").replace(/<[^>]*>/g, " ").replace(/&(nbsp|amp|lt|gt|quot|#\d+);/gi, " ").replace(/\s+/g, " ").trim();
  if (!text) return true;
  const visible = text.replace(/\s/g, "");
  if (!/[A-Za-z0-9\u00C0-\u024F]/.test(visible)) return true;
  if (visible.length >= 6) {
    const lower = visible.toLowerCase();
    const seen: Record<string, true> = {};
    let distinct = 0;
    let longestRun = 0;
    let run = 0;
    for (let index = 0; index < lower.length; index += 1) {
      const char = lower.charAt(index);
      if (!seen[char]) { seen[char] = true; distinct += 1; }
      run = index > 0 && lower.charAt(index - 1) === char ? run + 1 : 1;
      if (run > longestRun) longestRun = run;
    }
    if (distinct <= 2) return true;
    // Une longue suite d'un même caractère (≥ 8) qui occupe l'essentiel du message : frappe de test.
    if (longestRun >= 8 && longestRun / visible.length >= 0.5) return true;
  }
  return /^(test|tests|testing|essai|essais|aaa+|azerty|qwerty|(?:asdf|qsdf)+|xxx+|bla( ?bla)*)[\s.!?,]*$/i.test(text);
}

export const JUNK_MESSAGE_ERROR = "Ce message est vide ou ressemble à un message de test : rédigez un vrai message avant de l'envoyer.";
