/**
 * Brouillons modifiables du reçu et du Protocole d'accord N°01, par dossier.
 *
 * Le reçu et le protocole ont un contenu par défaut (montant du dossier, texte du pays et du type de visa). L'administrateur peut le
 * modifier à tout moment avant l'envoi : ce qu'il enregistre ici est ce qui part au candidat. Sans brouillon, rien ne change.
 * Stockage : agency_settings, une ligne par document et par dossier (« receipt_draft:online:12 », « protocol_draft:agency:7 »).
 */

import { eq } from "drizzle-orm";
import { agencySettings } from "../../drizzle/schema";
import type { getDb } from "../db";
import { isPaymentNature, paymentNatureError, type PaymentNature } from "../../shared/paymentNature";
import { REFUND_NOTE_MAX, REFUND_POLICIES, refundMention, type RefundPolicy } from "../../shared/paymentLedger";
import type { Loaded, PaymentReference } from "./paymentPackage";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

export type ReceiptDraft = {
  amount: number;
  currency: string;
  /** Date du paiement, ISO 8601. */
  paymentDate: string;
  paymentMethod: string;
  paymentReference: string | null;
  /** Motif de la modification du montant par rapport au montant du dossier (obligatoire quand il diffère). */
  amountReason?: string | null;
  /** Les frais déposés sont-ils la somme totale ou une avance ? (absent : non précisé, texte inchangé). */
  paymentNature?: PaymentNature | null;
  /** Solde restant dû, pour une avance (optionnel). */
  balanceDue?: number | null;
  /** Remboursable ou non : choisi par l'équipe ; absent = à préciser (le reçu ne dit rien). */
  refundPolicy?: RefundPolicy | null;
  refundPolicyNote?: string | null;
  updatedAt: string;
  updatedBy: string;
};

export type ProtocolDraft = {
  content: string;
  updatedAt: string;
  updatedBy: string;
};

/** Versions précédentes conservées (reçu : 10, protocole : 5, car le texte est long). Rien n'est jamais perdu après un « Enregistrer ». */
export const RECEIPT_HISTORY_MAX = 10;
export const PROTOCOL_HISTORY_MAX = 5;
export const receiptHistoryKey = (reference: PaymentReference) => `receipt_history:${reference.source}:${reference.id}`;
export const protocolHistoryKey = (reference: PaymentReference) => `protocol_history:${reference.source}:${reference.id}`;

export type ReceiptVersion = ReceiptDraft & { replacedAt: string; replacedBy: string };
export type ProtocolVersion = ProtocolDraft & { replacedAt: string; replacedBy: string };

async function pushHistory<T>(db: Db, key: string, entry: T, max: number): Promise<void> {
  const previous = parse<T[]>(await readDraftSetting(db, key)) ?? [];
  await writeDraftSetting(db, key, JSON.stringify([entry, ...previous].slice(0, max)));
}

export async function readReceiptHistory(db: Db, reference: PaymentReference): Promise<ReceiptVersion[]> {
  return parse<ReceiptVersion[]>(await readDraftSetting(db, receiptHistoryKey(reference))) ?? [];
}

export async function readProtocolHistory(db: Db, reference: PaymentReference): Promise<ProtocolVersion[]> {
  return parse<ProtocolVersion[]>(await readDraftSetting(db, protocolHistoryKey(reference))) ?? [];
}

/** Deux versions du reçu sont-elles identiques sur ce que lit le candidat ? (les champs de traçabilité ne comptent pas) */
export function sameReceipt(a: ReceiptDraft, b: ReceiptDraft): boolean {
  return a.amount === b.amount && a.currency === b.currency && a.paymentDate === b.paymentDate && a.paymentMethod === b.paymentMethod
    && (a.paymentReference ?? null) === (b.paymentReference ?? null) && (a.paymentNature ?? null) === (b.paymentNature ?? null) && (a.balanceDue ?? null) === (b.balanceDue ?? null)
    && (a.refundPolicy ?? null) === (b.refundPolicy ?? null) && (a.refundPolicyNote ?? null) === (b.refundPolicyNote ?? null);
}

export const MAX_RECEIPT_AMOUNT = 1_000_000_000;
export const PROTOCOL_MIN_LENGTH = 200;
export const PROTOCOL_MAX_LENGTH = 60_000;

export const receiptDraftKey = (reference: PaymentReference) => `receipt_draft:${reference.source}:${reference.id}`;
export const protocolDraftKey = (reference: PaymentReference) => `protocol_draft:${reference.source}:${reference.id}`;

