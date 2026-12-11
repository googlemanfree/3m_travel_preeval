/**
 * Suivi des versements d'un dossier : le premier versement (reçu du dossier) puis les versements complémentaires.
 * Quand les frais déposés sont une AVANCE, on sait ce qui est déjà payé, ce qui reste dû, et chaque versement a son reçu complémentaire.
 * Calculs purs (sans base de données) : le service lit et écrit, ce module décide.
 */

/** Remboursable, non remboursable, ou pas encore précisé : jamais déduit automatiquement, toujours choisi par un agent. */
export const REFUND_POLICIES = ["refundable", "non_refundable", "to_confirm"] as const;
export type RefundPolicy = (typeof REFUND_POLICIES)[number];
export const REFUND_POLICY_LABEL: Record<RefundPolicy, string> = { refundable: "Remboursable", non_refundable: "Non remboursable", to_confirm: "Remboursabilité à préciser" };
export const refundPolicyOf = (entry: { refundPolicy?: RefundPolicy | null }): RefundPolicy => (entry.refundPolicy && (REFUND_POLICIES as readonly string[]).includes(entry.refundPolicy) ? entry.refundPolicy : "to_confirm");
export const REFUND_NOTE_MAX = 200;

/** Cellule de l'export interne (journal de caisse) : « Oui », « Non » ou « À préciser » ; vide pour une ligne qui n'est pas un versement. */
export function refundCell(policy: RefundPolicy | null | undefined, isPayment = true): string {
  if (!isPayment) return "";
  const value = refundPolicyOf({ refundPolicy: policy });
  return value === "refundable" ? "Oui" : value === "non_refundable" ? "Non" : "À préciser";
}

/**
 * Mention portée sur le reçu (PDF, A5) et dans « Mes reçus ». Rien n'est imprimé tant que la remboursabilité n'est pas précisée :
 * le reçu ne dit jamais « remboursable » ou « non remboursable » sans qu'un agent l'ait choisi.
 */
export function refundMention(entry: { refundPolicy?: RefundPolicy | null; refundPolicyNote?: string | null }): string | null {
  const policy = refundPolicyOf(entry);
  if (policy === "to_confirm") return null;
  const note = entry.refundPolicyNote?.trim();
  return `${policy === "refundable" ? "Remboursable : OUI" : "Remboursable : NON"}${note ? ` (${note})` : ""}.`;
}

import type { BalanceReminderRecord } from "./balanceDue";

export type LedgerEntry = {
  id: string;
  /** Numéro de reçu séquentiel (REC-2026-0001), attribué à l'enregistrement ; absent des versements antérieurs (numérotés à leur premier reçu). */
  receiptNumber?: string;
  /** Rang du versement complémentaire (1, 2, 3…). */
  number: number;
  amount: number;
  currency: string;
  /** ISO 8601. */
  paymentDate: string;
  method: string;
  reference: string | null;
  note: string | null;
  recordedBy: string;
  recordedAt: string;
  /** Reçu complémentaire envoyé au candidat (ISO), sinon null. */
  receiptSentAt: string | null;
  /**
   * Objet du paiement quand il ne s'agit pas d'un complément des frais d'ouverture (traduction, honoraires, autre prestation…).
   * Absent : complément des frais d'ouverture. Un paiement « autre objet » a son propre reçu et ne compte jamais dans le solde.
   */
  purpose?: string | null;
  /** Ce versement est-il remboursable ? Choisi par l'agent ; absent = « à préciser ». Voir REFUND_POLICY_LABEL. */
  refundPolicy?: RefundPolicy;
  /** Précision libre sur la remboursabilité (ex. « avant l'envoi du dossier »), 200 caractères au plus. */
  refundPolicyNote?: string | null;
  refundPolicyBy?: string | null;
  refundPolicyAt?: string | null;
  /** Versement annulé (jamais effacé : l'historique est conservé). */
  voidedAt?: string | null;
  voidedBy?: string | null;
  voidReason?: string | null;
};

export type Ledger = {
  /** Total convenu des frais d'ouverture (premier versement + compléments). Absent : non fixé. */
  targetTotal: number | null;
  entries: LedgerEntry[];
  updatedAt?: string;
  /** Échéance du solde (AAAA-MM-JJ), fixée par un agent ; absente : aucune relance automatique. Voir shared/balanceDue. */
  dueDate?: string | null;
  /** Relances automatiques du solde (J-3, J, J+7, J+14) ; false = coupées par l'agent. Absent = actives dès qu'une échéance est fixée. */
  autoReminders?: boolean;
  /** Rappels de solde envoyés (automatiques et manuels), pour ne jamais renvoyer une même étape. */
  remindersSent?: BalanceReminderRecord[];
};

export const EMPTY_LEDGER: Ledger = { targetTotal: null, entries: [] };
export const LEDGER_MAX_AMOUNT = 1_000_000_000;
export const VOID_REASON_MIN_LENGTH = 5;

export type LedgerStatus = "no_target" | "advance" | "settled" | "overpaid";

export type LedgerSummary = {
  currency: string;
  initialAmount: number;
  complementsTotal: number;
  totalPaid: number;
  targetTotal: number | null;
  /** Reste à payer (0 si soldé ou sans total convenu). */
  balance: number;
  status: LedgerStatus;
  activeEntries: LedgerEntry[];
};

export function activeEntries(ledger: Ledger): LedgerEntry[] {
  return ledger.entries.filter((entry) => !entry.voidedAt);
}

