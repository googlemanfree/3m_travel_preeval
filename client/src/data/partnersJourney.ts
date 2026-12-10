/**
 * Parcours public « Employeurs et agences partenaires » (/partenaires et /en/partners).
 * Mêmes règles que les autres contenus de campagne : aucun chiffre assorti d'une unité, aucun client ni partenaire cité,
 * aucune promesse d'emploi ou de visa, aucun délai ni tarif publié. Le modèle économique décidé le 2026-12-09
 * (accès gratuit pour les recruteurs validés, 3M rémunéré au placement) est énoncé sans barème : il est confirmé par écrit.
 */
export type Lang = "fr" | "en";
type L<T> = Record<Lang, T>;
export type JourneyCard = { title: string; text: string };

export const PARTNERS_JOURNEY_PATHS: L<string> = { fr: "/partenaires", en: "/en/partners" };

export const PARTNERS_HERO: L<{ eyebrow: string; title: string; lead: string; primary: string; agency: string; login: string; candidate: string }> = {
  fr: {
    eyebrow: "Employeurs et agences partenaires",
    title: "Recrutez en Afrique des profils vérifiés, préparés et suivis par 3M",
    lead: "Employeurs, cabinets de recrutement et agences de placement signent un partenariat avec 3M TRAVEL AGENCY. Nous recevons les candidats, vérifions leurs profils et leurs justificatifs, préparons une fiche synthèse validée, puis vous présentons des profils anonymisés. Vous sélectionnez ; nous assurons le suivi administratif jusqu’au départ.",
    primary: "Demander un partenariat employeur",
    agency: "Je suis une agence de placement",
    login: "Déjà partenaire — se connecter",
    candidate: "Vous êtes candidat ? Évaluer mon profil gratuitement",
  },
  en: {
    eyebrow: "Employer and agency partners",
    title: "Recruit verified African talent, prepared and followed up by 3M",
    lead: "Employers, recruitment firms and placement agencies sign a partnership with 3M TRAVEL AGENCY. We receive candidates, check their profiles and supporting documents, prepare an approved summary sheet, then present anonymised profiles to you. You select; we handle the administrative follow-up until departure.",
    primary: "Request an employer partnership",
    agency: "I am a placement agency",
    login: "Already a partner — sign in",
    candidate: "Are you a candidate? Assess my profile for free",
  },
};

export const PARTNERS_WHY: L<{ title: string; intro: string; items: JourneyCard[] }> = {
  fr: {
    title: "Pourquoi confier vos recrutements à 3M",
    intro: "Un seul interlocuteur en Afrique pour recevoir, vérifier et préparer les candidats, avant et après votre sélection.",
    items: [
      { title: "Un vivier déjà évalué", text: "Les candidats arrivent par notre évaluation gratuite. Chaque profil est examiné par un conseiller avant d’être proposé à un recruteur." },
      { title: "Des informations contrôlées", text: "Ce que le candidat déclare dans son CV est rapproché de ses justificatifs. Une information non justifiée ou incohérente est signalée, pas présentée comme acquise." },
      { title: "Un dossier prêt à l’emploi", text: "Fiche synthèse validée par un administrateur, disponible en français et en anglais, avec le suivi des traductions de documents." },
      { title: "Le suivi après la sélection", text: "Une fois le candidat retenu, 3M accompagne les démarches administratives : contrat, pièces, procédure consulaire. Vous gardez un seul interlocuteur." },
    ],
  },
  en: {
    title: "Why entrust your recruitment to 3M",
    intro: "One point of contact in Africa to receive, check and prepare candidates, before and after your selection.",
    items: [
      { title: "A pre-assessed talent pool", text: "Candidates come through our free assessment. Every profile is reviewed by an advisor before it is offered to a recruiter." },
      { title: "Checked information", text: "What the candidate states in the CV is matched against supporting documents. Unsupported or inconsistent information is flagged, never presented as established." },
      { title: "A ready-to-use file", text: "A summary sheet approved by an administrator, available in French and English, with document translations tracked." },
      { title: "Follow-up after selection", text: "Once a candidate is chosen, 3M supports the administrative steps: contract, documents, consular procedure. You keep a single point of contact." },
    ],
  },
};

