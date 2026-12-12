/**
 * États de l'espace Schengen (clés repliées : minuscules, sans accents, tirets → espaces).
 * Source unique pour les grilles de pièces, les frais du visa C et le filtrage des preuves par pays.
 */
export const SCHENGEN_MEMBERS = ["allemagne", "autriche", "belgique", "bulgarie", "croatie", "danemark", "espagne", "estonie", "finlande", "france", "grece", "hongrie", "islande", "italie", "lettonie", "liechtenstein", "lituanie", "luxembourg", "malte", "norvege", "pays bas", "pologne", "portugal", "republique tcheque", "roumanie", "slovaquie", "slovenie", "suede", "suisse"] as const;

/**
 * États Schengen hors Union européenne : ils appliquent les règles Schengen mais perçoivent les frais dans leur monnaie.
 * Le barème UE en euros (règlement délégué (UE) 2024/1415) n'y est donc pas affiché tel quel.
 */
export const SCHENGEN_NON_EU_MEMBERS = ["islande", "liechtenstein", "norvege", "suisse"] as const;

/** Replie un nom de pays ou un identifiant de fiche (« République tchèque », « pays-bas ») vers la clé de SCHENGEN_MEMBERS. */
export function foldCountryKey(value: string | null | undefined): string {
  return (value ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function isSchengenMember(country: string | null | undefined): boolean {
  const key = foldCountryKey(country);
  return (SCHENGEN_MEMBERS as readonly string[]).includes(key);
}

/** Membre de l'Union européenne ET de l'espace Schengen : le barème UE du visa C (en euros) s'applique. */
export function isEuSchengenMember(country: string | null | undefined): boolean {
  const key = foldCountryKey(country);
  return isSchengenMember(key) && !(SCHENGEN_NON_EU_MEMBERS as readonly string[]).includes(key);
}
