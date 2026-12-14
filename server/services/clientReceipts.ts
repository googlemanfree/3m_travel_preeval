/**
 * « Mes reçus » côté client : liste des reçus du client connecté et téléchargement des PDF.
 * Règle de sécurité : tout part de l'identité du client connecté ; un identifiant de reçu ne donne accès qu'aux dossiers de CE client
 * (vérifié à chaque téléchargement), jamais à ceux d'un autre, quel que soit l'identifiant fourni.
 */
import { refundMention } from "../../shared/paymentLedger";
import { TRPCError } from "@trpc/server";
import { and, desc, eq, isNull } from "drizzle-orm";
import { agencyDossiers, applications, paymentReceiptApprovals } from "../../drizzle/schema";
import { entryReceiptKey, openingReceiptKey, type ReceiptRef } from "../../shared/receiptNumber";
import type { getDb } from "../db";
import { buildPaymentReceiptPdf } from "../utils/paymentReceipt";
import { applyReceiptDraft, readReceiptDraft } from "./documentDrafts";
import { tryIssueVerificationCode } from "./documentVerification";
import { generateEntryReceiptPdf, loadLedgerState, readLedger } from "./paymentLedger";
import { ledgerSentence } from "../../shared/paymentLedger";
import { balanceDueSentence, doualaToday } from "../../shared/balanceDue";
import { loadDossier } from "./paymentPackage";
import { generatePaymentStatementPdf } from "./paymentStatement";
import { assignReceiptNumber, findReceiptNumbers } from "./receiptNumbers";
import { agencyEmailMatches } from "./agencyDossierEmail";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;
type ClientIdentity = { id: number; email: string };

export type ClientReceiptItem = { id: string; kind: "opening" | "other"; label: string; amount: number; currency: string; at: string; receiptNumber: string | null; /** Mention « Remboursable : OUI/NON », seulement si elle a été précisée par l'équipe ; sinon null (rien n'est affiché). */ refundMention: string | null };
/** Solde restant des frais d'ouverture (avance), avec la phrase d'échéance si un agent l'a fixée ; null si rien n'est dû. */
export type ClientBalance = { amount: number; currency: string; sentence: string; dueSentence: string | null; dueDate: string | null };
export type ClientReceiptDossier = { id: string; dossierNumber: string; destination: string | null; receipts: ClientReceiptItem[]; balance?: ClientBalance | null };

const dossierId = (ref: ReceiptRef) => `${ref.source}:${ref.id}`;

function parseDossierId(value: string): ReceiptRef | null {
  const match = /^(online|agency):(\d{1,9})$/.exec(value);
  return match ? { source: match[1] as ReceiptRef["source"], id: Number(match[2]) } : null;
}

/** Dossiers du client (en ligne rattachés à son compte, dossiers d'agence à son adresse e-mail). */
async function clientRefs(db: Db, client: ClientIdentity): Promise<ReceiptRef[]> {
  const online = await db.select({ id: applications.id }).from(applications).where(and(eq(applications.candidateId, client.id), isNull(applications.deletedAt))).limit(20);
  const agency = await db.select({ id: agencyDossiers.id }).from(agencyDossiers).where(and(agencyEmailMatches(client.email), isNull(agencyDossiers.deletedAt))).limit(20);
  return [...online.map((row) => ({ source: "online" as const, id: row.id })), ...agency.map((row) => ({ source: "agency" as const, id: row.id }))];
}

async function requireOwnedRef(db: Db, client: ClientIdentity, id: string): Promise<ReceiptRef> {
  const ref = parseDossierId(id);
  const owned = ref ? (await clientRefs(db, client)).some((item) => item.source === ref.source && item.id === ref.id) : false;
  // Même réponse que le dossier existe ou non : aucun moyen de deviner les dossiers des autres.
  if (!ref || !owned) throw new TRPCError({ code: "NOT_FOUND", message: "Reçu introuvable." });
  return ref;
}

/** Dernière signature du reçu d'ouverture, valable seulement si elle porte sur le montant actuel du reçu. */
async function signedOpening(db: Db, ref: ReceiptRef, dossier: Awaited<ReturnType<typeof loadDossier>>) {
  const [approval] = await db.select().from(paymentReceiptApprovals)
    .where(and(eq(paymentReceiptApprovals.source, ref.source), eq(paymentReceiptApprovals.paymentId, ref.id), eq(paymentReceiptApprovals.candidateEmail, dossier.email)))
    .orderBy(desc(paymentReceiptApprovals.approvedAt)).limit(1);
  return approval && approval.amount === `${dossier.amount} ${dossier.currency}` ? approval : null;
}

