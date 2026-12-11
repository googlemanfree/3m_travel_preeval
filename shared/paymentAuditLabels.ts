/**
 * Libellés lisibles du journal des paiements : jamais un code technique à l'écran (client_access_link_whatsapp…).
 * Un code inconnu est « humanisé » (soulignés retirés, majuscule), pour que le journal reste lisible quand une nouvelle opération apparaît.
 */
export const PAYMENT_AUDIT_LABELS: Record<string, string> = {
  confirmed: "Paiement validé",
  confirmed_again: "Paiement revalidé",
  cancelled_validated: "Paiement validé annulé",
  client_access_link_resent: "Lien d'accès renvoyé au client (e-mail)",
  client_access_link_whatsapp: "Lien d'accès envoyé par WhatsApp",
  receipt_approved_signed: "Reçu validé et signé",
  receipt_approved_whatsapp: "Reçu validé, envoyé par WhatsApp",
  receipt_sent: "Reçu envoyé au client",
  receipt_resent: "Reçu renvoyé au client",
  receipt_protocol_sent: "Reçu et protocole envoyés",
  receipt_protocol_resent: "Reçu et protocole renvoyés",
  receipt_failed: "Envoi du reçu échoué",
  receipt_amount_changed: "Montant du reçu modifié",
  payment_details_corrected: "Détails du paiement corrigés",
  opening_fee_set: "Frais d'ouverture fixés",
  reference_promoted: "Référence de dossier confirmée",
  agency_agreement_signed: "Protocole signé",
  agreement_signed_whatsapp: "Protocole signé, confirmation par WhatsApp",
  agreement_signature_reminder_sent: "Rappel de signature envoyé (e-mail)",
  agreement_signature_reminder_whatsapp: "Rappel de signature envoyé (WhatsApp)",
  second_agreement_activated: "Second protocole activé",
  second_agreement_signature_reminder_sent: "Rappel du second protocole envoyé",
  protocol_reminder_auto: "Rappel de protocole automatique",
  bilan_confirmation_reminder_sent: "Rappel de confirmation du bilan envoyé",
  dynamic_relance_sent: "Relance envoyée",
  justificatifs_info_request_sent: "Demande de justificatifs envoyée",
  no_evaluation_outreach_sent: "Message envoyé à un candidat sans évaluation",
  orphaned_pre_accounts_archived: "Pré-comptes orphelins archivés",
  ledger_payment_added: "Versement enregistré",
  ledger_payment_voided: "Versement annulé",
  ledger_receipt_a5_printed: "Reçu A5 imprimé",
  ledger_balance_reminder: "Rappel de solde envoyé",
  ledger_balance_reminder_auto: "Relance automatique de solde",
  ledger_due_date_set: "Échéance du solde enregistrée",
  ledger_target_set: "Total convenu enregistré",
  ledger_refund_policy_set: "Remboursabilité précisée",
};

const humanize = (code: string): string => {
  const text = code.trim().replace(/[_-]+/g, " ").replace(/\s+/g, " ");
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : "Opération";
};

export function auditActionLabel(action: unknown): string {
  const code = String(action ?? "").trim();
  return PAYMENT_AUDIT_LABELS[code] ?? humanize(code);
}

/** Montant du journal : rien n'est affiché quand il est vide ou sans valeur (jamais un « · · » orphelin). */
export function auditAmountLabel(amount: unknown): string | null {
  const text = String(amount ?? "").trim();
  return text && text !== "0" && !/^0\s*[A-Za-z]{3}$/.test(text) && text !== "—" ? text : null;
}

const PAYMENT_STATUS: Array<[RegExp, { label: string; tone: "ok" | "wait" | "bad" | "neutral" }]> = [
  [/^(success|paid|confirmed|confirmé|confirmed_by_adviser|completed|approved)$/, { label: "Confirmé", tone: "ok" }],
  [/^(pending|waiting|en_attente|en attente|processing|initiated)$/, { label: "En attente", tone: "wait" }],
  [/^(failed|rejected|refused|declined|rejeté|rejete|error)$/, { label: "Échoué ou rejeté", tone: "bad" }],
  [/^(cancelled|canceled|annulé|annule|cancelled_validated)$/, { label: "Annulé", tone: "neutral" }],
  [/^(refunded|remboursé|rembourse)$/, { label: "Remboursé", tone: "neutral" }],
];

export function paymentStatusPresentation(status: unknown): { label: string; tone: "ok" | "wait" | "bad" | "neutral" } {
  const value = String(status ?? "").trim().toLowerCase();
  for (const [pattern, result] of PAYMENT_STATUS) if (pattern.test(value)) return result;
  return { label: value ? humanize(value) : "Statut inconnu", tone: "neutral" };
}
