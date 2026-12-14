import { eq } from "drizzle-orm";
import { candidates } from "../../drizzle/schema";
import { clientNotifications } from "../../drizzle/caseTrackingSchema";

/**
 * Cloche de l'espace candidat pour un PDF envoyé par l'équipe (protocole d'accord, reçu de paiement…).
 * Ces PDF partaient seulement par e-mail : le candidat qui se connecte ne voyait aucune alerte.
 * Au mieux : un dossier sans compte candidat (ou une erreur de base) ne fait jamais échouer l'envoi.
 */

export type CandidateDocumentBell = { type: string; title: string; body: string; actionUrl: string };

export function protocolSentBell(dossierNumber: string): CandidateDocumentBell {
  return {
    type: "agreement_protocol_sent",
    title: "Votre protocole d’accord est prêt à signer",
    body: `Le protocole d’accord du dossier ${dossierNumber} vous a été envoyé (PDF joint à l’e-mail). Lisez-le puis signez-le depuis votre espace, rubrique Signatures.`,
    actionUrl: "/mon-espace?section=signatures",
  };
}

export function paymentReceiptSentBell(dossierNumber: string, resend: boolean): CandidateDocumentBell {
  return {
    type: "payment_receipt_sent",
    title: resend ? "Votre reçu de paiement vous a été renvoyé" : "Votre reçu de paiement est disponible",
    body: `Le reçu PDF du paiement du dossier ${dossierNumber} vous a été envoyé par e-mail. Vous le retrouvez aussi dans « Mes reçus » de votre espace.`,
    actionUrl: "/mon-espace?section=overview",
  };
}

/** Pièce déposée par l'équipe directement dans le compte du candidat (dépôt admin ciblé, remise en agence). */
export function adminDepositBell(fileName: string): CandidateDocumentBell {
  return {
    type: "admin_document_shared",
    title: "Un document a été ajouté à votre dossier",
    body: `L’équipe 3M a déposé « ${fileName.slice(0, 160)} » dans votre espace. Retrouvez-le dans Documents, rubrique « Mes fichiers ».`,
    actionUrl: "/mon-espace?section=documents",
  };
}

export async function notifyCandidateBellByEmail(db: any, input: { email: string; caseId?: number | null; bell: CandidateDocumentBell }): Promise<boolean> {
  const email = input.email.trim();
  if (!email) return false;
  try {
    const [account] = await db.select({ id: candidates.id }).from(candidates).where(eq(candidates.email, email)).limit(1);
    if (!account) return false;
    await db.insert(clientNotifications).values({ candidateId: account.id, caseId: input.caseId ?? null, type: input.bell.type, title: input.bell.title, body: input.bell.body, actionUrl: input.bell.actionUrl, isRead: false, emailSentAt: new Date() });
    return true;
  } catch (error) {
    console.warn("[CandidateDocumentBell] notification non créée :", error instanceof Error ? error.message : error);
    return false;
  }
}
