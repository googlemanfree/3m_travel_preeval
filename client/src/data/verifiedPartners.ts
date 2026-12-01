/**
 * Annuaire des partenaires vérifiés.
 * RÈGLE : aucune entrée sans accord écrit du partenaire (nom, logo, texte). La liste est vide tant que
 * ces accords ne sont pas reçus : la page affiche alors un état vide, jamais un nom ou un logo inventé.
 */
export interface VerifiedPartner {
  name: string;
  country: string;
  kind: string;
  /** Date de l'accord écrit (AAAA-MM-JJ). Obligatoire : une entrée sans elle n'est jamais affichée. */
  writtenAgreementOn: string;
  /** Logo : seulement si l'accord le mentionne expressément. */
  logoUrl?: string;
}

export const VERIFIED_PARTNERS: VerifiedPartner[] = [];

export function publishablePartners(list: VerifiedPartner[] = VERIFIED_PARTNERS): VerifiedPartner[] {
  return list.filter((partner) => /^\d{4}-\d{2}-\d{2}$/.test(partner.writtenAgreementOn) && partner.name.trim().length > 0);
}
