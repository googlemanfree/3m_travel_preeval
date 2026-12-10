/**
 * Familles de modèles de messages (table admin_text_templates, colonne scope).
 * « employer_message » et « university_message » (migration 0102) : réponses types aux employeurs / agences de placement et aux universités.
 */
export const MESSAGE_TEMPLATE_SCOPES = ["candidate_message", "evaluation_message", "general", "employer_message", "university_message"] as const;
export type MessageTemplateScope = (typeof MESSAGE_TEMPLATE_SCOPES)[number];

export const MESSAGE_TEMPLATE_SCOPE_LABELS: Record<MessageTemplateScope, string> = {
  candidate_message: "Candidats",
  evaluation_message: "Bilans d’évaluation",
  general: "Général",
  employer_message: "Employeurs et agences de placement",
  university_message: "Universités et établissements",
};

/** Destinataires des réponses types « partenaires » (fenêtre de la fiche 360). */
export const PARTNER_TEMPLATE_SCOPES = ["employer_message", "university_message"] as const satisfies readonly MessageTemplateScope[];
export type PartnerTemplateScope = (typeof PARTNER_TEMPLATE_SCOPES)[number];

/**
 * Le texte contient-il une adresse e-mail ou un numéro de téléphone ? Garde-fou des messages aux employeurs : les coordonnées du
 * candidat ne leur sont jamais communiquées (le contact passe par 3M). Un numéro court (référence, année) n'est pas un téléphone.
 */
/** Coordonnées de 3M elles-mêmes (signature) : autorisées. */
const AGENCY_PHONE_DIGITS = ["698104832", "620996045"];
const AGENCY_EMAIL_DOMAIN = /@(?:[a-z0-9-]+\.)*3mtravelagency\.com$/i;

export function containsContactDetails(text: string): boolean {
  const emails = text.match(/[^\s@<>"():;,]+@[^\s@<>"():;,]+\.[a-z]{2,}/gi) ?? [];
  if (emails.some((email) => !AGENCY_EMAIL_DOMAIN.test(email))) return true;
  const withoutReferences = text.replace(/\b(?:3M|COMPTE)-[A-Z0-9-]+/gi, " ");
  return (withoutReferences.match(/\+?\d[\d\s.\-()]{7,}\d/g) ?? ([] as string[])).some((candidate: string) => {
    const digits = candidate.replace(/\D/g, "");
    return digits.length >= 9 && !AGENCY_PHONE_DIGITS.some((agency) => digits.endsWith(agency));
  });
}
