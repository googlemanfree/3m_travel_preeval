/**
 * Contenu éditorial des pages publiques à enrichir (parcours, CNI & passeport, tourisme, consultation, assurance, partenaires).
 * Règles : faits vérifiables seulement ; aucun prix, aucun délai chiffré, aucun résultat promis ; le montant des frais
 * d'ouverture dépend du profil et est toujours confirmé par écrit avant paiement.
 */

export type FaqItem = { question: string; answer: string };
export type StepItem = { title: string; text: string };
export type CommitmentItem = { title: string; text: string };

/** Engagements communs à toute la plateforme : chacun correspond à un fonctionnement réel du site. */
export const COMMITMENTS: CommitmentItem[] = [
  { title: "Frais annoncés avant paiement", text: "Le montant des frais d’ouverture dépend de votre profil et vous est confirmé par écrit avant tout paiement. Les frais payés à des tiers (autorités, centres de visa, assureurs, traducteurs) sont indiqués séparément." },
  { title: "Aucune promesse de résultat", text: "Les décisions de visa, d’admission ou d’emploi appartiennent aux autorités, aux établissements et aux employeurs. 3M TRAVEL AGENCY prépare, oriente et suit votre dossier ; elle ne vend ni visa ni emploi." },
  { title: "Un dossier suivi, pas dispersé", text: "Votre espace client centralise le statut, les pièces demandées, les clarifications et les échanges avec l’équipe : vous savez toujours quelle est la prochaine action." },
  { title: "Vos données sous votre contrôle", text: "Vos pièces ne sont communiquées à un employeur ou à une agence partenaire qu’avec votre accord distinct, que vous pouvez retirer à tout moment." },
  { title: "Afrique → monde, suivi à distance", text: "Candidats africains et destinations internationales : WhatsApp, espace client et bureaux Yaoundé / Ottawa — une équipe réelle, pas un formulaire anonyme." },
];

// ---- /parcours -------------------------------------------------------------------------------------------------------

/** Ce que le candidat reçoit concrètement à chaque étape du parcours (même ordre que les cinq étapes de la page). */
export const PARCOURS_DELIVERABLES: StepItem[] = [
  { title: "Entrée", text: "Votre demande est enregistrée avec son contexte (campagne, WhatsApp ou formulaire) : vous n’avez pas à tout réexpliquer." },
  { title: "Profil", text: "Un questionnaire structuré sur votre formation, votre expérience, vos langues et vos projets ; vous pouvez y joindre votre CV." },
  { title: "Orientation", text: "Un rapport expliqué : destinations possibles, points forts de votre profil et points de vigilance. Vous décidez ensuite de poursuivre ou non." },
  { title: "Dossier", text: "La liste des pièces utiles à votre démarche, un espace pour les déposer et un contrôle avec vous de leur lisibilité et de leur cohérence." },
  { title: "Suivi", text: "La prochaine action à réaliser, la personne qui doit la faire et l’état d’avancement de votre dossier, visibles dans votre espace client." },
];

export const PARCOURS_FAQ: FaqItem[] = [
  {
    question: "Faut-il payer pour commencer ?",
    answer: "L’évaluation de votre profil est gratuite. Les frais d’ouverture de dossier ne sont demandés qu’ensuite, si vous décidez de poursuivre : leur montant dépend de votre profil et vous est confirmé par écrit avant tout paiement.",
  },
  {
    question: "Puis-je comparer plusieurs destinations ?",
    answer: "Oui. L’évaluation étudie votre parcours pour plusieurs destinations possibles ; vous choisissez ensuite celle que vous souhaitez approfondir avec un conseiller.",
  },
  {
    question: "Et si mon profil ne correspond pas à la destination que je souhaite ?",
    answer: "Le rapport vous l’explique avec les points à renforcer ou d’autres pistes plus adaptées. Aucun dossier n’est engagé sans votre accord.",
  },
  {
    question: "Mes documents sont-ils partagés avec d’autres ?",
    answer: "Non, pas sans votre accord. Vos pièces restent dans l’espace sécurisé de votre dossier et ne sont communiquées à un employeur ou à une agence partenaire qu’avec votre accord distinct, que vous pouvez retirer.",
  },
  {
    question: "Quand vais-je recevoir mon rapport d’orientation ?",
    answer: "Le délai de retour vous est indiqué lors de l’évaluation ; il peut varier selon le volume de demandes. Vous êtes prévenu dans votre espace client dès que le rapport est disponible.",
  },
];

