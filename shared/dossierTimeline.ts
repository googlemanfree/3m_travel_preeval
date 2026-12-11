/**
 * Chronologie d'un dossier (paiement, reçu, protocole, relances, versements, signature) et accusé de réception du lot reçu + protocole.
 * Calculs purs : le service charge les événements, ce module les libelle, les trie et déduit la prochaine étape.
 */

export type TimelineTone = "ok" | "info" | "warn" | "error";
export type TimelineEvent = { at: string; label: string; detail?: string | null; tone: TimelineTone; by?: string | null; kind: string };

type AuditRow = { action: string; createdAt: string; adminName?: string | null; details?: string | null; amount?: string | null };

const AUDIT_LABELS: Record<string, { label: string; tone: TimelineTone }> = {
  confirmed: { label: "Paiement des frais d'ouverture confirmé", tone: "ok" },
  confirmed_again: { label: "Paiement confirmé à nouveau", tone: "info" },
  reference_promoted: { label: "Numéro de dossier 3M-… attribué", tone: "ok" },
  receipt_amount_changed: { label: "Montant du reçu modifié", tone: "warn" },
  receipt_protocol_sent: { label: "Reçu et protocole envoyés", tone: "ok" },
  receipt_protocol_resent: { label: "Reçu et protocole renvoyés", tone: "info" },
  receipt_failed: { label: "Envoi du reçu et du protocole en échec", tone: "error" },
  agreement_signature_reminder_sent: { label: "Relance de signature envoyée (administrateur)", tone: "info" },
  protocol_reminder_auto: { label: "Relance automatique de signature du protocole", tone: "info" },
  ledger_target_set: { label: "Total convenu des frais mis à jour", tone: "info" },
  ledger_payment_added: { label: "Versement complémentaire enregistré", tone: "ok" },
  ledger_payment_voided: { label: "Versement complémentaire annulé", tone: "warn" },
  ledger_balance_reminder: { label: "Rappel de solde envoyé", tone: "info" },
  ledger_balance_reminder_auto: { label: "Relance automatique de solde", tone: "info" },
  ledger_due_date_set: { label: "Échéance du solde mise à jour", tone: "info" },
};

export function timelineFromAudit(rows: AuditRow[]): TimelineEvent[] {
  return rows.map((row) => {
    const known = AUDIT_LABELS[row.action];
    return {
      at: new Date(row.createdAt).toISOString(),
      label: known?.label ?? `Action « ${row.action} »`,
      detail: row.details ?? null,
      tone: known?.tone ?? "info",
      by: row.adminName ?? null,
      kind: row.action,
    };
  });
}

/** Du plus récent au plus ancien ; les doublons exacts (même instant, même libellé) sont fusionnés. */
export function sortTimeline(events: TimelineEvent[]): TimelineEvent[] {
  const seen = new Set<string>();
  return [...events]
    .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())
    .filter((event) => {
      const key = `${event.at}|${event.label}|${event.detail ?? ""}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

export type NextStepInput = { paymentConfirmed: boolean; packageSentAt: string | null; protocolSigned: boolean; balance: number; delivery: PackageDelivery };

/** Prochaine action attendue sur le dossier (pour l'administrateur). */
export function nextStep(input: NextStepInput): { label: string; owner: "agence" | "candidat" | "aucune" } {
  if (!input.paymentConfirmed) return { label: "Confirmer le paiement des frais d'ouverture", owner: "agence" };
  if (!input.packageSentAt || input.delivery.state === "failed") return { label: "Envoyer (ou renvoyer) le reçu et le protocole d'accord", owner: "agence" };
  if (!input.protocolSigned) return { label: input.delivery.state === "not_seen" ? "Vérifier que le candidat a bien reçu le lot, puis relancer la signature" : "Le candidat doit signer le protocole d'accord", owner: input.delivery.state === "not_seen" ? "agence" : "candidat" };
  if (input.balance > 0) return { label: "Régler le solde des frais d'ouverture (rappel possible)", owner: "candidat" };
  return { label: "Dossier à jour : poursuivre le traitement (pièces, soumission)", owner: "aucune" };
}

export type PackageDeliveryState = "not_sent" | "failed" | "sent" | "seen" | "not_seen" | "signed";
export type PackageDelivery = { state: PackageDeliveryState; label: string; tone: TimelineTone };

export const NOT_SEEN_AFTER_HOURS = 24;

/**
 * Accusé de réception du lot reçu + protocole : envoyé, vu dans l'espace client (message ouvert), signé, ou « non vu après 24 h »
 * (l'e-mail est peut-être dans les indésirables : relancer ou renvoyer le lien).
 */
export function packageDelivery(input: { sentAt: string | null; failedAt: string | null; seen: boolean; signed: boolean }, now: Date = new Date()): PackageDelivery {
  if (input.signed) return { state: "signed", label: "Protocole signé", tone: "ok" };
  const sent = input.sentAt ? new Date(input.sentAt).getTime() : null;
  const failed = input.failedAt ? new Date(input.failedAt).getTime() : null;
  if (failed != null && (sent == null || failed > sent)) return { state: "failed", label: "Envoi en échec", tone: "error" };
  if (sent == null) return { state: "not_sent", label: "Pas encore envoyé", tone: "warn" };
  if (input.seen) return { state: "seen", label: "Vu par le candidat", tone: "ok" };
  if (now.getTime() - sent > NOT_SEEN_AFTER_HOURS * 60 * 60 * 1000) return { state: "not_seen", label: "Non vu après 24 h", tone: "warn" };
  return { state: "sent", label: "Envoyé", tone: "info" };
}
