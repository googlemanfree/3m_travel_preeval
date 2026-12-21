/**
 * Affiches « Nos destinations » (lot du 2026-12-20), refaites à partir des visuels fournis par la direction :
 * - aucun taux d'acceptation (aucune source dans le dépôt) ;
 * - contacts officiels à jour (WhatsApp +237 694 292 843, hello@3mtravelagency.com, www.3mtravelagency.com, Biyem-Assi) ;
 * - promesses alignées sur les fiches procédure du site (visa D sur offre d'emploi, visa Schengen C, pas de « permis inclus »).
 * Photos : banque de photos pays du site (Wikimedia Commons), crédit imprimé sur chaque affiche.
 */
export type PosterFormat = "flyer" | "carre" | "story";

export type DestinationPoster = {
  src: string;
  format: PosterFormat;
  width: number;
  height: number;
  alt: { fr: string; en: string };
};

export type DestinationDetail = {
  key: string;
  name: { fr: string; en: string };
  work: { fr: string; en: string };
  visit: { fr: string; en: string };
  procedureIds: string[];
  posters: DestinationPoster[];
};

const flyer = (key: string, fr: string, en: string): DestinationPoster => ({
  src: `/affiches/affiche-flyer-${key}.webp`,
  format: "flyer",
  width: 900,
  height: 1125,
  alt: { fr: `Affiche 3M TRAVEL AGENCY : ${fr}, visa travail et visa visiteur`, en: `3M TRAVEL AGENCY poster: ${en}, work visa and visitor visa` },
});

const VISIT_FR = "Visa Schengen de court séjour (type C) pour tourisme, visite familiale ou affaires : liste de pièces adaptée au profil, rendez-vous et dépôt préparés.";
const VISIT_EN = "Schengen short-stay visa (type C) for tourism, family visits or business: document list matched to the profile, appointment and filing prepared.";

