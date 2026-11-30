/**
 * Voix de marque internationale — 3M TRAVEL AGENCY.
 * Factuel : pas de faux témoignages, pas de résultat/délai/emploi promis.
 * Positionnement panafricain : candidats africains, destinations internationales, suivi à distance.
 */

export const INTERNATIONAL_BRAND = {
  publicName: "3M TRAVEL AGENCY",
  groupName: "3M Group SARL",
  /** Public cible — pas une ville seule. */
  corridor: "Afrique · destinations internationales · suivi à distance",
  corridorEn: "Africa · international destinations · remote follow-up",
  officesLine: {
    fr: "Bureaux Yaoundé · Ottawa · partenaires internationaux",
    en: "Yaoundé · Ottawa offices · international partners",
  },
  /** Slogan hero principal — ambition pan-africaine. */
  slogan: {
    fr: "L’Afrique vers le monde.",
    en: "Africa to the world.",
  },
  /** Sous-titre hero. */
  headline: {
    fr: "Votre projet international commence ici.",
    en: "Your international project starts here.",
  },
  /** Ligne de catégories / pôles. */
  categories: {
    fr: "Études · Travail · Voyage · Visas · Immigration · Mobilité internationale",
    en: "Studies · Work · Travel · Visas · Immigration · International mobility",
  },
  /** Corps du hero (maquette). */
  heroBody: {
    fr: "Vous voulez étudier, travailler ou voyager à l’étranger ? 3M TRAVEL AGENCY vous accompagne et transforme votre projet en dossier clair : évaluation gratuite de votre profil, liste précise des pièces à réunir, conseiller à votre écoute et suivi pas à pas dans votre espace client. Candidats et projets africains, destinations internationales, accompagnement à distance — avec des bureaux à Yaoundé et Ottawa comme points d’appui, pas comme limite géographique.",
    en: "Want to study, work or travel abroad? 3M TRAVEL AGENCY supports you and turns your project into a clear file: a free evaluation of your profile, a precise list of documents to gather, an advisor who listens, and step-by-step follow-up in your client space. African candidates and projects, international destinations, remote support — with offices in Yaoundé and Ottawa as support points, not a geographic limit.",
  },
  /** Ligne de confiance sous les CTA. */
  heroTrust: {
    fr: "Évaluation gratuite · Conseillers à Yaoundé et Ottawa · Suivi dans votre espace client · Décisions finales : autorités, établissements et employeurs",
    en: "Free evaluation · Advisors in Yaoundé and Ottawa · Follow-up in your client space · Final decisions: authorities, schools and employers",
  },
  /** Alias utilisés par d’autres pages (promesse courte). */
  promiseLine: {
    fr: "L’Afrique vers le monde.",
    en: "Africa to the world.",
  },
  heroSupport: {
    fr: "Votre projet international commence ici.",
    en: "Your international project starts here.",
  },
  audienceLine: {
    fr: "Candidats et projets africains, destinations internationales, accompagnement à distance — Yaoundé et Ottawa restent nos bureaux, pas une limite géographique.",
    en: "African candidates and projects, international destinations, remote support — Yaoundé and Ottawa are our offices, not a geographic limit.",
  },
  pageLead: {
    fr: "De l’Afrique vers le monde, 3M TRAVEL AGENCY structure votre dossier, prépare les démarches et organise vos voyages — suivi à distance, destinations internationales, bureaux à Yaoundé et Ottawa. Les décisions restent celles des autorités, établissements et employeurs.",
    en: "From Africa to the world, 3M TRAVEL AGENCY structures your file, prepares procedures and organises travel — remote follow-up, international destinations, offices in Yaoundé and Ottawa. Decisions remain with authorities, schools and employers.",
  },
  trustPillars: [
    {
      title: { fr: "Une méthode claire", en: "A clear method" },
      text: {
        fr: "Pays par pays, visa par visa : vous connaissez la liste des pièces et l’ordre des étapes avant tout paiement ou dépôt.",
        en: "Country by country, visa by visa: you know the list of documents and the order of steps before any payment or filing.",
      },
    },
    {
      title: { fr: "Un conseiller à vos côtés", en: "An advisor by your side" },
      text: {
        fr: "Où que vous soyez en Afrique, un conseiller lit votre dossier, vous dit quoi faire ensuite et garde la trace de chaque échange dans votre espace client.",
        en: "Wherever you are in Africa, an advisor reads your file, tells you what to do next and keeps a record of every exchange in your client space.",
      },
    },
    {
      title: { fr: "Des destinations sur plusieurs continents", en: "Destinations across continents" },
      text: {
        fr: "Canada, Europe, Golfe et au-delà ; bureaux à Yaoundé et Ottawa ; partenaires de placement vérifiés — un même fil de suivi, du premier échange au dépôt.",
        en: "Canada, Europe, the Gulf and beyond; offices in Yaoundé and Ottawa; verified placement partners — one follow-up thread, from the first conversation to the filing.",
      },
    },
    {
      title: { fr: "Des limites dites franchement", en: "Limits stated plainly" },
      text: {
        fr: "Aucun visa, emploi ou admission n’est promis : ce serait malhonnête. 3M prépare, oriente et suit votre dossier pour le déposer dans les meilleures conditions ; les autorités décident.",
        en: "No visa, job or admission is promised: that would be dishonest. 3M prepares, guides and follows your file so you can file it in the best conditions; the authorities decide.",
      },
    },
  ],
  cta: {
    evaluate: { fr: "Évaluer mon projet — gratuit", en: "Evaluate my project — free" },
    evaluateHint: {
      fr: "Compte gratuit requis pour envoyer : il sert ensuite à suivre votre dossier.",
      en: "Free account required to submit: it is then used to follow your file.",
    },
    advisor: { fr: "Parler à un conseiller", en: "Talk to an advisor" },
    procedures: { fr: "Explorer les procédures", en: "Explore procedures" },
    destinations: { fr: "Voir les destinations", en: "Browse destinations" },
    partners: { fr: "Espace partenaires", en: "Partners area" },
    space: { fr: "Mon espace client", en: "My client space" },
  },
  disclaimer: {
    fr: "Les décisions de visa, d’admission, d’autorisation de travail, d’assurance ou de tarif appartiennent aux autorités et prestataires concernés. 3M TRAVEL AGENCY prépare, oriente et suit votre dossier sans garantir de résultat.",
    en: "Visa, admission, work authorisation, insurance and pricing decisions belong to the relevant authorities and providers. 3M TRAVEL AGENCY prepares, guides and follows your file without guaranteeing an outcome.",
  },
} as const;
