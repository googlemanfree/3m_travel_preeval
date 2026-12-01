/**
 * Pré-évaluation en 3 questions, sans compte : destination, projet, situation.
 * Résultat = « pistes à examiner, à confirmer avec un conseiller ». Jamais « éligible » ni « refusé », aucune promesse de visa,
 * d'emploi, d'admission ou de délai. Rien n'est envoyé ni enregistré : le calcul se fait sur l'appareil. Fonctions pures.
 */
export const QUICK_PROJECTS = ["etudes", "travail", "visite", "famille"] as const;
export type QuickProject = (typeof QUICK_PROJECTS)[number];
export const QUICK_PROJECT_LABEL: Record<QuickProject, string> = { etudes: "Étudier", travail: "Travailler", visite: "Voyager ou rendre visite", famille: "Rejoindre ma famille" };

export const QUICK_SITUATIONS = ["student", "employee", "jobseeker", "entrepreneur", "other"] as const;
export type QuickSituation = (typeof QUICK_SITUATIONS)[number];
export const QUICK_SITUATION_LABEL: Record<QuickSituation, string> = { student: "Étudiant(e)", employee: "Salarié(e)", jobseeker: "En recherche d'emploi", entrepreneur: "Entrepreneur(e) / indépendant(e)", other: "Autre situation" };

export type QuickAnswers = { destination: string; project: QuickProject; situation: QuickSituation };
export type QuickOrientation = { title: string; leads: string[]; toPrepare: string[]; caveat: string; accountPath: string };

const LEADS: Record<QuickProject, string[]> = {
  etudes: [
    "Choisir un programme et un établissement reconnus dans le pays visé, avec leurs dates de rentrée et leurs conditions d'admission.",
    "Vérifier les frais de scolarité et les preuves de ressources exigées pour votre cas.",
    "Se renseigner sur le titre de séjour étudiant auprès de l'autorité officielle du pays.",
  ],
  travail: [
    "Identifier les métiers demandés dans le pays visé et les conditions de reconnaissance de vos diplômes.",
    "Voir si une offre d'un employeur, une autorisation de travail ou un autre parcours est exigé pour votre profil.",
    "Vérifier le niveau de langue attendu et les tests acceptés.",
  ],
  visite: [
    "Vérifier si un visa est exigé pour votre nationalité et pour la durée prévue du séjour.",
    "Préparer le motif du voyage, l'hébergement, l'assurance voyage et les preuves de ressources.",
    "Prévoir assez de temps avant le départ : les délais dépendent de l'autorité, pas de l'agence.",
  ],
  famille: [
    "Vérifier les liens familiaux reconnus et les conditions du membre de la famille qui réside dans le pays visé.",
    "Réunir les actes d'état civil (traduits et légalisés si nécessaire) et les preuves de ressources et de logement.",
    "Se renseigner sur les délais et les démarches auprès de l'autorité officielle du pays.",
  ],
};

const PREPARE: Record<QuickSituation, string[]> = {
  student: ["Relevés de notes et diplômes déjà obtenus", "Passeport valide", "Projet d'études (domaine, niveau, établissements visés)"],
  employee: ["CV à jour", "Attestations d'emploi et d'expérience", "Diplômes et passeport valide"],
  jobseeker: ["CV à jour", "Diplômes et attestations de formation", "Passeport valide et niveau de langue connu"],
  entrepreneur: ["Justificatifs de l'activité (immatriculation, relevés)", "CV ou présentation de l'activité", "Passeport valide"],
  other: ["Passeport valide", "Pièces d'identité et état civil", "Un court résumé de votre projet"],
};

export function isQuickProject(value: unknown): value is QuickProject {
  return (QUICK_PROJECTS as readonly string[]).includes(String(value));
}
export function isQuickSituation(value: unknown): value is QuickSituation {
  return (QUICK_SITUATIONS as readonly string[]).includes(String(value));
}

export function quickOrientation(answers: QuickAnswers): QuickOrientation {
  const destination = answers.destination.trim();
  return {
    title: `${QUICK_PROJECT_LABEL[answers.project]} — ${destination || "destination à préciser"}`,
    leads: LEADS[answers.project],
    toPrepare: PREPARE[answers.situation],
    caveat: "Ce sont des pistes à examiner, pas une décision : les conditions changent selon votre profil et la décision revient toujours aux autorités, aux établissements et aux employeurs. À confirmer avec un conseiller. Aucune promesse de visa, d'emploi, d'admission ou de délai.",
    accountPath: `/register?destination=${encodeURIComponent(destination)}`,
  };
}