function parse<T>(value: string | null | undefined): T | null {
  try {
    return value ? (JSON.parse(value) as T) : null;
  } catch {
    return null;
  }
}

export async function readDraftSetting(db: Db, key: string): Promise<string | null> {
  const [row] = await db.select({ settingValue: agencySettings.settingValue }).from(agencySettings).where(eq(agencySettings.settingKey, key)).limit(1);
  return row?.settingValue ?? null;
}

export async function writeDraftSetting(db: Db, key: string, value: string): Promise<void> {
  const [existing] = await db.select({ id: agencySettings.id }).from(agencySettings).where(eq(agencySettings.settingKey, key)).limit(1);
  if (existing) await db.update(agencySettings).set({ settingValue: value }).where(eq(agencySettings.id, existing.id));
  else await db.insert(agencySettings).values({ settingKey: key, settingValue: value });
}

async function deleteSetting(db: Db, key: string): Promise<void> {
  await db.delete(agencySettings).where(eq(agencySettings.settingKey, key));
}

export async function readReceiptDraft(db: Db, reference: PaymentReference): Promise<ReceiptDraft | null> {
  const draft = parse<ReceiptDraft>(await readDraftSetting(db, receiptDraftKey(reference)));
  return draft && Number.isFinite(draft.amount) && draft.amount > 0 && typeof draft.currency === "string" ? draft : null;
}

export async function readProtocolDraft(db: Db, reference: PaymentReference): Promise<ProtocolDraft | null> {
  const draft = parse<ProtocolDraft>(await readDraftSetting(db, protocolDraftKey(reference)));
  return draft && typeof draft.content === "string" && draft.content.trim().length >= PROTOCOL_MIN_LENGTH ? draft : null;
}

export type ReceiptDraftInput = Omit<ReceiptDraft, "updatedAt" | "updatedBy" | "amountReason" | "paymentNature" | "balanceDue" | "refundPolicy" | "refundPolicyNote"> & {
  refundPolicy?: RefundPolicy | null;
  refundPolicyNote?: string | null;
  amountReason?: string | null;
  paymentNature?: PaymentNature | null;
  balanceDue?: number | null;
};

/** Contrôle des valeurs saisies : renvoie un message clair, ou null si tout est valide. */
export function validateReceiptDraft(input: ReceiptDraftInput): string | null {
  if (!Number.isFinite(input.amount) || input.amount <= 0) return "Le montant doit être supérieur à zéro.";
  if (input.amount > MAX_RECEIPT_AMOUNT) return "Le montant est trop élevé : vérifiez qu'il ne contient pas une erreur de saisie.";
  if (!/^[A-Z]{3}$/.test(input.currency)) return "La devise doit comporter trois lettres (XAF, EUR, CAD…).";
  const time = new Date(input.paymentDate).getTime();
  if (!Number.isFinite(time)) return "La date du paiement est invalide.";
  if (time > Date.now() + 24 * 60 * 60 * 1000) return "La date du paiement ne peut pas être dans le futur.";
  if (!input.paymentMethod.trim()) return "Indiquez le mode de paiement.";
  if (input.refundPolicy != null && !(REFUND_POLICIES as readonly string[]).includes(input.refundPolicy)) return "Choix de remboursabilité inconnu.";
  if (input.paymentNature != null && !isPaymentNature(input.paymentNature)) return "La nature du paiement doit être « total » ou « avance ».";
  if (input.paymentNature) return paymentNatureError(input.paymentNature, input.balanceDue);
  return null;
}

export function validateProtocolContent(content: string): string | null {
  const text = content.trim();
  if (text.length < PROTOCOL_MIN_LENGTH) return `Le protocole est trop court (${PROTOCOL_MIN_LENGTH} caractères au minimum) : utilisez « Rétablir le texte par défaut » si besoin.`;
  if (text.length > PROTOCOL_MAX_LENGTH) return `Le protocole est trop long (${PROTOCOL_MAX_LENGTH} caractères au maximum).`;
  return null;
}

