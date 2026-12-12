/**
 * Repères de frais / délais pour corridors prioritaires, alignés sur les portails
 * institutionnels (vérification affichée le 14 octobre 2026).
 * Les montants hors ce tableau restent indicatifs et renvoient au portail officiel.
 */
import { SCHENGEN_C_FEE, SCHENGEN_C_FEE_LABEL, SCHENGEN_C_FEE_NOTE } from "@shared/officialFees";
import { isEuSchengenMember } from "@shared/schengenMembers";

export type VerifiedProcedureFee = {
  procedureId: string;
  /** Devise ISO affichée (EUR, CAD…). */
  currency: string;
  /** Libellé court pour l’annuaire / fiche. */
  costLabel: string;
  /** Délai affiché (indicatif, à confirmer). */
  delayLabel: string;
  /** Lien institutionnel prioritaire. */
  officialUrl: string;
  note: string;
  /** « schengen-c » : barème UE du visa C appliqué à une fiche visiteur sans relevé propre (délai non revérifié). */
  scope?: "schengen-c";
};

export const VERIFIED_PROCEDURE_FEES: Record<string, VerifiedProcedureFee> = {
  "france-visiteur": {
    procedureId: "france-visiteur",
    currency: "EUR",
    costLabel: SCHENGEN_C_FEE_LABEL,
    delayLabel: "Souvent ~15 jours, jusqu’à 45 selon le dossier",
    officialUrl: "https://france-visas.gouv.fr/visa-de-court-sejour",
    note: `Délais vérifiés le 14 octobre 2026. ${SCHENGEN_C_FEE_NOTE} France-Visas.`,
  },
  "france-etudes": {
    procedureId: "france-etudes",
    currency: "EUR",
    costLabel: "Selon France-Visas / VLS-TS (souvent ~99 EUR)",
    delayLabel: "Selon Campus France et le consulat",
    officialUrl: "https://france-visas.gouv.fr/etudiant",
    note: "Montant exact et délais varient selon durée et nationalité — confirmez sur France-Visas (vérifié le 14 octobre 2026).",
  },
  "france-travail": {
    procedureId: "france-travail",
    currency: "EUR",
    costLabel: "Selon le titre (souvent 99–180 EUR)",
    delayLabel: "Selon autorisation de travail et consulat",
    officialUrl: "https://france-visas.gouv.fr/activite-salariee",
    note: "Le régime (salarié, temporaire, talent) détermine frais et délais — France-Visas (vérifié le 14 octobre 2026).",
  },
  "canada-travail": {
    procedureId: "canada-travail",
    currency: "CAD",
    costLabel: "155 CAD permis + 85 CAD biométrie (si exigée)",
    delayLabel: "Selon IRCC et le type de permis",
    officialUrl: "https://www.canada.ca/fr/immigration-refugies-citoyennete/services/travailler-canada.html",
    note: "Frais IRCC publiés ; EIMT/employeur peuvent s’ajouter — confirmez sur Canada.ca (vérifié le 14 octobre 2026).",
  },
  "canada-etudes": {
    procedureId: "canada-etudes",
    currency: "CAD",
    costLabel: "150 CAD permis d’études + 85 CAD biométrie (si exigée)",
    delayLabel: "Selon IRCC et l’établissement",
    officialUrl: "https://www.canada.ca/fr/immigration-refugies-citoyennete/services/etudier-canada/permis-etudes.html",
    note: "Frais IRCC publiés ; CAQ (Québec) distinct — confirmez sur Canada.ca (vérifié le 14 octobre 2026).",
  },
  "allemagne-travail": {
    procedureId: "allemagne-travail",
    currency: "EUR",
    costLabel: "75 EUR (visa national D — barème courant)",
    delayLabel: "Souvent 4–8 semaines selon le consulat",
    officialUrl: "https://www.make-it-in-germany.com/fr/visa-sejour/types/travailleurs-qualifies",
    note: "Frais de visa nationaux allemands ; confirmez sur Make it in Germany / Auswärtiges Amt (vérifié le 14 octobre 2026).",
  },
  "allemagne-etudes": {
    procedureId: "allemagne-etudes",
    currency: "EUR",
    costLabel: "75 EUR (visa national D — barème courant)",
    delayLabel: "Souvent 4–8 semaines selon le consulat",
    officialUrl: "https://www.auswaertiges-amt.de/fr/02-entree-sejour/02-etudier-en-allemagne-seite-1281874",
    note: "Frais et délais à confirmer auprès de la mission allemande compétente (vérifié le 14 octobre 2026).",
  },
  "allemagne-visiteur": {
    procedureId: "allemagne-visiteur",
    currency: "EUR",
    costLabel: SCHENGEN_C_FEE_LABEL,
    delayLabel: "Souvent ~15 jours, jusqu’à 45 selon le dossier",
    officialUrl: "https://www.auswaertiges-amt.de/fr/02-entree-sejour/01-visabestimmungen-1361042",
    note: `${SCHENGEN_C_FEE_NOTE} Portail allemand.`,
  },
  "luxembourg-travail": {
    procedureId: "luxembourg-travail",
    currency: "EUR",
    costLabel: "Selon Guichet.lu / autorisation (visa Schengen C : 90 EUR ; taxe du titre de séjour : 80 EUR après accord)",
    delayLabel: "Selon ADEM et Direction de l’immigration",
    officialUrl: "https://guichet.public.lu/fr/citoyens/immigration/vivre/non-luxembourg/immigration/pays-tiers/salarie.html",
    note: "Autorisation de séjour et visa distincts — confirmez sur Guichet.lu (vérifié le 14 octobre 2026).",
  },
  "luxembourg-visiteur": {
    procedureId: "luxembourg-visiteur",
    currency: "EUR",
    costLabel: SCHENGEN_C_FEE_LABEL,
    delayLabel: "Souvent ~15 jours, jusqu’à 45 selon le dossier",
    officialUrl: "https://guichet.public.lu/fr/citoyens/immigration/visite/loisir.html",
    note: `${SCHENGEN_C_FEE_NOTE} Guichet.lu.`,
  },
};

