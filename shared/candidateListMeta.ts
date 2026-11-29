/** Liste des candidatures : données de test, canal d'arrivée, prochaine action. Fonctions pures, partagées serveur et navigateur. */

export type AcquisitionChannel = "facebook" | "whatsapp" | "direct" | "other";
export const CHANNEL_LABELS: Record<AcquisitionChannel, string> = { facebook: "Facebook", whatsapp: "WhatsApp", direct: "Accès direct", other: "Autre canal" };

/**
 * Enregistrement de test ou de recette (à écarter des listes et des statistiques) : adresse de démonstration (example.com, .test, .invalid…),
 * identifiant d'adresse contenant « test », « e2e » ou « qa » comme mot entier, ou nom contenant ces mots (ex. « TEST E2E QA 2026 »).
 */
export function isTestRecord(input: { fullName?: string | null; email?: string | null }): boolean {
  const email = (input.email ?? "").trim().toLowerCase();
  const [local = "", domain = ""] = email.split("@");
  if (/^(example\.(com|org|net)|.+\.(test|invalid|localhost|example))$/.test(domain)) return true;
  if (/(^|[._+-])(test|e2e|qa)([._+-]|\d|$)/.test(local)) return true;
  return /\b(test|e2e|qa)\b/i.test((input.fullName ?? "").trim());
}

export type NextAction = { key: "evaluate_account_free" | "evaluate_cv" | "evaluate" | "open_dossier" | "relaunch_payment" | "validate_payment" | "follow"; label: string; tone: "urgent" | "todo" | "wait" | "ok" };

export const NEXT_ACTION_KEYS = ["evaluate_cv", "evaluate", "evaluate_account_free", "open_dossier", "relaunch_payment", "validate_payment", "follow"] as const;
export type NextActionKey = (typeof NEXT_ACTION_KEYS)[number];
/** Libellés courts des pastilles de filtre (le libellé long reste celui de la ligne). */
export const NEXT_ACTION_CHIP_LABELS: Record<NextActionKey, string> = {
  evaluate_cv: "Évaluer (CV reçu)", evaluate: "Commencer l’évaluation", evaluate_account_free: "Évaluation sans compte", open_dossier: "Ouvrir le dossier",
  relaunch_payment: "Relancer l’ouverture", validate_payment: "Valider le paiement", follow: "À suivre",
};

type ActionRow = { source?: string; evaluated?: boolean; cvReceived?: boolean; paymentStatus?: string };

/** Une seule phrase qui dit quoi faire pour cette ligne. */
export function nextActionFor(row: ActionRow): NextAction {
  if (row.source === "evaluation") return { key: "evaluate_account_free", label: "Traiter l’évaluation (reçue sans compte)", tone: "todo" };
  if (!row.evaluated) {
    return row.cvReceived
      ? { key: "evaluate_cv", label: "Évaluer le CV et envoyer le bilan", tone: "urgent" }
      : { key: "evaluate", label: "Commencer l’évaluation (CV à demander)", tone: "todo" };
  }
  if (row.source === "compte") return { key: "open_dossier", label: "Ouvrir le dossier (frais d’ouverture)", tone: "todo" };
  if (row.paymentStatus === "paye") return { key: "follow", label: "Suivre le dossier (pièces, étapes)", tone: "ok" };
  if (row.paymentStatus === "en_attente") return { key: "validate_payment", label: "Valider le paiement d’ouverture", tone: "wait" };
  return { key: "relaunch_payment", label: "Relancer l’ouverture du dossier", tone: "todo" };
}

/** Prochain candidat à évaluer, dans l'ordre de traitement : CV reçu d'abord, puis le plus ancien. Ignore les références déjà vues. */
export function pickNextToEvaluate<T extends { id: string; evaluated?: boolean; cvReceived?: boolean; source?: string; createdAt: Date | string }>(rows: T[], skip: string[] = []): { next: T | null; remaining: number } {
  const queue = rows
    .filter((row) => !row.evaluated && row.source !== "evaluation" && /^(online|agency|account)_\d+$/.test(row.id) && !skip.includes(row.id))
    .sort((a, b) => Number(Boolean(b.cvReceived)) - Number(Boolean(a.cvReceived)) || new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
  return { next: queue[0] ?? null, remaining: queue.length };
}

/** Contrôle des pièces en série : prochain dossier avec des pièces à contrôler, la plus ancienne attente d'abord, sans ceux déjà passés. */
export function pickNextToReview<T extends { openId: string; ageDays: number }>(items: T[], skip: string[] = []): { next: T | null; remaining: number } {
  const queue = items.filter((item) => /^(account|agency|online)_\d+$/.test(item.openId) && !skip.includes(item.openId)).sort((a, b) => b.ageDays - a.ageDays);
  return { next: queue[0] ?? null, remaining: queue.length };
}
