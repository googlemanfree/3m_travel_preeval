/**
 * Service WhatsApp - Envoyer les notifications de bilan d'admissibilité
 * Utilise Twilio pour l'envoi de messages WhatsApp
 */

import axios from "axios";
import { toE164WhatsApp } from "../shared/whatsappPhone";

const TWILIO_ACCOUNT_SID = process.env.TWILIO_ACCOUNT_SID || "";
const TWILIO_AUTH_TOKEN = process.env.TWILIO_AUTH_TOKEN || "";
const TWILIO_WHATSAPP_NUMBER = process.env.TWILIO_WHATSAPP_NUMBER || "";
const CLIENT_SPACE_URL = process.env.SITE_URL
  ? `${process.env.SITE_URL.replace(/\/$/, "")}/mon-espace`
  : "https://www.3mtravelagency.com/mon-espace";

/**
 * Envoyer un message WhatsApp via Twilio
 */
export async function sendWhatsAppMessage(
  toPhoneNumber: string,
  message: string,
  _templateName?: string,
  _templateParams?: Record<string, string>
): Promise<{ success: boolean; messageId?: string; error?: string }> {
  try {
    const formattedPhone = toE164WhatsApp(toPhoneNumber);
    if (!formattedPhone) {
      return { success: false, error: "Numéro de téléphone invalide" };
    }

    const body = String(message || "").trim().slice(0, 1500);
    if (!body) {
      return { success: false, error: "Message WhatsApp vide" };
    }

    // Si Twilio n'est pas configuré : succès simulé en dev / CI uniquement.
    // En production, on ne prétend jamais qu'un message est parti (journaux, cartes « WhatsApp envoyé »).
    if (!TWILIO_ACCOUNT_SID || !TWILIO_AUTH_TOKEN || !TWILIO_WHATSAPP_NUMBER) {
      if (process.env.NODE_ENV === "production") {
        return { success: false, error: "WhatsApp automatique non configuré (Twilio absent) : message non envoyé." };
      }
      console.log(`[WhatsApp Mock] Message envoyé à ${formattedPhone}: ${body}`);
      return { success: true, messageId: `mock-${Date.now()}` };
    }

    const params = new URLSearchParams();
    params.set("From", `whatsapp:${TWILIO_WHATSAPP_NUMBER.startsWith("+") ? TWILIO_WHATSAPP_NUMBER : `+${TWILIO_WHATSAPP_NUMBER}`}`);
    params.set("To", `whatsapp:${formattedPhone}`);
    params.set("Body", body);

    const auth = Buffer.from(`${TWILIO_ACCOUNT_SID}:${TWILIO_AUTH_TOKEN}`).toString("base64");
    const response = await axios.post(
      `https://api.twilio.com/2010-04-01/Accounts/${TWILIO_ACCOUNT_SID}/Messages.json`,
      params.toString(),
      {
        headers: {
          Authorization: `Basic ${auth}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
      }
    );

    console.log(`[WhatsApp] Message envoyé à ${formattedPhone}: ${response.data.sid}`);
    return { success: true, messageId: response.data.sid };
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : "Erreur inconnue";
    console.error(`[WhatsApp Error] ${errorMsg}`);
    return { success: false, error: errorMsg };
  }
}

/** L’envoi WhatsApp automatique (Twilio) est-il réellement configuré ? Sans cela, rien n’est envoyé. */
export function isWhatsAppConfigured(): boolean {
  return Boolean(TWILIO_ACCOUNT_SID && TWILIO_AUTH_TOKEN && TWILIO_WHATSAPP_NUMBER);
}

export type WhatsAppDocumentResult = {
  success: boolean;
  /** false : aucun envoi n’a été tenté (Twilio non configuré) — jamais un faux succès. */
  configured: boolean;
  messageId?: string;
  error?: string;
};

/**
 * Envoie un message WhatsApp avec une pièce jointe (PDF) via Twilio (`MediaUrl`, 16 Mo maximum).
 * Contrairement à sendWhatsAppMessage, un environnement non configuré renvoie `configured: false`
 * et `success: false` : l’appelant ne doit pas annoncer un envoi qui n’a pas eu lieu.
 * Rappel WhatsApp : hors fenêtre de 24 h après le dernier message du candidat, un message libre peut
 * être refusé par WhatsApp tant qu’un modèle (template) approuvé n’est pas configuré chez Twilio.
 */
export async function sendWhatsAppDocument(
  toPhoneNumber: string,
  message: string,
  mediaUrl: string,
): Promise<WhatsAppDocumentResult> {
  const formattedPhone = toE164WhatsApp(toPhoneNumber);
  if (!formattedPhone) return { success: false, configured: isWhatsAppConfigured(), error: "Numéro de téléphone invalide" };
  if (!/^https:\/\//i.test(mediaUrl)) return { success: false, configured: isWhatsAppConfigured(), error: "Lien du document invalide (https requis)" };
  const body = String(message || "").trim().slice(0, 1500);
  if (!body) return { success: false, configured: isWhatsAppConfigured(), error: "Message WhatsApp vide" };
  if (!isWhatsAppConfigured()) {
    return { success: false, configured: false, error: "Envoi WhatsApp automatique non configuré (TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_WHATSAPP_NUMBER)." };
  }
  try {
    const params = new URLSearchParams();
    params.set("From", `whatsapp:${TWILIO_WHATSAPP_NUMBER.startsWith("+") ? TWILIO_WHATSAPP_NUMBER : `+${TWILIO_WHATSAPP_NUMBER}`}`);
    params.set("To", `whatsapp:${formattedPhone}`);
    params.set("Body", body);
    params.set("MediaUrl", mediaUrl);
    const auth = Buffer.from(`${TWILIO_ACCOUNT_SID}:${TWILIO_AUTH_TOKEN}`).toString("base64");
    const response = await axios.post(
      `https://api.twilio.com/2010-04-01/Accounts/${TWILIO_ACCOUNT_SID}/Messages.json`,
      params.toString(),
      { headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/x-www-form-urlencoded" } },
    );
    return { success: true, configured: true, messageId: response.data.sid };
  } catch (err) {
    const detail = (err as { response?: { data?: { message?: string } } }).response?.data?.message;
    return { success: false, configured: true, error: detail || (err instanceof Error ? err.message : "Erreur WhatsApp") };
  }
}

/** Messages purs — testables sans Twilio. */
export function buildAgencyDocumentsPublishedWhatsApp(params: {
  candidateName: string;
  documentCount: number;
  dossierNumber?: string | null;
}): string {
  const count = Math.max(1, params.documentCount);
  const dossier = params.dossierNumber ? `\n📋 *Dossier :* ${params.dossierNumber}` : "";
  return `
✅ *Documents disponibles dans votre espace*

Bonjour ${params.candidateName},

${count === 1
    ? "Votre conseiller a publié un document scanné en agence dans votre espace client."
    : `Votre conseiller a publié ${count} documents scannés en agence dans votre espace client.`}
${dossier}

Consultez-les ici : ${CLIENT_SPACE_URL}?section=documents

3M TRAVEL AGENCY
`.trim();
}

export function buildDossierCreatedWhatsApp(params: {
  candidateName: string;
  dossierNumber: string;
  destination: string;
  visaType: string;
}): string {
  return `
📁 *Dossier ouvert en agence*

Bonjour ${params.candidateName},

Votre dossier a été créé chez 3M TRAVEL AGENCY.

📋 *N° :* ${params.dossierNumber}
🌍 *Destination :* ${params.destination}
🛂 *Procédure :* ${params.visaType}

Suivez l’avancement et vos pièces ici :
${CLIENT_SPACE_URL}

3M TRAVEL AGENCY
`.trim();
}

export function buildProcedureStageWhatsApp(params: {
  candidateName: string;
  dossierNumber: string;
  stageLabel: string;
  stepLabel?: string | null;
}): string {
  const step = params.stepLabel ? `\n📌 *Progression :* ${params.stepLabel}` : "";
  return `
📢 *Mise à jour de votre dossier*

Bonjour ${params.candidateName},

Votre dossier *${params.dossierNumber}* avance.

✅ *Statut :* ${params.stageLabel}${step}

Détails dans votre espace :
${CLIENT_SPACE_URL}

3M TRAVEL AGENCY
`.trim();
}

export function buildPaymentReceiptApprovedWhatsApp(params: {
  candidateName: string;
  dossierNumber: string;
  amount: string;
  currency: string;
}): string {
  const amountLabel = `${params.amount} ${params.currency}`.trim();
  return `
🧾 *Reçu de paiement validé*

Bonjour ${params.candidateName},

Votre reçu pour le dossier *${params.dossierNumber}* a été signé par 3M TRAVEL AGENCY.
💰 *Montant :* ${amountLabel}

Il est visible dans votre espace (et remis au comptoir en A5 si paiement en agence) :
${CLIENT_SPACE_URL}?section=overview

3M TRAVEL AGENCY
`.trim();
}

export function buildClientAccessLinkWhatsApp(params: { candidateName: string; dossierNumber: string; accessUrl: string }): string {
  return `
🔑 *Accès à votre espace client*

Bonjour ${params.candidateName},

Voici votre lien pour ouvrir l’espace client du dossier *${params.dossierNumber}* :

${params.accessUrl}

Le lien est valable 48 heures. Ensuite, utilisez « Mot de passe oublié » sur la page de connexion.

3M TRAVEL AGENCY
`.trim();
}

export function buildAgreementSignatureReminderWhatsApp(params: { candidateName: string; dossierNumber: string }): string {
  return `
✍️ *Rappel — protocole à signer*

Bonjour ${params.candidateName},

Votre paiement est confirmé pour le dossier *${params.dossierNumber}*, mais le protocole d’accord n’est pas encore signé.

Finalisez la signature ici :
${CLIENT_SPACE_URL}?section=dossier

Sans cette signature, le traitement humain ne peut pas démarrer.

3M TRAVEL AGENCY
`.trim();
}

export function buildAgreementSignedWhatsApp(params: { candidateName: string; dossierNumber: string; emailSent?: boolean }): string {
  // On n’annonce l’e-mail que s’il est réellement parti (sinon le PDF reste dans l’espace client).
  const copyLine = params.emailSent === false
    ? "L’exemplaire PDF signé n’a pas pu vous être envoyé par e-mail pour le moment. Téléchargez-le dans votre espace :"
    : "Un exemplaire PDF signé vous a été envoyé par e-mail. Retrouvez-le aussi dans votre espace :";
  return `
✅ *Protocole d’accord signé*

Bonjour ${params.candidateName},

Votre protocole d’accord pour le dossier *${params.dossierNumber}* est bien enregistré.

${copyLine}
${CLIENT_SPACE_URL}?section=documents

L’équipe 3M TRAVEL AGENCY peut maintenant poursuivre le traitement de votre dossier.

3M TRAVEL AGENCY
`.trim();
}

export function buildSecondAgreementSignatureReminderWhatsApp(params: {
  candidateName: string;
  dossierNumber: string;
  employerName?: string | null;
}): string {
  const employer = params.employerName?.trim()
    ? `\nEmployeur / partenaire : *${params.employerName.trim()}*`
    : "";
  return `
✍️ *Rappel — Protocole N°02 à signer*

Bonjour ${params.candidateName},

Le Protocole d’accord N°02 pour le dossier *${params.dossierNumber}* est prêt.${employer}

Finalisez la signature ici :
${CLIENT_SPACE_URL}?section=signatures

3M TRAVEL AGENCY
`.trim();
}

export function buildBilanConfirmationReminderWhatsApp(params: {
  candidateName: string;
  dossierNumber: string;
}): string {
  return `
📄 *Rappel — confirmez votre bilan*

Bonjour ${params.candidateName},

Votre bilan d’évaluation pour le dossier *${params.dossierNumber}* est disponible.

Merci de confirmer sa réception dans votre espace client :
${CLIENT_SPACE_URL}

Cette confirmation débloque la suite (paiement d’ouverture / traitement).

3M TRAVEL AGENCY
`.trim();
}

export function buildDocumentReminderWhatsApp(params: {
  candidateName: string;
  stage: number;
  missing: number;
  replace: number;
  firstLabel?: string | null;
}): string {
  const toDo = params.missing + params.replace;
  const detail = params.firstLabel?.trim()
    ? `\nExemple : ${params.firstLabel.trim()}`
    : "";
  const last = params.stage >= 3 ? "\n\nC’est notre dernier rappel automatique WhatsApp pour ces pièces." : "";
  return `
📎 *Rappel — documents à déposer*

Bonjour ${params.candidateName},

Il vous reste ${toDo} pièce(s) à envoyer ou à remplacer pour votre dossier.${detail}

Déposez-les ici :
${CLIENT_SPACE_URL}?section=documents${last}

3M TRAVEL AGENCY
`.trim();
}

/**
 * Envoyer le bilan d'admissibilité par WhatsApp
 */
export async function sendAdmissibilityReportWhatsApp(params: {
  phoneNumber: string;
  candidateName: string;
  destinationCountry: string;
  visaType: string;
  scorePercentage: number;
  recommendation: string;
}): Promise<{ success: boolean; messageId?: string; error?: string }> {
  const message = `
🌟 *3M TRAVEL AGENCY - Bilan d'Admissibilité*

Bonjour ${params.candidateName},

Votre évaluation pour ${params.destinationCountry} (${params.visaType}) est prête !

📊 *Score d'admissibilité : ${params.scorePercentage}%*

${params.recommendation}

📅 Veuillez consulter votre email pour le rapport détaillé.

Pour toute question, contactez-nous via WhatsApp ou email.

Cordialement,
3M TRAVEL AGENCY
`.trim();

  return sendWhatsAppMessage(params.phoneNumber, message);
}

/**
 * Envoyer la confirmation de rendez-vous par WhatsApp
 */
export async function sendAppointmentConfirmationWhatsApp(params: {
  phoneNumber: string;
  candidateName: string;
  appointmentDate: string;
  appointmentTime: string;
  agencyLocation: string;
  agencyPhone: string;
}): Promise<{ success: boolean; messageId?: string; error?: string }> {
  const message = `
✅ *Confirmation de Rendez-vous*

Bonjour ${params.candidateName},

Votre rendez-vous a été confirmé :

📅 *Date :* ${params.appointmentDate}
🕐 *Heure :* ${params.appointmentTime}
📍 *Lieu :* ${params.agencyLocation}
📞 *Téléphone :* ${params.agencyPhone}

Veuillez arriver 10 minutes avant l'heure prévue.

À bientôt !
3M TRAVEL AGENCY
`.trim();

  return sendWhatsAppMessage(params.phoneNumber, message);
}

/**
 * Envoyer la confirmation de paiement par WhatsApp
 */
export async function sendPaymentConfirmationWhatsApp(params: {
  phoneNumber: string;
  candidateName: string;
  amount: string;
  currency: string;
  invoiceNumber: string;
  paymentMethod: string;
}): Promise<{ success: boolean; messageId?: string; error?: string }> {
  const methodLabel = {
    cash: "Espèces",
    bank_transfer: "Virement bancaire",
    card: "Carte bancaire",
    mobile_money: "Mobile Money",
    check: "Chèque",
  }[params.paymentMethod] || params.paymentMethod;

  const message = `
💳 *Confirmation de Paiement*

Bonjour ${params.candidateName},

Votre paiement a été enregistré :

💰 *Montant :* ${params.amount} ${params.currency}
📋 *Facture :* ${params.invoiceNumber}
💳 *Méthode :* ${methodLabel}

Un reçu détaillé vous a été envoyé par email.

Merci !
3M TRAVEL AGENCY
`.trim();

  return sendWhatsAppMessage(params.phoneNumber, message);
}


/**
 * Envoyer la notification de visa approuvé par WhatsApp
 */
export async function sendVisaApprovedWhatsApp(params: {
  phoneNumber: string;
  candidateName: string;
  destinationCountry: string;
  visaType: string;
}): Promise<{ success: boolean; messageId?: string; error?: string }> {
  const message = `
🎉 *Félicitations ${params.candidateName}* 🎉

Votre visa ${params.visaType} pour ${params.destinationCountry} a été approuvé ! ✅

Consultez votre espace candidat pour les détails et les prochaines étapes.

Merci de votre confiance !
3M TRAVEL AGENCY
`.trim();

  return sendWhatsAppMessage(params.phoneNumber, message);
}

/**
 * Envoyer un rappel de paiement par WhatsApp
 */
export async function sendPaymentReminderWhatsApp(params: {
  phoneNumber: string;
  candidateName: string;
  amount: string;
  currency: string;
  paymentLink?: string;
}): Promise<{ success: boolean; messageId?: string; error?: string }> {
  const message = `
⏰ *Rappel - Paiement en Attente*

Bonjour ${params.candidateName},

Votre paiement de ${params.amount} ${params.currency} est en attente.

Finalisez votre dossier en procédant au paiement dès maintenant.

${params.paymentLink ? `Lien de paiement : ${params.paymentLink}` : 'Consultez votre email pour le lien de paiement'}

Cordialement,
3M TRAVEL AGENCY
`.trim();

  return sendWhatsAppMessage(params.phoneNumber, message);
}

/**
 * Envoyer une notification de documents reçus par WhatsApp
 */
export async function sendDocumentsReceivedWhatsApp(params: {
  phoneNumber: string;
  candidateName: string;
  documentCount: number;
}): Promise<{ success: boolean; messageId?: string; error?: string }> {
  const message = `
✅ *Documents Reçus*

Bonjour ${params.candidateName},

Nous avons reçu et vérifié ${params.documentCount} document(s).

Prochaine étape : Soumission aux agences partenaires.

Nous vous tiendrons informé de l'avancement.

Cordialement,
3M TRAVEL AGENCY
`.trim();

  return sendWhatsAppMessage(params.phoneNumber, message);
}

/**
 * Envoyer une notification de soumission aux agences par WhatsApp
 */
export async function sendSubmittedToAgenciesWhatsApp(params: {
  phoneNumber: string;
  candidateName: string;
  destinationCountry: string;
  agencyName: string;
}): Promise<{ success: boolean; messageId?: string; error?: string }> {
  const message = `
📤 *Dossier Soumis aux Agences Partenaires*

Bonjour ${params.candidateName},

Votre dossier pour ${params.destinationCountry} a été soumis à ${params.agencyName}.

Nous vous tiendrons informé de la progression du recrutement.

Cordialement,
3M TRAVEL AGENCY
`.trim();

  return sendWhatsAppMessage(params.phoneNumber, message);
}

/**
 * Envoyer une notification de contrat obtenu par WhatsApp
 */
export async function sendContractObtainedWhatsApp(params: {
  phoneNumber: string;
  candidateName: string;
  employerName: string;
  position: string;
  destinationCountry: string;
}): Promise<{ success: boolean; messageId?: string; error?: string }> {
  const message = `
🎊 *Contrat Obtenu* 🎊

Bonjour ${params.candidateName},

Excellente nouvelle ! Vous avez obtenu un contrat de travail ! 🎉

📋 *Employeur :* ${params.employerName}
💼 *Poste :* ${params.position}
🌍 *Destination :* ${params.destinationCountry}

Consultez votre espace candidat pour les détails et les prochaines étapes.

Cordialement,
3M TRAVEL AGENCY
`.trim();

  return sendWhatsAppMessage(params.phoneNumber, message);
}

/**
 * Envoyer une notification de dossier rejeté par WhatsApp
 */
export async function sendApplicationRejectedWhatsApp(params: {
  phoneNumber: string;
  candidateName: string;
  reason: string;
}): Promise<{ success: boolean; messageId?: string; error?: string }> {
  const message = `
❌ *Mise à Jour de Votre Dossier*

Bonjour ${params.candidateName},

Malheureusement, votre dossier n'a pas pu être approuvé.

*Raison :* ${params.reason}

Nous vous invitons à nous contacter pour discuter des options disponibles.

Cordialement,
3M TRAVEL AGENCY
`.trim();

  return sendWhatsAppMessage(params.phoneNumber, message);
}

/**
 * Envoyer une notification double (Email + WhatsApp)
 */
export async function sendDualNotification(
  email: string,
  phoneNumber: string,
  subject: string,
  htmlContent: string,
  whatsappMessage: string
): Promise<{ emailSent: boolean; whatsappSent: boolean; errors: string[] }> {
  const errors: string[] = [];

  try {
    const { sendEmail: sendGenericEmail } = await import('./_core/email');
    await sendGenericEmail({ to: email, subject, html: htmlContent });
  } catch (error) {
    errors.push(`Email: ${error instanceof Error ? error.message : 'Erreur inconnue'}`);
  }

  const whatsappResult = await sendWhatsAppMessage(phoneNumber, whatsappMessage);
  if (!whatsappResult.success) {
    errors.push(`WhatsApp: ${whatsappResult.error || 'Erreur inconnue'}`);
  }

  return {
    emailSent: errors.length === 0 || !errors.some(e => e.startsWith('Email:')),
    whatsappSent: whatsappResult.success,
    errors,
  };
}
