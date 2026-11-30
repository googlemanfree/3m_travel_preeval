/** Relance d'un candidat par WhatsApp : numéro, message selon la prochaine action, lien wa.me. Fonctions pures (serveur et navigateur). */
import type { NextActionKey } from "./candidateListMeta";

/** Actions qui appellent un message au candidat (les autres sont des tâches internes de l'agence). */
export const RELANCE_ACTIONS: NextActionKey[] = ["evaluate", "open_dossier", "relaunch_payment", "validate_payment", "follow"];
export const isRelanceAction = (key: string): key is NextActionKey => (RELANCE_ACTIONS as string[]).includes(key);

/** Numéro au format international sans « + » (exigé par wa.me) ; null si le numéro est inutilisable. Un numéro local camerounais à 9 chiffres (6xxxxxxxx) reçoit l'indicatif 237. */
export function normalizeWhatsappNumber(phone: string | null | undefined): string | null {
  let digits = String(phone ?? "").replace(/[^\d]/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (/^6\d{8}$/.test(digits)) digits = `237${digits}`;
  return digits.length >= 8 && digits.length <= 15 ? digits : null;
}

const firstNameOf = (fullName: string) => fullName.trim().split(/\s+/)[0] || "";

/** Message de relance : court, poli, sans donnée sensible (jamais de mot de passe ni de montant). */
export function buildRelanceMessage(action: NextActionKey, input: { fullName: string; destination?: string | null; url?: string }): string | null {
  if (!isRelanceAction(action)) return null;
  const hello = `Bonjour ${firstNameOf(input.fullName)},`.replace(/,$/, ",").replace("Bonjour ,", "Bonjour,");
  const destination = input.destination && !/non sp[ée]cifi/i.test(input.destination) ? ` pour ${input.destination}` : "";
  const link = input.url ? `\nVotre espace : ${input.url}` : "";
  const body: Record<string, string> = {
    evaluate: `Nous revenons vers vous au sujet de votre projet${destination} chez 3M TRAVEL AGENCY. Pour commencer votre évaluation, pouvez-vous nous envoyer votre CV à jour (PDF ou Word) ?`,
    open_dossier: `Votre évaluation${destination} est terminée. Pour avancer, nous pouvons ouvrir votre dossier : dites-nous si vous souhaitez le faire et nous vous expliquons les étapes.`,
    relaunch_payment: `Votre dossier${destination} est prêt à être ouvert. Souhaitez-vous finaliser l’ouverture ? Nous restons disponibles pour répondre à vos questions.`,
    validate_payment: `Nous n’avons pas encore pu confirmer votre paiement d’ouverture de dossier. Pouvez-vous nous envoyer la preuve de paiement (capture ou reçu) afin que nous le validions ?`,
    follow: `Votre dossier${destination} avance. Pensez à déposer les pièces qui manquent dans votre espace candidat pour que nous puissions continuer.`,
  };
  return `${hello}\n\n${body[action]}${link}\n\nMerci, l’équipe 3M TRAVEL AGENCY.`;
}

export function whatsappLink(phone: string | null | undefined, message: string): string | null {
  const number = normalizeWhatsappNumber(phone);
  return number ? `https://wa.me/${number}?text=${encodeURIComponent(message)}` : null;
}

/** Rappel d'un accès ouvert par l'agence mais jamais finalisé. Ne contient JAMAIS de mot de passe : il faut le redemander à l'agence. */
export function buildAccessReminderMessage(input: { fullName: string; loginEmail: string; url: string; expired: boolean }): string {
  const first = firstNameOf(input.fullName);
  const hello = first ? `Bonjour ${first},` : "Bonjour,";
  const body = input.expired
    ? "Votre espace candidat 3M TRAVEL AGENCY a été ouvert, mais le mot de passe provisoire que nous vous avons remis a expiré. Répondez à ce message et nous vous en envoyons un nouveau."
    : "Votre espace candidat 3M TRAVEL AGENCY a été ouvert, mais vous ne l’avez pas encore finalisé. Connectez-vous avec le mot de passe provisoire que nous vous avons remis, puis choisissez votre propre mot de passe. S’il vous manque, répondez-nous et nous vous en renvoyons un.";
  return `${hello}\n\n${body}\nLien : ${input.url}\nIdentifiant : ${input.loginEmail}\n\nMerci, l’équipe 3M TRAVEL AGENCY.`;
}

/** Message d'excuse et de correction à un client qui a reçu un bilan désignant une autre personne. Ne nomme JAMAIS l'autre client. */
export function buildBilanCorrectionMessage(input: { fullName: string }): string {
  const first = firstNameOf(input.fullName);
  const hello = first ? `Bonjour ${first},` : "Bonjour,";
  return `${hello}\n\nUne erreur s’est glissée dans le bilan d’évaluation que nous vous avons envoyé : il contenait des informations qui ne vous concernent pas. Nous vous prions de nous en excuser.\nMerci de ne pas tenir compte de ce document, de ne pas le conserver et de ne pas le transmettre. Nous vous envoyons très vite votre bilan correct.\n\nL’équipe 3M TRAVEL AGENCY.`;
}
