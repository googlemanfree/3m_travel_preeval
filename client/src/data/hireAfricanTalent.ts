/** Contenu de la page « Hire African Talent » (EN) / « Recruter des talents africains » (FR). Délais « à confirmer » : aucune promesse. */
export type Lang = "fr" | "en";
type L<T> = Record<Lang, T>;

export const HIRE_PATHS: L<string> = { fr: "/recruter-des-talents-africains", en: "/en/hire-african-talent" };

export const HIRE_STEPS: L<Array<{ title: string; text: string; delay: string }>> = {
  fr: [
    { title: "Votre besoin", text: "Vous décrivez le poste, le nombre de postes, la date de début et le pays.", delay: "Délai : à confirmer" },
    { title: "Présélection", text: "L'équipe cherche dans le vivier les candidats qui correspondent au besoin et qui ont accepté d'être présentés.", delay: "Délai : à confirmer" },
    { title: "Vérification", text: "Contrôle de cohérence des diplômes, de l'expérience, de la langue et des pièces fournies par le candidat.", delay: "Délai : à confirmer" },
    { title: "Profils anonymisés", text: "Vous recevez des fiches sans nom, sans photo et sans document. Les détails ne sont communiqués qu'avec l'accord du candidat.", delay: "Délai : à confirmer" },
    { title: "Accompagnement", text: "Mise en relation, puis suivi des démarches administratives du candidat. Les décisions des autorités et des employeurs restent indépendantes de l'agence.", delay: "Délai : à confirmer" },
  ],
  en: [
    { title: "Your need", text: "You describe the role, the number of positions, the start date and the country.", delay: "Timing: to be confirmed" },
    { title: "Shortlisting", text: "Our team looks in the talent pool for candidates who match the need and who agreed to be presented.", delay: "Timing: to be confirmed" },
    { title: "Verification", text: "Consistency checks on diplomas, experience, language level and the documents supplied by the candidate.", delay: "Timing: to be confirmed" },
    { title: "Anonymised profiles", text: "You receive profiles with no name, no photo and no documents. Details are shared only with the candidate's agreement.", delay: "Timing: to be confirmed" },
    { title: "Support", text: "Introduction, then follow-up of the candidate's administrative steps. Decisions by authorities and employers remain independent of the agency.", delay: "Timing: to be confirmed" },
  ],
};

export const HIRE_WE_CHECK: L<string[]> = {
  fr: ["Cohérence des diplômes et de leurs dates", "Expérience professionnelle déclarée", "Niveau de langue", "Pièces d'identité et de voyage fournies (validité)"],
  en: ["Consistency of diplomas and their dates", "Declared work experience", "Language level", "Identity and travel documents supplied (validity)"],
};

export const HIRE_WE_NEVER: L<string[]> = {
  fr: ["Faire payer des frais de placement au candidat (convention n° 181 de l'OIT)", "Promettre un visa, un emploi ou un délai", "Transmettre le profil d'un candidat sans son accord", "Publier un nom, un logo ou une photo sans accord écrit"],
  en: ["Charge the candidate any placement fee (ILO Convention No. 181)", "Promise a visa, a job or a timeline", "Pass on a candidate's profile without their agreement", "Publish a name, logo or photo without written agreement"],
};

/** Fiches fictives : jamais présentées comme réelles, sans nom, sans photo, sans document. */
export interface ExampleTalent {
  id: string;
  trade: L<string>;
  years: number;
  education: L<string>;
  languages: L<string>;
  availability: L<string>;
  targets: L<string>;
}
export const EXAMPLE_TALENTS: ExampleTalent[] = [
  { id: "E1", trade: { fr: "Électricien du bâtiment", en: "Building electrician" }, years: 6, education: { fr: "Diplôme technique en électricité (niveau BTS)", en: "Technical diploma in electrical installation (associate level)" }, languages: { fr: "Français courant, anglais intermédiaire", en: "Fluent French, intermediate English" }, availability: { fr: "À partir de 3 mois", en: "From 3 months" }, targets: { fr: "Canada, Luxembourg", en: "Canada, Luxembourg" } },
  { id: "E2", trade: { fr: "Infirmier", en: "Nurse" }, years: 4, education: { fr: "Diplôme d'État d'infirmier", en: "State nursing diploma" }, languages: { fr: "Français courant, anglais intermédiaire", en: "Fluent French, intermediate English" }, availability: { fr: "À partir de 6 mois", en: "From 6 months" }, targets: { fr: "Belgique, Canada", en: "Belgium, Canada" } },
  { id: "E3", trade: { fr: "Développeur logiciel", en: "Software developer" }, years: 5, education: { fr: "Master en informatique", en: "Master's degree in computer science" }, languages: { fr: "Français courant, anglais courant", en: "Fluent French, fluent English" }, availability: { fr: "À partir de 2 mois", en: "From 2 months" }, targets: { fr: "Allemagne, Portugal, Canada", en: "Germany, Portugal, Canada" } },
  { id: "E4", trade: { fr: "Soudeur", en: "Welder" }, years: 8, education: { fr: "Certificat d'aptitude professionnelle en soudure", en: "Vocational certificate in welding" }, languages: { fr: "Français courant", en: "Fluent French" }, availability: { fr: "À partir de 3 mois", en: "From 3 months" }, targets: { fr: "Canada, Pologne", en: "Canada, Poland" } },
  { id: "E5", trade: { fr: "Comptable", en: "Accountant" }, years: 7, education: { fr: "Licence en comptabilité et gestion", en: "Bachelor's degree in accounting and management" }, languages: { fr: "Français courant, anglais intermédiaire", en: "Fluent French, intermediate English" }, availability: { fr: "À partir de 2 mois", en: "From 2 months" }, targets: { fr: "Luxembourg, Belgique", en: "Luxembourg, Belgium" } },
];