export const DESTINATION_DETAILS: DestinationDetail[] = [
  {
    key: "islande",
    name: { fr: "Islande", en: "Iceland" },
    work: { fr: "Permis de séjour et de travail sur offre d'emploi d'un employeur islandais : dossier constitué et vérifié par 3M, suivi jusqu'à la décision.", en: "Residence and work permit based on a job offer from an Icelandic employer: file prepared and checked by 3M, followed until the decision." },
    visit: { fr: VISIT_FR, en: VISIT_EN },
    procedureIds: ["islande-travail", "islande-visiteur"],
    posters: [
      flyer("islande", "Islande", "Iceland"),
      { src: "/affiches/affiche-carre-islande.webp", format: "carre", width: 900, height: 900, alt: { fr: "Affiche carrée 3M TRAVEL AGENCY : Islande, visa travail et visa visiteur", en: "Square 3M TRAVEL AGENCY poster: Iceland, work and visitor visas" } },
    ],
  },
  {
    key: "pologne",
    name: { fr: "Pologne", en: "Poland" },
    work: { fr: "Visa national de long séjour (type D) ; le permis de travail est demandé par l'employeur en Pologne. 3M constitue et vérifie le dossier du candidat et le suit jusqu'à la décision.", en: "National long-stay visa (type D); the work permit is applied for by the employer in Poland. 3M prepares and checks the candidate's file and follows it until the decision." },
    visit: { fr: VISIT_FR, en: VISIT_EN },
    procedureIds: ["pologne-travail", "pologne-visiteur"],
    posters: [flyer("pologne", "Pologne", "Poland")],
  },
  {
    key: "slovaquie",
    name: { fr: "Slovaquie", en: "Slovakia" },
    work: { fr: "Visa national de long séjour (type D) sur offre ou contrat d'un employeur slovaque : dossier constitué et vérifié par 3M, suivi jusqu'à la décision.", en: "National long-stay visa (type D) based on an offer or contract from a Slovak employer: file prepared and checked by 3M, followed until the decision." },
    visit: { fr: VISIT_FR, en: VISIT_EN },
    procedureIds: ["slovaquie-travail", "slovaquie-visiteur"],
    posters: [flyer("slovaquie", "Slovaquie", "Slovakia")],
  },
  {
    key: "lettonie",
    name: { fr: "Lettonie", en: "Latvia" },
    work: { fr: "Visa national de long séjour (type D) sur offre ou contrat d'un employeur letton : dossier constitué et vérifié par 3M, suivi jusqu'à la décision.", en: "National long-stay visa (type D) based on an offer or contract from a Latvian employer: file prepared and checked by 3M, followed until the decision." },
    visit: { fr: VISIT_FR, en: VISIT_EN },
    procedureIds: ["lettonie-travail", "lettonie-visiteur"],
    posters: [flyer("lettonie", "Lettonie", "Latvia")],
  },
  {
    key: "bulgarie",
    name: { fr: "Bulgarie", en: "Bulgaria" },
    work: { fr: "Visa national de long séjour (type D) sur offre ou contrat d'un employeur bulgare : dossier constitué et vérifié par 3M, suivi jusqu'à la décision.", en: "National long-stay visa (type D) based on an offer or contract from a Bulgarian employer: file prepared and checked by 3M, followed until the decision." },
    visit: { fr: VISIT_FR, en: VISIT_EN },
    procedureIds: ["bulgarie-travail"],
    posters: [flyer("bulgarie", "Bulgarie", "Bulgaria")],
  },
  {
    key: "roumanie",
    name: { fr: "Roumanie", en: "Romania" },
    work: { fr: "Visa national de long séjour (type D) ; l'avis de travail est obtenu par l'employeur roumain. 3M constitue et vérifie le dossier du candidat et le suit jusqu'à la décision.", en: "National long-stay visa (type D); the work authorisation is obtained by the Romanian employer. 3M prepares and checks the candidate's file and follows it until the decision." },
    visit: { fr: VISIT_FR, en: VISIT_EN },
    procedureIds: ["roumanie-travail", "roumanie-visiteur"],
    posters: [flyer("roumanie", "Roumanie", "Romania")],
  },
];

/** Affiches à plusieurs destinations (réseaux sociaux). */
export const MULTI_DESTINATION_POSTERS: DestinationPoster[] = [
  { src: "/affiches/affiche-story-5-destinations-schengen.webp", format: "story", width: 720, height: 1280, alt: { fr: "Affiche 3M TRAVEL AGENCY : 5 destinations de l'espace Schengen (Bulgarie, Islande, Lettonie, Roumanie, Slovaquie), visa travail et visa visiteur", en: "3M TRAVEL AGENCY poster: 5 Schengen-area destinations (Bulgaria, Iceland, Latvia, Romania, Slovakia), work and visitor visas" } },
  { src: "/affiches/affiche-story-bulgarie-roumanie.webp", format: "story", width: 720, height: 1280, alt: { fr: "Affiche 3M TRAVEL AGENCY : Bulgarie et Roumanie, visa travail et visa visiteur", en: "3M TRAVEL AGENCY poster: Bulgaria and Romania, work and visitor visas" } },
  { src: "/affiches/affiche-story-slovaquie-lettonie.webp", format: "story", width: 720, height: 1280, alt: { fr: "Affiche 3M TRAVEL AGENCY : Slovaquie et Lettonie, visa travail et visa visiteur", en: "3M TRAVEL AGENCY poster: Slovakia and Latvia, work and visitor visas" } },
  { src: "/affiches/affiche-carre-slovaquie-lettonie.webp", format: "carre", width: 900, height: 900, alt: { fr: "Affiche carrée 3M TRAVEL AGENCY : Slovaquie et Lettonie", en: "Square 3M TRAVEL AGENCY poster: Slovakia and Latvia" } },
];

export const DESTINATIONS_SECTION_ID = "nos-destinations";
