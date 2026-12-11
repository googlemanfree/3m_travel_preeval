/**
 * Source de l'index léger de l'accueil (voir scripts/generate-home-catalogue-index.mts).
 * Ce module lit le catalogue COMPLET : il ne doit jamais être importé par une page publique, seulement par le script et le test.
 */
import { CANDIDATE_DESTINATION_OPTIONS } from "@shared/candidateDestinationOptions";
import { procedures107Complete } from "@/data/procedures107Complete";
import { PUBLIC_CATALOGUE_STATS, getPublicDestinationDetail } from "@/lib/publicDestinationCatalog";
import type { HomeCatalogueIndex } from "@/lib/homeCatalogueIndexTypes";

export function buildHomeCatalogueIndex(): HomeCatalogueIndex {
  const destinationProcedureIds: Record<string, string> = {};
  for (const option of CANDIDATE_DESTINATION_OPTIONS) {
    const detail = getPublicDestinationDetail(option.name);
    if (detail) destinationProcedureIds[option.name] = detail.procedure.id;
  }
  return {
    procedures: procedures107Complete.map(({ id, name, flag, visaType }) => ({ id, name, flag, visaType })),
    stats: { ...PUBLIC_CATALOGUE_STATS },
    destinationProcedureIds,
  };
}

export function renderHomeCatalogueIndex(index: HomeCatalogueIndex): string {
  return `// Fichier généré par scripts/generate-home-catalogue-index.mts : ne pas modifier à la main.
// Index léger du catalogue pour l'accueil (le catalogue complet reste chargé à la demande par les pages qui l'utilisent).
import type { HomeCatalogueIndex } from "@/lib/homeCatalogueIndexTypes";

export const HOME_CATALOGUE_INDEX: HomeCatalogueIndex = ${JSON.stringify(index, null, 2)};
`;
}