/**
 * Portail officiel « court séjour » des fiches visiteur Schengen UE sans relevé propre : copie exacte de l'URL de
 * institutionalProcedureSources (contrôlée par test). Italie, Espagne et Malte en sont absentes : leur source enregistrée vise
 * un séjour long (résidence élective / non lucrative), elle ne peut pas servir de lien pour le visa C ; on renvoie alors vers
 * la source du barème UE.
 */
export const SCHENGEN_VISITOR_PORTALS: Record<string, string> = {
  "grece-visiteur": "https://www.mfa.gr/usa/en/services/visas/",
  "portugal-visiteur": "https://vistos.mne.gov.pt/en/short-stay-visas-schengen/required-documentation/short-stay-visa",
  "pays-bas-visiteur": "https://www.netherlandsworldwide.nl/visa-the-netherlands/checklist-schengen-visa-tourism/fr",
  "autriche-visiteur": "https://www.bmeia.gv.at/fr/ambassade-dautriche-a-paris/voyages-en-autriche/entree-et-sejour/visa",
  "suede-visiteur": "https://www.migrationsverket.se/en/you-want-to-apply/visiting-sweden/visiting-sweden-for-up-to-90-days-entry-visa.html",
  "danemark-visiteur": "https://nyidanmark.dk/en-GB/You-want-to-apply/Short-stay-visa/Private-visits-and-tourist-visits-",
  "finlande-visiteur": "https://um.fi/visa-to-visit-finland",
  "croatie-visiteur": "https://mvep.gov.hr/services-for-citizens/consular-information-22802/visas-22807/issuance-procedure/enclosed-documents/22821",
  "slovenie-visiteur": "https://www.gov.si/en/topics/entry-and-residence/",
  "republique-tcheque-visiteur": "https://mzv.gov.cz/jnp/en/information_for_aliens/short_stay_visa/visa_for_a_stay_up_to_90_days_for_the.html",
  "hongrie-visiteur": "https://konzinfo.mfa.gov.hu/en/short-term-stay",
  "pologne-visiteur": "https://www.gov.pl/web/diplomacy/visas",
  "roumanie-visiteur": "https://eviza.mae.ro/SupportingDocuments",
  "slovaquie-visiteur": "https://www.mzv.sk/en/services/information-for-foreigners/visas-for-foreigners-to-enter-sr",
  "lettonie-visiteur": "https://www.mfa.gov.lv/en/documents-required-apply-visa",
  "lituanie-visiteur": "https://in.mfa.lt/en/coming-to-lithuania/visas/documents-to-be-submitted-by-all-applicants-for-short-stay-visa-c-schengen-visa/116",
  "estonie-visiteur": "https://vm.ee/en/consular-visa-and-travel-information/visa-information/application-schengen-visa",
  "belgique-visiteur": "https://dofi.ibz.be/fr/themes/third-country-nationals/court-sejour",
};

export const SCHENGEN_VISITOR_DELAY_LABEL = "à confirmer auprès du consulat compétent";

/**
 * Fiche visiteur d'un État membre de l'UE et de Schengen sans relevé propre : le montant du visa C est fixé par le barème UE
 * (shared/officialFees, vérifié le 1er décembre 2026). Le délai n'a pas été revérifié pour ces pays : il n'est pas chiffré.
 * Suisse, Norvège, Islande et Liechtenstein perçoivent les frais dans leur monnaie : non couverts.
 */
export function schengenVisitorFee(procedureId: string): VerifiedProcedureFee | undefined {
  const match = /^(.+)-visiteur$/.exec(procedureId);
  if (!match || !isEuSchengenMember(match[1])) return undefined;
  return {
    procedureId,
    currency: "EUR",
    costLabel: SCHENGEN_C_FEE_LABEL,
    delayLabel: SCHENGEN_VISITOR_DELAY_LABEL,
    officialUrl: SCHENGEN_VISITOR_PORTALS[procedureId] ?? SCHENGEN_C_FEE.sourceUrl,
    note: `${SCHENGEN_C_FEE_NOTE} Délai : non revérifié pour ce pays, demandez-le au consulat compétent.`,
    scope: "schengen-c",
  };
}

export function getVerifiedProcedureFee(procedureId: string): VerifiedProcedureFee | undefined {
  return VERIFIED_PROCEDURE_FEES[procedureId] ?? schengenVisitorFee(procedureId);
}
