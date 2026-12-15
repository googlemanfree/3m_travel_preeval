import { and, desc, eq, gte } from "drizzle-orm";
import { adminNotifications } from "../../drizzle/schema";
import { accountReference } from "../../shared/caseReference";
import { logger } from "../_core/logger";
import { getDb } from "../db";

/**
 * Cloche de l'administration quand le client agit dans son espace (sens client → équipe).
 *
 * Audit 2026-12-14 : plusieurs gestes du client n'arrivaient nulle part côté équipe. Le client voyait « l'administration peut maintenant
 * vérifier », mais aucun conseiller n'était prévenu :
 *  - pièce déposée depuis l'espace (seule la preuve de paiement sonnait) ;
 *  - demande de précision sur une pièce (« Votre conseiller vous répond sous 24 h ») ;
 *  - réponse du client sur une annotation de passeport ;
 *  - code secret de paiement transmis ;
 *  - demande d'activation du dossier ;
 *  - protocole N°02 signé ;
 *  - paiement en ligne CinetPay confirmé (seuls les vols sonnaient).
 *
 * Les dépôts d'un même client sont regroupés : tant que la cloche « pièces déposées » n'est pas lue et date de moins de
 * DOCUMENT_GROUP_WINDOW_MS, elle est mise à jour (« 3 pièces déposées ») au lieu d'en créer une par fichier.
 * Une alerte ne fait jamais échouer le geste du client.
 */
export const DOCUMENT_GROUP_WINDOW_MS = 30 * 60 * 1000;

export type ClientActionKind =
  | "document"
  | "clarification"
  | "passport_reply"
  | "payment_code"
  | "activation_request"
  | "second_protocol_signed"
  | "online_payment";

export type ClientActionInput = {
  kind: ClientActionKind;
  candidateId?: number | null;
  fullName?: string | null;
  /** Référence de dossier à afficher (3M-…, DOS-…) ; sinon la référence de compte. */
  reference?: string | null;
  /** Précision courte : nom de la pièce, montant… */
  detail?: string | null;
};

type AlertRow = {
  type: "new_document" | "new_contact_message" | "payment_received";
  title: string;
  message: string;
  relatedId: string;
  targetAdminType: "accompagnement";
};

const oneLine = (value: string | null | undefined, max: number) => {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
};

const LABELS: Record<ClientActionKind, { type: AlertRow["type"]; title: string; prefix: string }> = {
  document: { type: "new_document", title: "Pièce déposée par", prefix: "doc" },
  clarification: { type: "new_contact_message", title: "Précision demandée sur une pièce par", prefix: "clarif" },
  passport_reply: { type: "new_document", title: "Réponse sur le passeport de", prefix: "passport" },
  payment_code: { type: "payment_received", title: "Code secret de paiement transmis par", prefix: "paycode" },
  activation_request: { type: "new_contact_message", title: "Demande d’activation du dossier de", prefix: "activation" },
  second_protocol_signed: { type: "new_document", title: "Protocole N°02 signé par", prefix: "protocol2" },
  online_payment: { type: "payment_received", title: "Paiement en ligne confirmé pour", prefix: "cinetpay" },
};

const NEXT_STEP: Record<ClientActionKind, string> = {
  document: "À vérifier dans la fiche du candidat, onglet Documents.",
  clarification: "Répondre dans la messagerie du candidat (objectif 24 h).",
  passport_reply: "Lire la réponse sur l’annotation du passeport.",
  payment_code: "Vérifier la réception du paiement puis valider.",
  activation_request: "Le client attend le paiement d’ouverture et son rendez-vous.",
  second_protocol_signed: "Exemplaire signé disponible dans la fiche.",
  online_payment: "Paiement vérifié auprès de CinetPay ; reçu et protocole envoyés automatiquement.",
};

const referenceOf = (input: ClientActionInput) =>
  oneLine(input.reference, 40) || (input.candidateId ? accountReference(input.candidateId) : "") || "sans référence";

export function buildClientActionAlert(input: ClientActionInput): AlertRow {
  const label = LABELS[input.kind];
  const reference = referenceOf(input);
  const who = oneLine(input.fullName, 80) || reference;
  const detail = oneLine(input.detail, 160);
  const head = `${reference}${detail ? ` — ${detail}` : ""}`;
  return {
    type: label.type,
    title: oneLine(`${label.title} ${who}`, 255),
    message: oneLine(`${head}${/[.?!…]$/.test(head) ? "" : "."} ${NEXT_STEP[input.kind]}`, 1000),
    relatedId: `${label.prefix}-${input.candidateId ?? reference}`.slice(0, 100),
    targetAdminType: "accompagnement",
  };
}

/** Message regroupé : « 3 pièces déposées (dernière : Passeport). » à partir du message précédent. */
export function mergeDocumentAlertMessage(previousMessage: string, reference: string, lastDetail?: string | null): string {
  const match = /—\s*(\d+)\s+pièces déposées/.exec(previousMessage);
  const count = (match ? Number(match[1]) : 1) + 1;
  const last = oneLine(lastDetail, 120);
  return oneLine(`${reference} — ${count} pièces déposées${last ? ` (dernière : ${last})` : ""}. ${NEXT_STEP.document}`, 1000);
}

export async function alertStaffOfClientAction(input: ClientActionInput): Promise<void> {
  try {
    const db = await getDb();
    if (!db) return;
    const row = buildClientActionAlert(input);
    if (input.kind === "document") {
      const since = new Date(Date.now() - DOCUMENT_GROUP_WINDOW_MS);
      const [open] = await db.select({ id: adminNotifications.id, message: adminNotifications.message })
        .from(adminNotifications)
        .where(and(eq(adminNotifications.relatedId, row.relatedId), eq(adminNotifications.isRead, false), gte(adminNotifications.createdAt, since)))
        .orderBy(desc(adminNotifications.createdAt))
        .limit(1);
      if (open) {
        await db.update(adminNotifications)
          .set({ title: row.title, message: mergeDocumentAlertMessage(open.message, referenceOf(input), input.detail), createdAt: new Date() })
          .where(eq(adminNotifications.id, open.id));
        return;
      }
    }
    await db.insert(adminNotifications).values({ ...row, isRead: false });
  } catch (error) {
    logger.error("client_action.bell_failed", { kind: input.kind, candidateId: input.candidateId ?? null }, error);
  }
}