// ---- /cni-passeport --------------------------------------------------------------------------------------------------

export const CNI_FAQ: FaqItem[] = [
  {
    question: "Quels frais dois-je prévoir ?",
    answer: "Les frais officiels sont ceux de l’administration et se règlent selon ses règles. L’accompagnement de 3M, lorsque vous le demandez, vous est annoncé avant tout paiement.",
  },
  {
    question: "Puis-je préparer mon dossier avant de me déplacer à Yaoundé ?",
    answer: "Oui. Votre conseiller vous indique la liste des pièces à réunir et vérifie votre dossier avant le dépôt, pour éviter un déplacement inutile.",
  },
  {
    question: "Que faire en cas de perte ou de vol ?",
    answer: "Précisez-le dès votre message : la démarche diffère d’un simple renouvellement et votre conseiller vous indique les justificatifs et déclarations à prévoir.",
  },
  {
    question: "Les délais sont-ils fixes ?",
    answer: "Non. Ils dépendent de l’administration ; aucun délai n’est promis à l’avance et votre conseiller vous informe de l’avancement de votre dossier.",
  },
];

// ---- /assurance ------------------------------------------------------------------------------------------------------

export const ASSURANCE_PREPARE: string[] = [
  "L’identité et le numéro de passeport de chaque voyageur",
  "Le pays de destination, les dates de départ et de retour et le motif du voyage",
  "Le pays de résidence et la nationalité de chaque voyageur",
  "Un contact à prévenir en cas d’urgence, avec son numéro de téléphone",
];

export const ASSURANCE_FAQ: FaqItem[] = [
  {
    question: "Quand l’assurance est-elle émise ?",
    answer: "Votre demande est d’abord validée par un conseiller, qui vérifie les informations. L’émission intervient ensuite, selon les conditions de l’assureur.",
  },
  {
    question: "Puis-je assurer plusieurs voyageurs ?",
    answer: "Oui. Le formulaire permet d’ajouter d’autres voyageurs au même voyage ; chacun renseigne son identité et son numéro de passeport.",
  },
  {
    question: "L’assurance suffit-elle pour obtenir un visa ?",
    answer: "Non. Elle fait souvent partie des pièces demandées, mais la décision de visa appartient à l’autorité consulaire. Votre conseiller vous aide à vérifier les exigences de votre destination.",
  },
  {
    question: "Mes informations sont-elles protégées ?",
    answer: "Elles servent uniquement à préparer votre demande d’assurance et sont traitées par l’équipe 3M. Le numéro de passeport n’est jamais affiché publiquement.",
  },
];

// ---- /tourisme -------------------------------------------------------------------------------------------------------

export const TOURISM_STEPS: StepItem[] = [
  { title: "Vous décrivez votre besoin", text: "Ville, dates, nombre de voyageurs, budget et préférences : plus votre demande est précise, plus la proposition est pertinente." },
  { title: "Un conseiller étudie votre demande", text: "Il compare les options disponibles auprès des prestataires et vérifie qu’elles correspondent à votre séjour." },
  { title: "Vous recevez une proposition", text: "Le devis vous est présenté pour décision : rien n’est réservé sans votre accord." },
];

export const TOURISM_FAQ: FaqItem[] = [
  {
    question: "Le devis m’engage-t-il ?",
    answer: "Non. Il vous est présenté pour décision ; aucune réservation n’est faite sans votre accord.",
  },
  {
    question: "Puis-je demander plusieurs services dans la même demande ?",
    answer: "Oui : hébergement, véhicule ou pack professionnel peuvent être demandés ensemble, en cochant les services à inclure.",
  },
  {
    question: "Les tarifs sont-ils affichés sur la page ?",
    answer: "Non. Ils dépendent de la ville, des dates et des disponibilités ; ils vous sont communiqués dans le devis, avant tout engagement.",
  },
  {
    question: "Pourquoi un compte est-il demandé ?",
    answer: "Il relie votre demande à votre espace client, où vous suivez la réponse du conseiller et conservez vos échanges.",
  },
];

// ---- /consultation ---------------------------------------------------------------------------------------------------

