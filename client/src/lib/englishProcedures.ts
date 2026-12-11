import { englishProcedureCountryName, englishProcedureSlug } from "@shared/englishProcedurePages";
import { procedurePagePath, REDIRECTED_PROCEDURE_IDS } from "@shared/procedurePageRedirects";
import { getEnglishContentByFrId } from "@/data/procedures107English";
import { PUBLIC_DESTINATION_DETAILS } from "@/lib/publicDestinationCatalog";

/**
 * Fiches de procédure qui ont une version anglaise (/en/procedures/<slug>) : toutes les fiches publiques servies par
 * CountryDetailPage, sauf celles qui redirigent (fusion des doublons) et celles dont le pays n'a pas de nom anglais connu.
 * Source unique pour la page, l'annuaire anglais, les balises hreflang et le plan du site.
 */
export type EnglishProcedureEntry = { frId: string; enSlug: string; frPath: string; enPath: string; name: string; visaType: string };

export const ENGLISH_PROCEDURE_ENTRIES: readonly EnglishProcedureEntry[] = PUBLIC_DESTINATION_DETAILS
  .filter((detail) => !REDIRECTED_PROCEDURE_IDS.includes(detail.procedure.id))
  .flatMap((detail) => {
    const frId = detail.procedure.id;
    const written = getEnglishContentByFrId(frId);
    const enSlug = written?.enSlug ?? englishProcedureSlug(frId);
    const name = written?.name ?? englishProcedureCountryName(frId);
    if (!enSlug || !name) return [];
    return [{ frId, enSlug, frPath: procedurePagePath(frId), enPath: `/en/procedures/${enSlug}`, name, visaType: String(detail.procedure.visaType) }];
  });

export function getEnglishProcedureByEnSlug(enSlug: string): EnglishProcedureEntry | undefined {
  return ENGLISH_PROCEDURE_ENTRIES.find((entry) => entry.enSlug === enSlug);
}

export function getEnglishProcedureByFrId(frId: string): EnglishProcedureEntry | undefined {
  return ENGLISH_PROCEDURE_ENTRIES.find((entry) => entry.frId === frId);
}
