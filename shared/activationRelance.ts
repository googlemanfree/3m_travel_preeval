/**
 * Relance des inscrits qui n'ont pas confirmé leur adresse e-mail : un compte non activé est un candidat perdu.
 * Trois rappels (2 h, 24 h, 72 h après l'inscription), jamais deux le même jour, arrêt à 7 jours ou dès l'activation.
 * Le rappel par WhatsApp ne contient jamais le lien d'activation (il prouverait l'adresse e-mail à quelqu'un qui n'en a pas la maîtrise) :
 * il renvoie vers la page qui permet de demander un nouveau lien.
 */

export const ACTIVATION_RELANCE_STEPS = [
  { step: 1, afterHours: 2 },
  { step: 2, afterHours: 24 },
  { step: 3, afterHours: 72 },
] as const;
export const ACTIVATION_RELANCE_MAX_AGE_HOURS = 7 * 24;
export const ACTIVATION_RELANCE_MIN_GAP_HOURS = 12;

export type ActivationReminderState = { count: number; at?: string };

export type ActivationRelancePlan = { due: false; reason: "verified" | "unreachable" | "too_early" | "too_late" | "done" | "too_soon_after_last" } | { due: true; step: 1 | 2 | 3 };

export function planActivationRelance(
  account: { createdAt: string | Date; verified: boolean; reachable: boolean },
  state: ActivationReminderState,
  now: Date = new Date(),
): ActivationRelancePlan {
  if (account.verified) return { due: false, reason: "verified" };
  if (!account.reachable) return { due: false, reason: "unreachable" };
  const nextStep = ACTIVATION_RELANCE_STEPS[state.count];
  if (!nextStep) return { due: false, reason: "done" };
  const ageHours = (now.getTime() - new Date(account.createdAt).getTime()) / 3_600_000;
  if (ageHours > ACTIVATION_RELANCE_MAX_AGE_HOURS) return { due: false, reason: "too_late" };
  if (ageHours < nextStep.afterHours) return { due: false, reason: "too_early" };
  if (state.at && (now.getTime() - new Date(state.at).getTime()) / 3_600_000 < ACTIVATION_RELANCE_MIN_GAP_HOURS) return { due: false, reason: "too_soon_after_last" };
  return { due: true, step: nextStep.step };
}

export function buildActivationRelanceMessage(input: { step: 1 | 2 | 3; firstName: string; helpUrl: string }): { title: string; body: string; whatsapp: string } {
  const name = input.firstName.trim() || "Bonjour";
  const greeting = input.firstName.trim() ? `Bonjour ${name},` : "Bonjour,";
  if (input.step === 1) {
    return {
      title: "Il ne reste qu'un clic pour activer votre espace",
      body: "Votre compte 3M TRAVEL AGENCY est créé. Cliquez sur le bouton ci-dessous pour confirmer votre adresse e-mail : votre espace candidat et votre évaluation s'ouvriront aussitôt.",
      whatsapp: `${greeting} votre compte 3M TRAVEL AGENCY est créé. Il ne reste qu'à confirmer votre e-mail : ouvrez le message « Confirmez votre email » reçu (pensez aux spams). Pas reçu ? Demandez un nouveau lien ici : ${input.helpUrl}`,
    };
  }
  if (input.step === 2) {
    return {
      title: "Votre espace candidat vous attend",
      body: "Vous n'avez pas encore confirmé votre adresse e-mail. Ce nouveau lien est valable 24 heures et remplace les précédents : il active votre compte et ouvre votre évaluation gratuite.",
      whatsapp: `${greeting} votre espace candidat 3M TRAVEL AGENCY vous attend. Confirmez votre e-mail pour lancer votre évaluation gratuite. Un nouveau lien vous a été envoyé par e-mail ; sinon, demandez-le ici : ${input.helpUrl}`,
    };
  }
  return {
    title: "Dernier rappel : activez votre compte",
    body: "C'est notre dernier rappel. Confirmez votre adresse e-mail avec le lien ci-dessous (valable 24 heures) pour ne pas perdre votre inscription. Besoin d'aide ? Répondez à ce message ou écrivez-nous sur WhatsApp.",
    whatsapp: `${greeting} dernier rappel : votre compte 3M TRAVEL AGENCY n'est pas encore activé. Demandez un lien et confirmez votre e-mail ici : ${input.helpUrl} — ou répondez ici, nous vous aidons.`,
  };
}