export const CONSULTATION_STEPS: StepItem[] = [
  { title: "Vous choisissez votre sujet", text: "Immigration, visa, études, travail, regroupement familial ou autre projet : le conseiller qui vous répond connaît déjà votre besoin." },
  { title: "Un conseiller vous contacte", text: "Il analyse votre projet, vous pose les questions utiles et vous oriente vers les démarches adaptées à votre situation." },
  { title: "Vous décidez de la suite", text: "À l’issue de l’échange, vous poursuivez ou non avec une évaluation de profil, sans engagement." },
];

export const CONSULTATION_PREPARE: string[] = [
  "Votre projet en quelques phrases : pays visé, motif, calendrier souhaité",
  "Votre parcours : diplômes, expériences professionnelles, langues parlées",
  "Votre situation administrative : passeport en cours de validité ou non, démarches déjà entreprises",
  "Vos questions : listez-les pour ne rien oublier pendant l’échange",
];

export const CONSULTATION_FAQ: FaqItem[] = [
  {
    question: "La consultation est-elle vraiment sans engagement ?",
    answer: "Oui. La prise de rendez-vous est gratuite et sans engagement. Si vous décidez ensuite d’ouvrir un dossier, le montant des frais d’ouverture dépend de votre profil et vous est confirmé par écrit avant tout paiement.",
  },
  {
    question: "Dois-je avoir tous mes documents avant de demander un rendez-vous ?",
    answer: "Non. Le premier échange sert justement à identifier les pièces utiles. Munissez-vous simplement des informations de base sur votre parcours et votre projet.",
  },
  {
    question: "Le conseiller peut-il me garantir un visa ?",
    answer: "Non, et méfiez-vous de quiconque le promet : seules les autorités décident. Le conseiller vous explique la voie la plus réaliste, les pièces à fournir et les points de vigilance.",
  },
  {
    question: "Puis-je préférer WhatsApp à un appel ?",
    answer: "Vous laissez votre numéro dans le formulaire et vous pouvez aussi écrire directement à l’équipe sur WhatsApp : l’échange se poursuit sur le canal qui vous convient.",
  },
];

// ---- /destinations ---------------------------------------------------------------------------------------------------

export const DESTINATIONS_CRITERIA: string[] = [
  "Votre objectif : études, travail, visite ou installation durable déterminent les voies réellement ouvertes",
  "Votre profil : diplômes, expérience, langues parlées et niveau d’autonomie financière",
  "Les conditions d’entrée du pays : documents exigés, preuves de ressources, assurance, examens de langue",
  "Les frais à prévoir, y compris ceux payés à des tiers : autorités, centres de visa, traductions, assurance",
  "Votre calendrier : certaines démarches demandent une longue préparation, d’autres des rendez-vous à prendre tôt",
  "Les sources officielles du pays : la page de chaque destination renvoie vers elles et indique la date de leur dernière vérification",
];

export const DESTINATIONS_FAQ: FaqItem[] = [
  {
    question: "Comment choisir entre plusieurs destinations ?",
    answer: "Partez de votre objectif et de votre profil, puis comparez les conditions d’entrée et les frais. L’évaluation gratuite le fait pour vous : elle rapproche votre parcours de plusieurs destinations accompagnées et vous explique les écarts.",
  },
  {
    question: "Une destination est-elle plus facile qu’une autre ?",
    answer: "Cela dépend de votre profil. Une même destination peut être accessible pour un parcours et très exigeante pour un autre ; aucun classement universel n’a de sens et aucun résultat n’est promis.",
  },
  {
    question: "Les informations des pages destinations sont-elles à jour ?",
    answer: "Elles s’appuient sur les sources officielles de chaque pays, avec leur date de dernière vérification. Les règles évoluent : confirmez toujours les conditions auprès de votre conseiller et du portail officiel avant de payer ou de déposer.",
  },
  {
    question: "Puis-je viser plusieurs pays en parallèle ?",
    answer: "Oui, tant que chaque dossier reste cohérent. Votre conseiller vous aide à prioriser pour éviter de multiplier des démarches payantes qui ne vous correspondent pas.",
  },
];

// ---- /formation ------------------------------------------------------------------------------------------------------

