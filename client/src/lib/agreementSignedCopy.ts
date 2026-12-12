/** Texte de la carte « protocole signé » selon le résultat réel de l’envoi de l’exemplaire par e-mail. */
export function agreementSignedCopyText(emailSent: boolean | null): string {
  if (emailSent === true) return "Votre signature est enregistrée. Un exemplaire PDF signé (en-tête et pied de page 3M TRAVEL AGENCY) vous a été envoyé par e-mail et reste disponible dans vos documents.";
  if (emailSent === false) return "Votre signature est enregistrée. L’e-mail avec l’exemplaire PDF signé n’a pas pu partir pour le moment : le PDF reste disponible dans vos documents et l’agence en est informée.";
  return "Votre signature est enregistrée. L’exemplaire PDF signé (en-tête et pied de page 3M TRAVEL AGENCY) est disponible dans vos documents.";
}
