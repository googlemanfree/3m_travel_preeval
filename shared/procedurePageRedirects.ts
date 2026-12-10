/**
 * Pages procédures en double regroupées (audit SEO du 2026-12-09).
 *
 * Avant ce regroupement, 14 destinations avaient deux pages qui visaient la même
 * recherche (« visa travail <pays> »), chacune se déclarant canonique : Google
 * devait choisir entre les deux et aucune ne se classait bien.
 *
 *  - 13 fiches courtes « formation & travail qualifié » (/procedures/<pays>) sont
 *    fusionnées dans la fiche procédure officielle /procedures/<pays>-travail,
 *    qui reprend leur contenu propre (dispositif, secteurs, visa, langue, étapes
 *    clés, points forts et de vigilance, FAQ). Cette fiche a la version anglaise,
 *    les frais vérifiés, le PDF et les liens de l'annuaire : elle devient la seule.
 *  - Luxembourg fait exception : la page dédiée /procedures/luxembourg (procédure
 *    officielle, alertes de fraude ADEM, guide candidat, tarifs) est la page de
 *    référence du marché prioritaire ; /procedures/luxembourg-travail y renvoie.
 *
 * Chaque ancienne adresse répond par une redirection 301 (server/legacyPublicRedirects.ts)
 * et par un <Redirect> identique dans client/src/App.tsx.
 */
export const MERGED_FORMATION_SLUGS = [
  "pays-bas", "france", "royaume-uni", "irlande", "portugal", "espagne", "italie",
  "pologne", "malte", "norvege", "australie", "nouvelle-zelande", "qatar",
] as const;

export const PROCEDURE_PAGE_REDIRECTS = {
  "/procedures/pays-bas": "/procedures/pays-bas-travail",
  "/procedures/france": "/procedures/france-travail",
  "/procedures/royaume-uni": "/procedures/royaume-uni-travail",
  "/procedures/irlande": "/procedures/irlande-travail",
  "/procedures/portugal": "/procedures/portugal-travail",
  "/procedures/espagne": "/procedures/espagne-travail",
  "/procedures/italie": "/procedures/italie-travail",
  "/procedures/pologne": "/procedures/pologne-travail",
  "/procedures/malte": "/procedures/malte-travail",
  "/procedures/norvege": "/procedures/norvege-travail",
  "/procedures/australie": "/procedures/australie-travail",
  "/procedures/nouvelle-zelande": "/procedures/nouvelle-zelande-travail",
  "/procedures/qatar": "/procedures/qatar-travail",
  "/procedures/luxembourg-travail": "/procedures/luxembourg",
} as const satisfies Record<string, string>;

/** Identifiants de fiche procédure qui ne sont plus des pages : leur adresse redirige. */
export const REDIRECTED_PROCEDURE_IDS: readonly string[] = Object.keys(PROCEDURE_PAGE_REDIRECTS).map((path) => path.slice("/procedures/".length));

/** Adresse publique finale d'une page procédure (évite un lien interne vers une redirection). */
export function resolveProcedurePath(path: string): string {
  return (PROCEDURE_PAGE_REDIRECTS as Record<string, string>)[path] ?? path;
}

/** Adresse publique d'une fiche procédure à partir de son identifiant (ex. "luxembourg-travail"). */
export function procedurePagePath(id: string): string {
  return resolveProcedurePath(`/procedures/${id}`);
}

/** Slug de fiche formation fusionnée dans la fiche travail donnée (ex. "france-travail" → "france"). */
export function mergedFormationSlugForProcedure(procedureId: string): string | undefined {
  if (!procedureId.endsWith("-travail")) return undefined;
  const slug = procedureId.slice(0, -"-travail".length);
  return (MERGED_FORMATION_SLUGS as readonly string[]).includes(slug) ? slug : undefined;
}
