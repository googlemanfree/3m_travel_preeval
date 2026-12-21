/**
 * Page « Nos preuves » (FR /nos-preuves, EN /en/our-proofs) : toutes les preuves de visas publiées, classées par pays.
 *
 * RÈGLE : rien d'inventé. Les compteurs, pays, types et mois viennent uniquement de client/src/data/proofPhotos.ts
 * (preuves datées, masquées et publiées avec l'accord écrit des clients). Aucun taux de réussite, aucun délai, aucune promesse.
 */
export const PROOFS_PAGE_PATHS = { fr: "/nos-preuves", en: "/en/our-proofs" } as const;

/** Titres de 65 caractères au plus (test SEO), partagés par la page et le rendu serveur. */
export const PROOFS_PAGE_SEO = {
  fr: {
    title: "Nos preuves : visas obtenus par pays | 3M TRAVEL AGENCY",
    description:
      "Visas obtenus par des clients de 3M TRAVEL AGENCY, classés par pays et par type, datés et publiés avec leur accord écrit. Données personnelles masquées.",
    heading: "Nos preuves : visas obtenus, pays par pays",
    lead: "Chaque image est un document réel, daté, publié avec l'accord écrit du client. Noms, photos, numéros, lignes MRZ et codes QR sont masqués par le logo 3M.",
  },
  en: {
    title: "Our proofs: visas obtained by country | 3M TRAVEL AGENCY",
    description:
      "Visas obtained by 3M TRAVEL AGENCY clients, sorted by country and type, dated and published with their written consent. Personal data hidden.",
    heading: "Our proofs: visas obtained, country by country",
    lead: "Every image is a real, dated document, published with the client's written consent. Names, photos, numbers, MRZ lines and QR codes are hidden by the 3M logo.",
  },
} as const;

/** Rappel affiché sur la page et dans le rendu serveur : un résultat passé n'est pas une promesse. */
export const PROOFS_PAGE_NOTICE = {
  fr: "Ces résultats passés ne valent pas promesse : chaque décision appartient aux autorités du pays concerné.",
  en: "Past results are not a promise: every decision belongs to the authorities of the country concerned.",
} as const;