export const FORMATION_FAQ: FaqItem[] = [
  {
    question: "À qui s’adresse cette formation ?",
    answer: "Aux personnes qui souhaitent comprendre l’organisation d’une agence de voyage et renforcer leurs bases en relation client, en billetterie et en suivi de dossier : débutants, personnes en reconversion ou membres d’une petite équipe.",
  },
  {
    question: "La formation permet-elle d’obtenir un visa ou un emploi ?",
    answer: "Non. Elle transmet des repères professionnels sur le métier d’agent de voyage ; elle n’a aucun lien avec l’obtention d’un visa et ne promet ni poste ni résultat.",
  },
  {
    question: "Délivre-t-elle un diplôme ?",
    answer: "Non. Une attestation de participation peut être remise lorsque l’assiduité et les exercices prévus sont validés ; ce n’est pas un diplôme.",
  },
  {
    question: "Le programme peut-il être adapté à mon équipe ou à mon besoin ?",
    answer: "Oui. Le contenu peut être adapté après un échange avec l’équipe formation, qui confirme les dates et le devis avant toute inscription ou tout paiement.",
  },
  {
    question: "Comment m’inscrire ou demander un programme sur mesure ?",
    answer: "Utilisez la demande de programme adapté en bas de cette page : l’équipe vous répond pour préciser le format, les dates et le devis. Rien n’est facturé avant votre accord.",
  },
];

// ---- /tarifs : décomposition du coût total ----------------------------------------------------------------------------

export const TARIFS_COST_PARTS: CommitmentItem[] = [
  { title: "Frais d’ouverture de dossier", text: "Ils lancent le traitement de votre dossier. Leur montant dépend de votre profil et vous est confirmé par écrit avant tout paiement ; un reçu vous est remis." },
  { title: "Honoraires de l’accompagnement", text: "Ils rémunèrent le service demandé (préparation, vérification, suivi). Ils sont communiqués pour le service précis que vous choisissez, avant tout règlement." },
  { title: "Frais payés à des tiers", text: "Autorités, consulats, centres de visa ou biométriques, assureurs, traducteurs : ces frais sont facturés par ces organismes, indiqués séparément et jamais présumés inclus." },
];

/**
 * Blocs concrets affichés sur /tarifs (montants indicatifs autorisés ici uniquement).
 * Distinct de TARIFS_COST_PARTS, qui reste sans chiffre pour les autres pages enrichies.
 */
export const TARIFS_CONCRETE_BLOCKS: CommitmentItem[] = [
  {
    title: "Ouverture de dossier — à partir de 65 000 FCFA",
    text: "Lance l’examen conseiller et le suivi administratif. Le montant dépend du type de projet (travail, études, visiteur) et vous est confirmé par écrit avant règlement.",
  },
  {
    title: "Services inclus dans les honoraires d’agence",
    text: "Orientation du parcours, checklist documentaire, relecture des pièces, protocole d’accompagnement, suivi de statut et messagerie avec un conseiller — dans le périmètre écrit du service choisi.",
  },
  {
    title: "Frais externes exclus",
    text: "Autorités et consulats, centres de visa / biométrie, examens médicaux, assurances, traductions, billets d’avion, frais d’inscription universitaire et tout fournisseur tiers.",
  },
  {
    title: "Remboursement et annulation",
    text: "Pas de remboursement automatique. Les conditions d’arrêt ou de remboursement figurent dans le protocole signé avant paiement. Les frais déjà versés à des tiers suivent les règles de ces organismes ; les frais d’ouverture ne sont en principe pas remboursables une fois le traitement engagé, sauf disposition légale impérative contraire.",
  },
];

/**
 * Exemples de fourchettes d’honoraires d’agence (hors frais tiers).
 * Indicatifs uniquement — devis écrit avant engagement.
 */
export type TarifsFeeExample = {
  label: string;
  range: string;
  detail: string;
  /** Mention courte affichée sous le montant (jamais de montant ici : les fourchettes restent dans `range`). */
  note?: string;
};

