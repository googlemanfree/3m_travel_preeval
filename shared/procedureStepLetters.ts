/**
 * Checklist d'une étape officielle et modèles de lettres, préparés depuis la fiche 360 en un clic.
 *
 * La fiche 360 montre déjà, pour chaque étape officielle (Entrée express, Arrima, SkillSelect…), les jalons attendus et leur état
 * (voir procedureMilestones). Ce module transforme une étape en message prêt à relire puis envoyer au candidat :
 *  - la checklist de l'étape : pièces à fournir et pièces à corriger, tirées des jalons, sans rien ajouter ;
 *  - les modèles de lettres que le candidat fait signer à l'entreprise qui l'a employé (attestation d'expérience, attestation
 *    d'emploi en cours), en français ou en anglais.
 *
 * Les modèles sont des trames de mise en forme, volontairement sobres : ils ne citent aucune règle officielle et le message rappelle que
 * les mentions exactes sont celles du programme visé, à vérifier par le conseiller. Le message s'ouvre toujours dans l'éditeur de la
 * fiche 360 : rien ne part sans relecture.
 */
import type { ProcedureMilestoneId, ProcedureTrack, ProcedureTrackStep } from "./procedureMilestones";

export type StepLetterTemplateId = "experience_attestation" | "current_employment";
export type StepLetterLanguage = "fr" | "en";

export type StepMessageContext = {
  fullName?: string | null;
  dossier?: string | null;
  destination?: string | null;
};

export type StepLetterTemplate = {
  id: StepLetterTemplateId;
  /** Libellé du bouton dans la fiche 360. */
  label: string;
  /** Jalon que la lettre sert à justifier. */
  milestone: ProcedureMilestoneId;
};

export const STEP_LETTER_TEMPLATES: readonly StepLetterTemplate[] = [
  { id: "experience_attestation", label: "Attestation d’expérience", milestone: "experience_letters" },
  { id: "current_employment", label: "Attestation d’emploi en cours", milestone: "experience_letters" },
];

/** Rappel affiché à côté des boutons et repris dans chaque message : les modèles ne remplacent pas les consignes officielles. */
export const STEP_LETTER_REVIEW_NOTE = "Modèles de mise en forme à relire avant envoi : les mentions exactes sont celles du programme officiel.";

const greeting = (context: StepMessageContext) => (context.fullName?.trim() ? `Bonjour ${context.fullName.trim()},` : "Bonjour,");
const dossierPart = (context: StepMessageContext) => (context.dossier?.trim() ? ` (dossier ${context.dossier.trim()})` : "");
const destinationPart = (context: StepMessageContext) => (context.destination?.trim() ? ` pour ${context.destination.trim()}` : "");
const SIGNATURE = "Cordialement,\n3M TRAVEL AGENCY";

/** Pièces de l'étape encore attendues : obligatoires manquantes, puis toute pièce à corriger ; les facultatives « si demandé » sont signalées. */
export function stepChecklistItems(step: Pick<ProcedureTrackStep, "milestones">): Array<{ label: string; note: string }> {
  return step.milestones
    .filter((milestone) => milestone.state === "missing" || milestone.state === "to_fix")
    .map((milestone) => ({
      label: milestone.label,
      note: milestone.state === "to_fix" ? "à corriger" : milestone.optional ? "seulement si l’autorité la demande" : "à fournir",
    }));
}

/** Message « checklist de l'étape » : null quand rien n'est attendu du candidat pour cette étape. */
export function buildStepChecklistMessage(step: Pick<ProcedureTrackStep, "label" | "description" | "milestones">, context: StepMessageContext): string | null {
  const items = stepChecklistItems(step);
  if (!items.length) return null;
  return [
    greeting(context),
    "",
    `Votre procédure${destinationPart(context)}${dossierPart(context)} arrive à l’étape officielle « ${step.label} ».`,
    step.description ? `En bref : ${step.description}` : "",
    "",
    "Pièces attendues pour cette étape :",
    ...items.map((item) => `• ${item.label} (${item.note})`),
    "",
    "Déposez chaque pièce dans votre espace, rubrique Documents, dès que vous l’avez. Votre conseiller la vérifie puis l’étape avance d’elle-même dans votre suivi.",
    "",
    SIGNATURE,
  ].filter((line, index, lines) => !(line === "" && lines[index - 1] === "")).join("\n");
}