export async function listClientReceipts(db: Db, client: ClientIdentity): Promise<ClientReceiptDossier[]> {
  const result: ClientReceiptDossier[] = [];
  for (const ref of await clientRefs(db, client)) {
    const dossier = await loadDossier(db, ref).catch(() => null);
    if (!dossier) continue;
    applyReceiptDraft(dossier, await readReceiptDraft(db, ref));
    const ledger = await readLedger(db, ref);
    const entries = ledger.entries.filter((entry) => !entry.voidedAt);
    const numbers = await findReceiptNumbers(db, [openingReceiptKey(ref), ...entries.filter((entry) => !entry.receiptNumber).map((entry) => entryReceiptKey(ref, entry.id))]);
    const receipts: ClientReceiptItem[] = [];
    // Le reçu d'ouverture n'est visible qu'une fois signé par l'agence : jamais un brouillon.
    if (dossier.paymentConfirmed && (await signedOpening(db, ref, dossier))) {
      receipts.push({ id: `open:${dossierId(ref)}`, kind: "opening", label: "Frais d'ouverture de dossier", amount: dossier.amount, currency: dossier.currency, at: dossier.paymentDate.toISOString(), receiptNumber: numbers.get(openingReceiptKey(ref)) ?? null, refundMention: refundMention({ refundPolicy: dossier.refundPolicy, refundPolicyNote: dossier.refundPolicyNote }) });
    }
    for (const entry of entries) {
      receipts.push({ id: `entry:${dossierId(ref)}:${entry.id}`, kind: entry.purpose ? "other" : "opening", label: entry.purpose?.trim() || "Versement complémentaire (frais d'ouverture)", amount: entry.amount, currency: entry.currency, at: new Date(entry.paymentDate).toISOString(), receiptNumber: entry.receiptNumber ?? numbers.get(entryReceiptKey(ref, entry.id)) ?? null, refundMention: refundMention(entry) });
    }
    if (receipts.length === 0) continue;
    receipts.sort((a, b) => (a.at < b.at ? 1 : -1));
    let balance: ClientBalance | null = null;
    try {
      const state = await loadLedgerState(db, ref);
      if (state.summary.status === "advance" && state.summary.balance > 0) {
        const due = balanceDueSentence({ dueDate: state.ledger.dueDate, balance: state.summary.balance, today: doualaToday() });
        balance = { amount: state.summary.balance, currency: state.summary.currency, sentence: ledgerSentence(state.summary), dueSentence: due || null, dueDate: due ? state.ledger.dueDate ?? null : null };
      }
    } catch {
      balance = null;
    }
    result.push({ id: dossierId(ref), dossierNumber: dossier.dossierNumber, destination: dossier.destination, receipts, balance });
  }
  return result;
}

export async function clientReceiptPdf(db: Db, client: ClientIdentity, receiptId: string): Promise<{ fileName: string; pdf: Buffer }> {
  const match = /^(open|entry):((?:online|agency):\d{1,9})(?::([A-Za-z0-9-]{1,64}))?$/.exec(receiptId);
  if (!match || (match[1] === "entry") !== Boolean(match[3])) throw new TRPCError({ code: "NOT_FOUND", message: "Reçu introuvable." });
  const ref = await requireOwnedRef(db, client, match[2]);
  if (match[1] === "entry") {
    const ledger = await readLedger(db, ref);
    if (!ledger.entries.some((entry) => entry.id === match[3] && !entry.voidedAt)) throw new TRPCError({ code: "NOT_FOUND", message: "Reçu introuvable." });
    return generateEntryReceiptPdf(db, ref, match[3], "", { asRecorded: true });
  }
  const dossier = await loadDossier(db, ref);
  applyReceiptDraft(dossier, await readReceiptDraft(db, ref));
  const approval = dossier.paymentConfirmed ? await signedOpening(db, ref, dossier) : null;
  if (!approval) throw new TRPCError({ code: "NOT_FOUND", message: "Reçu introuvable." });
  const verification = await tryIssueVerificationCode(db, { kind: "receipt", dossierNumber: dossier.dossierNumber, holderName: dossier.fullName, amount: dossier.amount, currency: dossier.currency, fingerprint: `${dossier.amount}|${dossier.currency}` });
  const pdf = await buildPaymentReceiptPdf({
    dossierNumber: dossier.dossierNumber, fullName: dossier.fullName, email: dossier.email, amount: dossier.amount, currency: dossier.currency,
    paymentDate: dossier.paymentDate, paymentMethod: dossier.paymentMethod, paymentReference: dossier.paymentReference,
    validatedBy: approval.signatureLabel.split("·").pop()?.trim() || "3M TRAVEL AGENCY",
    destination: dossier.destination, visaType: dossier.visaType,
    receiptApprovedAt: approval.approvedAt, receiptSignatureLabel: approval.signatureLabel, receiptSignatureHash: approval.signatureHash,
    paymentNature: dossier.paymentNature, balanceDue: dossier.balanceDue, refundMention: refundMention({ refundPolicy: dossier.refundPolicy, refundPolicyNote: dossier.refundPolicyNote }), verification,
    receiptNumber: await assignReceiptNumber(db, openingReceiptKey(ref)),
  });
  return { fileName: `Recu-${dossier.dossierNumber}.pdf`, pdf };
}

export async function clientStatementPdf(db: Db, client: ClientIdentity, dossier: string): Promise<{ fileName: string; pdf: Buffer }> {
  const ref = await requireOwnedRef(db, client, dossier);
  return generatePaymentStatementPdf(db, ref);
}