export async function saveReceiptDraft(db: Db, reference: PaymentReference, input: ReceiptDraftInput, actor: string): Promise<ReceiptDraft> {
  const error = validateReceiptDraft(input);
  if (error) throw new Error(error);
  const draft: ReceiptDraft = {
    amount: Math.round(input.amount),
    currency: input.currency,
    paymentDate: new Date(input.paymentDate).toISOString(),
    paymentMethod: input.paymentMethod.trim().slice(0, 120),
    paymentReference: input.paymentReference?.trim() ? input.paymentReference.trim().slice(0, 120) : null,
    amountReason: input.amountReason?.trim() ? input.amountReason.trim().slice(0, 300) : null,
    paymentNature: input.paymentNature ?? null,
    balanceDue: input.paymentNature === "avance" && input.balanceDue ? Math.round(input.balanceDue) : null,
    refundPolicy: input.refundPolicy && input.refundPolicy !== "to_confirm" ? input.refundPolicy : null,
    refundPolicyNote: input.refundPolicy && input.refundPolicy !== "to_confirm" && input.refundPolicyNote?.trim() ? input.refundPolicyNote.trim().slice(0, REFUND_NOTE_MAX) : null,
    updatedAt: new Date().toISOString(),
    updatedBy: actor,
  };
  // La version remplacée est conservée dans l'historique (avec qui l'a remplacée et quand) quand elle diffère réellement.
  const previous = await readReceiptDraft(db, reference);
  if (previous && !sameReceipt(previous, draft)) await pushHistory<ReceiptVersion>(db, receiptHistoryKey(reference), { ...previous, replacedAt: draft.updatedAt, replacedBy: actor }, RECEIPT_HISTORY_MAX);
  await writeDraftSetting(db, receiptDraftKey(reference), JSON.stringify(draft));
  return draft;
}

export async function saveProtocolDraft(db: Db, reference: PaymentReference, content: string, actor: string): Promise<ProtocolDraft> {
  const error = validateProtocolContent(content);
  if (error) throw new Error(error);
  const draft: ProtocolDraft = { content: content.replace(/\r\n/g, "\n").trim(), updatedAt: new Date().toISOString(), updatedBy: actor };
  const previous = await readProtocolDraft(db, reference);
  if (previous && previous.content !== draft.content) await pushHistory<ProtocolVersion>(db, protocolHistoryKey(reference), { ...previous, replacedAt: draft.updatedAt, replacedBy: actor }, PROTOCOL_HISTORY_MAX);
  await writeDraftSetting(db, protocolDraftKey(reference), JSON.stringify(draft));
  return draft;
}

export const clearReceiptDraft = (db: Db, reference: PaymentReference) => deleteSetting(db, receiptDraftKey(reference));
export const clearProtocolDraft = (db: Db, reference: PaymentReference) => deleteSetting(db, protocolDraftKey(reference));

/** Applique le brouillon du reçu au dossier chargé (sans effet s'il n'y a pas de brouillon). */
export function applyReceiptDraft(dossier: Loaded, draft: ReceiptDraft | null): void {
  if (!draft) return;
  dossier.amount = draft.amount;
  dossier.currency = draft.currency;
  dossier.paymentDate = new Date(draft.paymentDate);
  dossier.paymentMethod = draft.paymentMethod;
  dossier.paymentReference = draft.paymentReference;
  dossier.paymentNature = draft.paymentNature ?? null;
  dossier.balanceDue = draft.balanceDue ?? null;
  dossier.refundPolicy = draft.refundPolicy ?? null;
  dossier.refundPolicyNote = draft.refundPolicyNote ?? null;
}

/** Mention « Remboursable : OUI/NON » du reçu d'ouverture d'un dossier, ou null tant que l'équipe ne l'a pas précisée. */
export async function openingRefundMentionFor(db: Db, reference: PaymentReference): Promise<string | null> {
  const draft = await readReceiptDraft(db, reference).catch(() => null);
  return refundMention({ refundPolicy: draft?.refundPolicy, refundPolicyNote: draft?.refundPolicyNote });
}

export const AMOUNT_REASON_MIN_LENGTH = 5;

/** Un montant différent du montant du dossier exige un motif (traçabilité des sommes). Renvoie le message d'erreur, ou null. */
export function amountChangeError(input: { newAmount: number; defaultAmount: number; reason?: string | null }): string | null {
  if (Math.round(input.newAmount) === Math.round(input.defaultAmount)) return null;
  if ((input.reason ?? "").trim().length < AMOUNT_REASON_MIN_LENGTH) {
    return `Le montant (${Math.round(input.newAmount).toLocaleString("fr-FR")}) diffère du montant du dossier (${Math.round(input.defaultAmount).toLocaleString("fr-FR")}) : indiquez le motif de la modification (${AMOUNT_REASON_MIN_LENGTH} caractères minimum).`;
  }
  return null;
}