export const TARIFS_FEE_EXAMPLES: TarifsFeeExample[] = [
  {
    label: "e-Visa / court séjour simple",
    range: "65 000 – 150 000 FCFA",
    detail: "Ouverture + préparation et dépôt guidé. Exemple typique pour une démarche e-Visa ou un visa court séjour à faible complexité.",
    note: "Honoraires indicatifs selon le profil, devis écrit avant engagement.",
  },
  {
    label: "Visa Schengen / études Europe",
    range: "200 000 – 450 000 FCFA",
    detail: "Honoraires d’accompagnement (checklist, relecture, protocole, suivi). Hors frais consulaires, biométrie et traductions.",
    note: "Honoraires indicatifs selon le profil, devis écrit avant engagement.",
  },
  {
    label: "Canada études",
    range: "350 000 – 800 000 FCFA",
    detail: "Dossier plus dense (pièces, chronologie, suivi prolongé). Le devis précise le périmètre et la formule (intégral, échelonné ou différé).",
    note: "Selon profil et programme.",
  },
  {
    label: "Canada travail",
    range: "350 000 – 800 000 FCFA",
    detail: "Dossier plus dense (pièces, chronologie, suivi prolongé). Le devis précise le périmètre et la formule (intégral, échelonné ou différé).",
    note: "Selon profil et programme.",
  },
];

/** Lignes d’un exemple de devis détaillé (honoraires agence uniquement). */
export type TarifsDevisLine = {
  poste: string;
  montant: string;
  note: string;
};

export const TARIFS_SAMPLE_DEVIS: {
  title: string;
  subtitle: string;
  lines: TarifsDevisLine[];
  total: string;
  disclaimer: string;
} = {
  title: "Exemple de devis — visa études France",
  subtitle: "Honoraires d’agence indicatifs pour un dossier études type (hors frais consulaires et universitaires).",
  lines: [
    { poste: "Ouverture de dossier", montant: "65 000 FCFA", note: "Examen conseiller + checklist initiale" },
    { poste: "Accompagnement documentaire", montant: "180 000 FCFA", note: "Relecture pièces, protocole, suivi statut" },
    { poste: "Coordination dépôt / rendez-vous", montant: "55 000 FCFA", note: "Selon le centre de visa compétent" },
  ],
  total: "300 000 FCFA",
  disclaimer:
    "Montants indicatifs pour se situer. Le devis écrit confirmé peut être inférieur ou supérieur selon le profil. Frais de visa, biométrie, traductions, scolarité et billet restent à la charge du candidat.",
};

// ---- /partenaires (français et anglais) ------------------------------------------------------------------------------

export const PARTNERS_FAQ: { fr: FaqItem[]; en: FaqItem[] } = {
  fr: [
    {
      question: "Quels profils sont présentés aux employeurs et aux agences ?",
      answer: "Uniquement des profils anonymisés dont le candidat a autorisé le partage. Chaque fiche de synthèse est relue et validée par un administrateur de 3M avant d’être visible, et elle ne contient ni coordonnées ni numéros de pièces.",
    },
    {
      question: "Le portrait du candidat figure-t-il sur la fiche ?",
      answer: "Seulement si le candidat a donné un accord distinct pour la photo. Sans cet accord, la fiche est diffusée sans portrait.",
    },
    {
      question: "Comment les organisations sont-elles vérifiées ?",
      answer: "Toute demande d’accès est examinée avant l’ouverture d’un compte : les identifiants sont remis par 3M après examen de l’inscription. Il n’y a aucun accès automatique.",
    },
    {
      question: "Qui décide de l’embauche et de l’immigration ?",
      answer: "L’employeur décide du recrutement, les autorités décident de l’immigration. 3M assure le suivi administratif entre les parties et ne promet aucune issue.",
    },
  ],
  en: [
    {
      question: "Which profiles are shown to employers and agencies?",
      answer: "Only anonymised profiles that the candidate has agreed to share. Each summary sheet is reviewed and approved by a 3M administrator before it becomes visible, and it contains no contact details or document numbers.",
    },
    {
      question: "Does the candidate’s portrait appear on the sheet?",
      answer: "Only if the candidate has given a separate consent for the photo. Without it, the sheet is shared without a portrait.",
    },
    {
      question: "How are organisations verified?",
      answer: "Every access request is reviewed before an account is opened: credentials are issued by 3M after the registration is examined. There is no automatic access.",
    },
    {
      question: "Who decides on hiring and immigration?",
      answer: "The employer decides on recruitment and the authorities decide on immigration. 3M handles the administrative follow-up between the parties and does not guarantee any outcome.",
    },
  ],
};