const LETTER_BODY: Record<StepLetterTemplateId, Record<StepLetterLanguage, { title: string; lines: string[] }>> = {
  experience_attestation: {
    fr: {
      title: "ATTESTATION D’EXPÉRIENCE PROFESSIONNELLE",
      lines: [
        "Je soussigné(e) [nom et fonction du signataire], agissant pour [raison sociale de l’entreprise], [adresse complète, téléphone, e-mail], atteste que :",
        "",
        "[Nom complet de la personne], a occupé dans notre entreprise le poste de [intitulé exact du poste]",
        "du [date de début] au [date de fin],",
        "à raison de [nombre] heures par semaine ([temps plein / temps partiel]),",
        "avec une rémunération de [montant et devise] par [mois / an].",
        "",
        "Principales tâches exercées :",
        "- [tâche 1]",
        "- [tâche 2]",
        "- [tâche 3]",
        "",
        "[Si la personne a occupé plusieurs postes : indiquer chaque poste avec ses dates.]",
        "",
        "Fait à [ville], le [date].",
        "[Signature, nom, fonction et cachet de l’entreprise]",
      ],
    },
    en: {
      title: "EMPLOYMENT REFERENCE LETTER",
      lines: [
        "I, the undersigned [name and position of the signatory], on behalf of [company legal name], [full address, phone, e-mail], certify that:",
        "",
        "[Full name of the person] held the position of [exact job title] in our company",
        "from [start date] to [end date],",
        "working [number] hours per week ([full-time / part-time]),",
        "with a pay of [amount and currency] per [month / year].",
        "",
        "Main duties:",
        "- [duty 1]",
        "- [duty 2]",
        "- [duty 3]",
        "",
        "[If the person held several positions: list each position with its dates.]",
        "",
        "Issued in [city], on [date].",
        "[Signature, name, position and company stamp]",
      ],
    },
  },
  current_employment: {
    fr: {
      title: "ATTESTATION D’EMPLOI",
      lines: [
        "Je soussigné(e) [nom et fonction du signataire], agissant pour [raison sociale de l’entreprise], [adresse complète, téléphone, e-mail], atteste que :",
        "",
        "[Nom complet de la personne] occupe dans notre entreprise, depuis le [date d’entrée] et à ce jour, le poste de [intitulé exact du poste],",
        "sous [type de contrat], à raison de [nombre] heures par semaine,",
        "avec une rémunération actuelle de [montant et devise] par [mois / an].",
        "",
        "Principales tâches exercées :",
        "- [tâche 1]",
        "- [tâche 2]",
        "- [tâche 3]",
        "",
        "La présente attestation est délivrée à la demande de l’intéressé(e) pour servir et valoir ce que de droit.",
        "",
        "Fait à [ville], le [date].",
        "[Signature, nom, fonction et cachet de l’entreprise]",
      ],
    },
    en: {
      title: "CERTIFICATE OF EMPLOYMENT",
      lines: [
        "I, the undersigned [name and position of the signatory], on behalf of [company legal name], [full address, phone, e-mail], certify that:",
        "",
        "[Full name of the person] has been working in our company since [start date] and to this day as [exact job title],",
        "under [type of contract], [number] hours per week,",
        "with a current pay of [amount and currency] per [month / year].",
        "",
        "Main duties:",
        "- [duty 1]",
        "- [duty 2]",
        "- [duty 3]",
        "",
        "This certificate is issued at the request of the person concerned.",
        "",
        "Issued in [city], on [date].",
        "[Signature, name, position and company stamp]",
      ],
    },
  },
};

const LETTER_INTRO: Record<StepLetterTemplateId, string> = {
  experience_attestation: "chaque expérience professionnelle que vous avez déclarée doit être justifiée par une attestation signée de l’entreprise concernée. Voici un modèle à transmettre à votre ancien responsable ou au service du personnel, à faire imprimer sur papier à en-tête et signer.",
  current_employment: "votre emploi actuel doit être justifié par une attestation signée de l’entreprise qui vous emploie. Voici un modèle à transmettre à votre responsable ou au service du personnel, à faire imprimer sur papier à en-tête et signer.",
};

/** Message contenant le modèle de lettre, prêt à relire dans la fiche 360. */
export function buildStepLetterMessage(
  templateId: StepLetterTemplateId,
  language: StepLetterLanguage,
  step: Pick<ProcedureTrackStep, "label">,
  context: StepMessageContext,
): string {
  const body = LETTER_BODY[templateId][language];
  const template = STEP_LETTER_TEMPLATES.find((item) => item.id === templateId)!;
  return [
    greeting(context),
    "",
    `Pour l’étape officielle « ${step.label} » de votre procédure${destinationPart(context)}${dossierPart(context)}, ${LETTER_INTRO[templateId]}`,
    "",
    "Ce modèle sert de trame : les mentions exactes exigées sont celles du programme officiel, et votre conseiller les vérifie avec vous avant tout dépôt. Ne signez et ne faites signer que des informations exactes.",
    "",
    `— Modèle${language === "en" ? " en anglais" : ""} —`,
    "",
    body.title,
    "",
    ...body.lines,
    "",
    "— Fin du modèle —",
    "",
    `Une fois le document signé, déposez-le dans votre espace, rubrique Documents, sous le nom « ${template.label} ». Votre conseiller vous indique si une traduction est nécessaire.`,
    "",
    SIGNATURE,
  ].join("\n");
}

/** Modèles proposés pour une étape : seulement si elle attend des attestations d'expérience encore non validées. */
export function lettersForStep(step: Pick<ProcedureTrackStep, "milestones" | "state">): StepLetterTemplate[] {
  if (step.state === "done") return [];
  const pending = new Set(step.milestones.filter((milestone) => milestone.state !== "validated").map((milestone) => milestone.id));
  return STEP_LETTER_TEMPLATES.filter((template) => pending.has(template.milestone));
}

/** Étapes pour lesquelles la fiche 360 propose une action (checklist ou modèle) : non franchies et avec quelque chose à demander. */
export function actionableSteps(track: Pick<ProcedureTrack, "steps"> | null | undefined): ProcedureTrackStep[] {
  return (track?.steps ?? []).filter((step) => step.state !== "done" && (stepChecklistItems(step).length > 0 || lettersForStep(step).length > 0));
}