export const HIRE_COPY: L<{
  eyebrow: string; title: string; intro: string; notice: string; primary: string; secondary: string;
  stepsTitle: string; stepsIntro: string; checkTitle: string; neverTitle: string;
  trustTitle: string; trustIntro: string; trustVerify: string; trustCharter: string;
  examplesTitle: string; examplesIntro: string; exampleBadge: string;
  formTitle: string; formIntro: string; seoTitle: string; seoDescription: string;
  labels: Record<"company" | "country" | "role" | "positions" | "startDate" | "contactName" | "contactEmail" | "contactPhone" | "message" | "consent" | "submit" | "sending" | "success" | "error", string>;
  fields: { years: string; education: string; languages: string; availability: string; targets: string };
}> = {
  fr: {
    eyebrow: "Employeurs et agences · Recrutement international", title: "Recruter des talents africains",
    intro: "Déposez votre besoin : 3M TRAVEL AGENCY présélectionne et vérifie des candidats, puis vous présente des profils anonymisés, avec l'accord de chaque candidat.",
    notice: "Le dépôt d'un besoin ne donne pas accès aux profils. Aucun frais de placement n'est facturé au candidat. Les décisions des autorités et des employeurs restent indépendantes de l'agence.",
    primary: "Déposer un besoin de recrutement", secondary: "Vérifier une agence avant de payer",
    stepsTitle: "Cinq étapes, un interlocuteur", stepsIntro: "Les délais sont indicatifs et seront confirmés avec vous.",
    checkTitle: "Ce que nous vérifions", neverTitle: "Ce que nous ne faisons jamais",
    trustTitle: "Vérifiez qui nous sommes", trustIntro: "Recoupez ces informations avant de nous confier un besoin.", trustVerify: "Vérifier une agence avant de payer", trustCharter: "Charte de recrutement éthique : en cours de rédaction, publiée après validation.",
    examplesTitle: "À quoi ressemble une fiche", examplesIntro: "Ces fiches sont des exemples fictifs, créés pour montrer le format. Elles ne représentent aucun candidat réel.", exampleBadge: "Exemple",
    formTitle: "Déposer un besoin de recrutement", formIntro: "Votre demande arrive directement à l'équipe, qui vous répond. Elle ne donne pas accès aux profils.",
    seoTitle: "Recruter des talents africains | 3M TRAVEL AGENCY", seoDescription: "Déposez un besoin de recrutement : présélection, vérification et profils anonymisés de candidats africains, avec l'accord de chaque candidat et sans frais pour le candidat.",
    labels: { company: "Entreprise ou agence", country: "Pays de l'emploi", role: "Poste recherché", positions: "Nombre de postes", startDate: "Date de début souhaitée", contactName: "Nom du contact", contactEmail: "E-mail professionnel", contactPhone: "Téléphone (facultatif)", message: "Précisions (facultatif)", consent: "J'accepte que 3M TRAVEL AGENCY me contacte au sujet de cette demande.", submit: "Envoyer le besoin", sending: "Envoi…", success: "Besoin reçu. Référence :", error: "L'envoi a échoué. Vérifiez les champs ou réessayez plus tard." },
    fields: { years: "Expérience", education: "Formation", languages: "Langues", availability: "Disponibilité", targets: "Pays visés" },
  },
  en: {
    eyebrow: "Employers and agencies · International recruitment", title: "Hire African talent",
    intro: "Submit your hiring need: 3M TRAVEL AGENCY shortlists and checks candidates, then presents anonymised profiles, with each candidate's agreement.",
    notice: "Submitting a need does not give access to profiles. No placement fee is ever charged to the candidate. Decisions by authorities and employers remain independent of the agency.",
    primary: "Submit a hiring need", secondary: "Check an agency before paying",
    stepsTitle: "Five steps, one point of contact", stepsIntro: "Timings are indicative and will be confirmed with you.",
    checkTitle: "What we check", neverTitle: "What we never do",
    trustTitle: "Check who we are", trustIntro: "Cross-check this information before entrusting us with a need.", trustVerify: "Check an agency before paying", trustCharter: "Ethical recruitment charter: being drafted, published after validation.",
    examplesTitle: "What a profile looks like", examplesIntro: "These profiles are fictitious examples created to show the format. They do not represent any real candidate.", exampleBadge: "Example",
    formTitle: "Submit a hiring need", formIntro: "Your request goes straight to our team, who will reply. It does not give access to profiles.",
    seoTitle: "Hire African talent | 3M TRAVEL AGENCY", seoDescription: "Submit a hiring need: shortlisting, verification and anonymised profiles of African candidates, with each candidate's agreement and no fee to the candidate.",
    labels: { company: "Company or agency", country: "Country of employment", role: "Role", positions: "Number of positions", startDate: "Desired start date", contactName: "Contact name", contactEmail: "Work e-mail", contactPhone: "Phone (optional)", message: "Details (optional)", consent: "I agree that 3M TRAVEL AGENCY may contact me about this request.", submit: "Send the need", sending: "Sending…", success: "Need received. Reference:", error: "Sending failed. Check the fields or try again later." },
    fields: { years: "Experience", education: "Education", languages: "Languages", availability: "Availability", targets: "Target countries" },
  },
};