/** Un versement compte dans le solde des frais d'ouverture seulement s'il n'a pas un autre objet. */
export const countsTowardOpeningFees = (entry: LedgerEntry): boolean => !entry.purpose;

/**
 * Situation du règlement. `initialAmount` = montant du premier reçu ; `draftTarget` = total déduit d'une avance indiquée sur le reçu
 * (montant + solde restant) quand l'administrateur n'a pas fixé de total dans le suivi.
 */
export function summarizeLedger(input: { ledger: Ledger; initialAmount: number; currency: string; draftTarget?: number | null }): LedgerSummary {
  const entries = activeEntries(input.ledger).filter((entry) => entry.currency === input.currency && countsTowardOpeningFees(entry));
  const complementsTotal = entries.reduce((sum, entry) => sum + entry.amount, 0);
  const totalPaid = input.initialAmount + complementsTotal;
  const targetTotal = input.ledger.targetTotal ?? input.draftTarget ?? null;
  const balance = targetTotal == null ? 0 : Math.max(targetTotal - totalPaid, 0);
  let status: LedgerStatus = "no_target";
  if (targetTotal != null) status = totalPaid > targetTotal ? "overpaid" : balance === 0 ? "settled" : "advance";
  return { currency: input.currency, initialAmount: input.initialAmount, complementsTotal, totalPaid, targetTotal, balance, status, activeEntries: entries };
}

export type AddPaymentInput = { amount: number; currency: string; paymentDate: string; method: string; reference?: string | null; note?: string | null; /** Autre objet que les frais d'ouverture (ex. « Frais de traduction »). */ purpose?: string | null; /** Remboursable, non remboursable ou à préciser (défaut). */ refundPolicy?: RefundPolicy; refundPolicyNote?: string | null };

/** Contrôle d'un nouveau versement. Renvoie un message clair, ou null si tout est valide. */
export function addPaymentError(input: AddPaymentInput, summary: LedgerSummary, now: Date = new Date()): string | null {
  if (!Number.isFinite(input.amount) || input.amount <= 0) return "Le montant du versement doit être supérieur à zéro.";
  if (input.amount > LEDGER_MAX_AMOUNT) return "Le montant est trop élevé : vérifiez qu'il ne contient pas une erreur de saisie.";
  if (input.currency !== summary.currency) return `Le versement doit être en ${summary.currency}, la devise du premier reçu (aucune conversion).`;
  const time = new Date(input.paymentDate).getTime();
  if (!Number.isFinite(time)) return "La date du versement est invalide.";
  if (time > now.getTime() + 24 * 60 * 60 * 1000) return "La date du versement ne peut pas être dans le futur.";
  if (!input.method.trim()) return "Indiquez le mode de paiement.";
  if (input.purpose != null && input.purpose.trim().length > 0 && input.purpose.trim().length < 3) return "L'objet du paiement doit comporter au moins 3 caractères.";
  // Un paiement d'un autre objet n'entre pas dans le total convenu des frais d'ouverture : pas de contrôle de dépassement.
  if (!input.purpose?.trim() && summary.targetTotal != null && summary.totalPaid + input.amount > summary.targetTotal) {
    return `Ce versement dépasse le total convenu : il reste ${formatMoney(summary.balance, summary.currency)} à payer. Modifiez le total convenu si le tarif a changé.`;
  }
  return null;
}

export function targetTotalError(target: number | null, summary: LedgerSummary): string | null {
  if (target == null) return null;
  if (!Number.isFinite(target) || target <= 0 || target > LEDGER_MAX_AMOUNT) return "Le total convenu doit être un montant positif.";
  if (target < summary.totalPaid) return `Le total convenu ne peut pas être inférieur à ce qui est déjà payé (${formatMoney(summary.totalPaid, summary.currency)}).`;
  return null;
}

export function formatMoney(amount: number, currency: string): string {
  return `${Math.round(amount).toLocaleString("fr-FR").replace(/[  ]/g, " ")} ${currency}`;
}

/** Phrase de situation du règlement (reçu complémentaire, e-mail, écrans). */
export function ledgerSentence(summary: LedgerSummary): string {
  const paid = formatMoney(summary.totalPaid, summary.currency);
  if (summary.targetTotal == null) return `Total déjà versé : ${paid}.`;
  const target = formatMoney(summary.targetTotal, summary.currency);
  if (summary.status === "settled") return `Total versé : ${paid} sur ${target} — le dossier est soldé.`;
  if (summary.status === "overpaid") return `Total versé : ${paid} sur ${target} — un trop-perçu est à régulariser avec le conseiller.`;
  return `Total versé : ${paid} sur ${target} — reste à payer : ${formatMoney(summary.balance, summary.currency)}.`;
}

/**
 * Message WhatsApp de confirmation d'un versement (à envoyer depuis le téléphone de l'agence : l'agent relit puis envoie).
 * Aucun solde ni total n'y figure : le reçu et l'espace client font foi.
 */
export function buildLedgerReceiptWhatsApp(input: { fullName: string; amount: number; currency: string; purpose?: string | null; number: number; dossierNumber: string }): string {
  const name = input.fullName.trim();
  const what = input.purpose?.trim() ? ` pour « ${input.purpose.trim()} »` : "";
  return `Bonjour${name ? ` ${name}` : ""},\n\nNous confirmons la réception de votre paiement de ${formatMoney(input.amount, input.currency)}${what} (dossier ${input.dossierNumber}, reçu n°${input.number}).\n\nVotre reçu vous est transmis par e-mail et reste disponible dans votre espace client.\n\n3M TRAVEL AGENCY`;
}
