import type { MessageTemplateScope } from "../../shared/messageTemplateScopes";

export type CommunicationTemplateLanguage = "fr" | "en";

export const SHARED_BILINGUAL_TEMPLATES: Array<{
  name: string;
  scope: MessageTemplateScope;
  language: CommunicationTemplateLanguage;
  contentHtml: string;
}> = [
  {
    name: "FR — Accusé de réception candidat",
    scope: "candidate_message",
    language: "fr",
    contentHtml: "<p>Bonjour,</p><p>Nous confirmons la bonne réception de votre message et des informations communiquées. Votre conseiller examine votre dossier et vous indiquera la prochaine étape dès que possible.</p><p>Vous pouvez suivre l’avancement de votre demande depuis votre espace client sécurisé.</p>",
  },
  {
    name: "EN — Candidate acknowledgement",
    scope: "candidate_message",
    language: "en",
    contentHtml: "<p>Hello,</p><p>We confirm that we have received your message and the information provided. Your advisor is reviewing your file and will share the next step as soon as possible.</p><p>You may follow the progress of your request from your secure client area.</p>",
  },
  {
    name: "FR — Relance pièces justificatives",
    scope: "candidate_message",
    language: "fr",
    contentHtml: "<p>Bonjour,</p><p>Pour poursuivre le traitement de votre dossier, certaines pièces justificatives restent attendues. Merci de les déposer depuis votre espace client ou de répondre à ce message si vous avez besoin d’une précision.</p><p>Dès réception, notre équipe pourra poursuivre la vérification de votre dossier.</p>",
  },
  {
    name: "EN — Supporting documents follow-up",
    scope: "candidate_message",
    language: "en",
    contentHtml: "<p>Hello,</p><p>Some supporting documents are still required before we can continue processing your file. Please upload them through your client area or reply to this message if you need clarification.</p><p>Once received, our team can continue reviewing your file.</p>",
  },
  {
    name: "FR — Bilan disponible",
    scope: "evaluation_message",
    language: "fr",
    contentHtml: "<p>Bonjour,</p><p>Votre bilan d’évaluation est finalisé. Il présente les principaux éléments retenus, les priorités à préparer et les prochaines étapes recommandées pour votre projet.</p><p>Nous vous invitons à le consulter attentivement dans votre espace client sécurisé.</p>",
  },
  {
    name: "EN — Evaluation report available",
    scope: "evaluation_message",
    language: "en",
    contentHtml: "<p>Hello,</p><p>Your evaluation report is ready. It outlines the main findings, the priorities to prepare and the recommended next steps for your project.</p><p>Please review it carefully in your secure client area.</p>",
  },
  {
    name: "FR — Pièces manquantes (liste du dossier)",
    scope: "candidate_message",
    language: "fr",
    contentHtml: "<p>Bonjour {{nom_complet}},</p><p>Il nous manque encore {{nb_pieces}} pièce(s) pour avancer votre dossier :</p><p>{{pieces_manquantes}}</p><p>Vous pouvez les déposer directement dans votre espace client.</p>",
  },
  {
    name: "EN — Missing documents (file list)",
    scope: "candidate_message",
    language: "en",
    contentHtml: "<p>Hello {{nom_complet}},</p><p>We are still missing {{nb_pieces}} document(s) to move your file forward:</p><p>{{pieces_manquantes}}</p><p>You can upload them directly in your client area.</p>",
  },
  {
    name: "FR — Passeport à vérifier",
    scope: "candidate_message",
    language: "fr",
    contentHtml: "<p>Bonjour {{nom_complet}},</p><p>La validité de votre passeport est à vérifier : de nombreuses destinations exigent qu’il soit valable au moins six mois après la date de voyage. Si ce n’est pas le cas, prévoyez son renouvellement avant de poursuivre les démarches.</p><p>Merci de nous indiquer sa date d’expiration ou de déposer une copie à jour dans votre espace.</p>",
  },
  {
    name: "EN — Passport validity check",
    scope: "candidate_message",
    language: "en",
    contentHtml: "<p>Hello {{nom_complet}},</p><p>Your passport validity needs to be checked: many destinations require it to be valid for at least six months after the travel date. If it is not, please plan its renewal before continuing the procedure.</p><p>Please tell us its expiry date or upload an up-to-date copy in your client area.</p>",
  },
  {
    name: "FR — Proposition d’un échange",
    scope: "candidate_message",
    language: "fr",
    contentHtml: "<p>Bonjour {{nom_complet}},</p><p>Nous vous proposons un échange pour faire le point sur votre dossier et répondre à vos questions. Indiquez-nous vos disponibilités ou choisissez un créneau sur la page de rendez-vous du site.</p>",
  },
  {
    name: "EN — Proposed call",
    scope: "candidate_message",
    language: "en",
    contentHtml: "<p>Hello {{nom_complet}},</p><p>We would like to schedule a call to review your file and answer your questions. Please tell us your availability or pick a slot on the appointment page of our website.</p>",
  },
  {
    name: "FR — Réponse de l’université en attente",
    scope: "candidate_message",
    language: "fr",
    contentHtml: "<p>Bonjour {{nom_complet}},</p><p>Votre candidature a bien été déposée auprès de l’établissement. Nous attendons sa réponse et nous l’avons relancé. Dès que nous recevons une décision ou une demande de pièce, nous vous prévenons dans votre espace.</p>",
  },
  {
    name: "EN — University response pending",
    scope: "candidate_message",
    language: "en",
    contentHtml: "<p>Hello {{nom_complet}},</p><p>Your application has been submitted to the institution. We are waiting for its answer and have followed up with the admissions team. As soon as we receive a decision or a request for documents, we will let you know in your client area.</p>",
  },
  // ── Employeurs et agences de placement : jamais le nom complet ni les coordonnées du candidat (le contact passe par 3M). ──
  {
    name: "FR — Employeur : besoin de recrutement reçu",
    scope: "employer_message",
    language: "fr",
    contentHtml: "<p>Madame, Monsieur,</p><p>Nous vous remercions pour votre besoin de recrutement. Notre équipe l’étudie et présélectionne des profils correspondant au poste. Nous revenons vers vous avec des fiches synthèse de candidats vérifiés.</p><p>Pour toute précision (poste, contrat, date de prise de poste), répondez simplement à ce message.</p><p>Cordialement,<br>L’équipe 3M TRAVEL AGENCY</p>",
  },
  {
    name: "EN — Employer: recruitment need received",
    scope: "employer_message",
    language: "en",
    contentHtml: "<p>Dear Sir or Madam,</p><p>Thank you for sharing your recruitment need. Our team is reviewing it and shortlisting profiles that match the position. We will come back to you with summary sheets of verified candidates.</p><p>For any detail (position, contract, start date), simply reply to this message.</p><p>Kind regards,<br>The 3M TRAVEL AGENCY team</p>",
  },
  {
    name: "FR — Employeur : profil proposé",
    scope: "employer_message",
    language: "fr",
    contentHtml: "<p>Madame, Monsieur,</p><p>Nous vous proposons le profil {{dossier}} pour votre poste. Sa fiche synthèse présente son parcours, ses compétences et les pièces vérifiées par notre équipe.</p><p>Si ce profil vous intéresse, indiquez-nous vos disponibilités pour un entretien : nous l’organisons avec le candidat. Les échanges passent par 3M TRAVEL AGENCY.</p><p>Cordialement,<br>L’équipe 3M TRAVEL AGENCY</p>",
  },
  {
    name: "EN — Employer: proposed profile",
    scope: "employer_message",
    language: "en",
    contentHtml: "<p>Dear Sir or Madam,</p><p>We are pleased to propose profile {{dossier}} for your position. The summary sheet presents the candidate’s background, skills and the documents verified by our team.</p><p>If this profile is of interest, please share your availability for an interview: we will arrange it with the candidate. All exchanges go through 3M TRAVEL AGENCY.</p><p>Kind regards,<br>The 3M TRAVEL AGENCY team</p>",
  },
  {
    name: "FR — Employeur : relance retour sur un profil",
    scope: "employer_message",
    language: "fr",
    contentHtml: "<p>Madame, Monsieur,</p><p>Nous revenons vers vous au sujet du profil {{dossier}} que nous vous avons présenté. Avez-vous pu l’examiner ? Votre retour, même négatif, nous aide à mieux cibler les prochains profils.</p><p>Cordialement,<br>L’équipe 3M TRAVEL AGENCY</p>",
  },
  {
    name: "EN — Employer: feedback follow-up",
    scope: "employer_message",
    language: "en",
    contentHtml: "<p>Dear Sir or Madam,</p><p>We are following up on profile {{dossier}}, which we presented to you. Have you had a chance to review it? Your feedback, even negative, helps us target the next profiles better.</p><p>Kind regards,<br>The 3M TRAVEL AGENCY team</p>",
  },
  {
    name: "FR — Employeur : pièces demandées en cours",
    scope: "employer_message",
    language: "fr",
    contentHtml: "<p>Madame, Monsieur,</p><p>Nous avons bien noté votre demande de pièces pour le profil {{dossier}}. Nous les rassemblons avec le candidat, les vérifions et vous les transmettons dès qu’elles sont prêtes.</p><p>Cordialement,<br>L’équipe 3M TRAVEL AGENCY</p>",
  },
  {
    name: "EN — Employer: requested documents in progress",
    scope: "employer_message",
    language: "en",
    contentHtml: "<p>Dear Sir or Madam,</p><p>We have noted your request for documents for profile {{dossier}}. We are collecting them with the candidate, checking them and will send them to you as soon as they are ready.</p><p>Kind regards,<br>The 3M TRAVEL AGENCY team</p>",
  },
  // ── Universités et établissements : le nom du candidat y figure (dossier d'admission), jamais ses coordonnées. ──
  {
    name: "FR — Université : transmission d’une candidature",
    scope: "university_message",
    language: "fr",
    contentHtml: "<p>Madame, Monsieur,</p><p>Nous vous transmettons la candidature de {{nom_complet}} pour votre programme. Le dossier joint contient les pièces vérifiées par notre équipe.</p><p>Merci de nous confirmer sa bonne réception et de nous indiquer si une pièce complémentaire est nécessaire.</p><p>Cordialement,<br>L’équipe admissions de 3M TRAVEL AGENCY</p>",
  },
  {
    name: "EN — University: application submission",
    scope: "university_message",
    language: "en",
    contentHtml: "<p>Dear Admissions Team,</p><p>Please find the application of {{nom_complet}} for your programme. The attached file contains the documents verified by our team.</p><p>Could you confirm receipt and let us know whether any additional document is required?</p><p>Kind regards,<br>The 3M TRAVEL AGENCY admissions team</p>",
  },
  {
    name: "FR — Université : relance de la décision",
    scope: "university_message",
    language: "fr",
    contentHtml: "<p>Madame, Monsieur,</p><p>Nous revenons vers vous au sujet de la candidature de {{nom_complet}}. Pourriez-vous nous indiquer où en est son examen et la date à laquelle une décision est attendue ?</p><p>Cordialement,<br>L’équipe admissions de 3M TRAVEL AGENCY</p>",
  },
  {
    name: "EN — University: decision follow-up",
    scope: "university_message",
    language: "en",
    contentHtml: "<p>Dear Admissions Team,</p><p>We are following up on the application of {{nom_complet}}. Could you let us know the status of its review and when a decision is expected?</p><p>Kind regards,<br>The 3M TRAVEL AGENCY admissions team</p>",
  },
  {
    name: "FR — Université : envoi de pièces complémentaires",
    scope: "university_message",
    language: "fr",
    contentHtml: "<p>Madame, Monsieur,</p><p>Suite à votre demande, vous trouverez ci-joint les pièces complémentaires de la candidature de {{nom_complet}}. Merci de nous confirmer que le dossier est désormais complet.</p><p>Cordialement,<br>L’équipe admissions de 3M TRAVEL AGENCY</p>",
  },
  {
    name: "EN — University: additional documents",
    scope: "university_message",
    language: "en",
    contentHtml: "<p>Dear Admissions Team,</p><p>Following your request, please find attached the additional documents for the application of {{nom_complet}}. Could you confirm that the file is now complete?</p><p>Kind regards,<br>The 3M TRAVEL AGENCY admissions team</p>",
  },
  {
    name: "FR — Université : demande de partenariat reçue",
    scope: "university_message",
    language: "fr",
    contentHtml: "<p>Madame, Monsieur,</p><p>Nous vous remercions pour votre demande de partenariat avec 3M TRAVEL AGENCY. Notre équipe l’étudie et vous propose un échange pour présenter notre accompagnement des candidats et les modalités de collaboration.</p><p>Cordialement,<br>L’équipe partenariats de 3M TRAVEL AGENCY</p>",
  },
  {
    name: "EN — University: partnership request received",
    scope: "university_message",
    language: "en",
    contentHtml: "<p>Dear Sir or Madam,</p><p>Thank you for your partnership request with 3M TRAVEL AGENCY. Our team is reviewing it and would like to schedule a call to present how we support candidates and how we could work together.</p><p>Kind regards,<br>The 3M TRAVEL AGENCY partnerships team</p>",
  },
];