export const PARTNERS_PROCESS: L<{ title: string; intro: string; steps: JourneyCard[] }> = {
  fr: {
    title: "Comment nous vérifions et traitons chaque profil",
    intro: "Le même circuit pour tous les candidats, du premier contact à la présentation. Chaque étape est enregistrée dans le dossier.",
    steps: [
      { title: "Évaluation du profil", text: "Le candidat dépose son CV et son projet. Un conseiller 3M évalue le profil et lui adresse un bilan écrit." },
      { title: "Justificatifs demandés", text: "Le bilan liste les pièces à fournir selon ce que le CV affirme : diplômes, attestations d’emploi, niveau de langue, pièce d’identité." },
      { title: "Rapprochement CV / documents", text: "Chaque information du CV est confrontée à sa pièce justificative. Une incohérence ou une pièce manquante est signalée au candidat et doit être levée avant toute présentation." },
      { title: "Traduction suivie", text: "Les documents à traduire sont suivis pièce par pièce. Une traduction n’est marquée vérifiée qu’après contrôle par l’équipe." },
      { title: "Fiche synthèse validée", text: "Un administrateur rédige et valide la fiche synthèse du candidat, exportable en français ou en anglais, sans coordonnées personnelles." },
      { title: "Présentation anonymisée", text: "Avec l’accord du candidat, le profil devient visible des recruteurs validés dans la CVthèque ou vous est proposé pour un besoin précis." },
      { title: "Sélection et suivi", text: "Vous enregistrez votre décision dans votre espace. 3M informe le candidat et poursuit les démarches administratives avec vous." },
    ],
  },
  en: {
    title: "How we check and process every profile",
    intro: "The same process for every candidate, from first contact to presentation. Each step is logged in the file.",
    steps: [
      { title: "Profile assessment", text: "The candidate submits a CV and project. A 3M advisor assesses the profile and sends a written report." },
      { title: "Supporting documents requested", text: "The report lists the documents to provide based on what the CV claims: diplomas, employment certificates, language level, identity document." },
      { title: "CV / documents cross-check", text: "Each CV statement is checked against its supporting document. Any inconsistency or missing document is flagged to the candidate and must be resolved before any presentation." },
      { title: "Tracked translation", text: "Documents that need translating are tracked one by one. A translation is marked verified only after the team has checked it." },
      { title: "Approved summary sheet", text: "An administrator writes and approves the candidate’s summary sheet, exportable in French or English, without personal contact details." },
      { title: "Anonymised presentation", text: "With the candidate’s agreement, the profile becomes visible to approved recruiters in the talent pool or is proposed to you for a specific need." },
      { title: "Selection and follow-up", text: "You record your decision in your workspace. 3M informs the candidate and carries on the administrative steps with you." },
    ],
  },
};

export const PARTNERS_GUARANTEES: L<{ title: string; items: JourneyCard[] }> = {
  fr: {
    title: "Nos engagements",
    items: [
      { title: "Organisations vérifiées", text: "Aucun accès automatique : chaque organisation est contrôlée par 3M avant l’ouverture de son compte." },
      { title: "Consentement du candidat", text: "Un profil n’est partagé qu’avec l’accord actif du candidat, qu’il peut retirer depuis son espace." },
      { title: "Coordonnées protégées", text: "Le téléphone et l’e-mail du candidat ne figurent jamais sur la fiche : le contact passe par 3M." },
      { title: "Téléchargements tracés", text: "Chaque téléchargement de fiche synthèse est enregistré et soumis à l’accord de 3M." },
    ],
  },
  en: {
    title: "Our commitments",
    items: [
      { title: "Verified organisations", text: "No automatic access: every organisation is checked by 3M before its account is opened." },
      { title: "Candidate consent", text: "A profile is shared only with the candidate’s active agreement, which can be withdrawn from their space." },
      { title: "Protected contact details", text: "The candidate’s phone and email never appear on the sheet: contact goes through 3M." },
      { title: "Logged downloads", text: "Every summary sheet download is recorded and subject to 3M approval." },
    ],
  },
};

export const PARTNERS_MODEL: L<{ title: string; items: string[]; note: string }> = {
  fr: {
    title: "Un partenariat sans abonnement",
    items: [
      "Inscription et accès à la CVthèque gratuits pour toute organisation validée par 3M.",
      "Dépôt de besoins, offres d’emploi et suggestions de profils inclus dans votre espace.",
      "3M est rémunéré uniquement lorsqu’un candidat est retenu, selon les conditions convenues par écrit avec votre organisation.",
    ],
    note: "Aucun frais n’est demandé aux candidats pour être présentés à un recruteur.",
  },
  en: {
    title: "A partnership with no subscription",
    items: [
      "Registration and talent pool access are free for every organisation approved by 3M.",
      "Hiring needs, job offers and profile suggestions are included in your workspace.",
      "3M is paid only when a candidate is hired, under terms agreed in writing with your organisation.",
    ],
    note: "Candidates are never charged to be presented to a recruiter.",
  },
};

/** Titre et description partagés entre le SEO client (setPageSeo) et le prerender serveur. */
export const PARTNERS_SEO: L<{ title: string; description: string }> = {
  fr: {
    title: "Employeurs et agences partenaires | 3M TRAVEL AGENCY",
    description: "Recrutez en Afrique des profils vérifiés : CV contrôlé face aux justificatifs, fiche synthèse validée FR/EN, profils anonymisés. Accès gratuit.",
  },
  en: {
    title: "Employer and agency partners | 3M TRAVEL AGENCY",
    description: "Recruit verified African talent: CVs checked against supporting documents, approved FR/EN summary sheets, anonymised profiles. Free access.",
  },
};
