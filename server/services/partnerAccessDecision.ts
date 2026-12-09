import { sendEmail } from "../_core/email";
import { logger } from "../_core/logger";
import { escapeBrandHtml, renderBrandedEmailHtml } from "../../shared/brandHtml";
import { PARTNER_ROUTES } from "../../shared/partnerModule";

const SITE = "https://www.3mtravelagency.com";

/**
 * E-mail à l'organisation quand 3M clôt sa demande d'inscription (employeur ou agence de placement).
 * Avant, l'organisation n'avait aucune nouvelle après « Demande enregistrée » : ni validation, ni refus.
 * Le message ne contient jamais d'identifiant ni de mot de passe (remis à part, par lien d'invitation ou canal approuvé)
 * et jamais la note interne de l'administration.
 */
export function buildAccessDecisionEmail(input: { decision: "approved" | "rejected"; legalName: string; contactFullName: string; organizationType: string }) {
  const kind = input.organizationType === "employer" ? "employeur" : "agence de placement";
  const verifiedKind = input.organizationType === "employer" ? "employeur vérifié" : "agence de placement vérifiée";
  const firstName = input.contactFullName.trim().split(/\s+/)[0] || "";
  const hello = `<p>Bonjour${firstName ? ` ${escapeBrandHtml(firstName)}` : ""},</p>`;
  if (input.decision === "approved") {
    const title = "Votre organisation est validée par 3M";
    return {
      subject: `3M TRAVEL AGENCY — ${title}`,
      html: renderBrandedEmailHtml({
        title,
        preheader: `${input.legalName} peut accéder à l’espace ${kind} de 3M TRAVEL AGENCY.`,
        bodyHtml: `${hello}<p>Après vérification, <strong>${escapeBrandHtml(input.legalName)}</strong> est enregistrée comme <strong>${verifiedKind}</strong> sur 3M TRAVEL AGENCY.</p><p>Votre accès personnel vous est remis dans un message séparé (lien d’invitation pour choisir votre mot de passe, ou identifiants transmis par notre équipe). Vous pourrez alors consulter les profils anonymisés de la CVthèque, constituer une sélection, déposer vos besoins et demander des entretiens.</p><p>Les candidats sont présentés sous forme anonymisée : toute mise en relation passe par 3M.</p>`,
        cta: { label: "Accéder à l’espace recruteur", url: `${SITE}${PARTNER_ROUTES.login}` },
        noteHtml: "3M TRAVEL AGENCY ne vous demandera jamais votre mot de passe par e-mail.",
      }),
    };
  }
  const title = "Votre demande d’inscription";
  return {
    subject: `3M TRAVEL AGENCY — ${title}`,
    html: renderBrandedEmailHtml({
      title,
      preheader: `Réponse de 3M TRAVEL AGENCY à la demande de ${input.legalName}.`,
      bodyHtml: `${hello}<p>Merci de l’intérêt que <strong>${escapeBrandHtml(input.legalName)}</strong> porte à 3M TRAVEL AGENCY.</p><p>Après examen, nous ne pouvons pas donner suite à votre demande d’accès pour le moment. Si votre situation évolue ou si vous souhaitez nous transmettre des précisions, écrivez-nous à hello@3mtravelagency.com.</p>`,
    }),
  };
}

export async function sendAccessDecisionEmail(input: { decision: "approved" | "rejected"; legalName: string; contactFullName: string; contactEmail: string; organizationType: string; requestId: number }): Promise<boolean> {
  try {
    const mail = buildAccessDecisionEmail(input);
    await sendEmail({ to: input.contactEmail, subject: mail.subject, html: mail.html });
    return true;
  } catch (error) {
    logger.error("placement_portal.access_decision_email_failed", { requestId: input.requestId, decision: input.decision }, error);
    return false;
  }
}
