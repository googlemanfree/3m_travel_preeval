/**
 * Vérification publique d'authenticité des reçus et protocoles : chaque document émis porte un code (et un QR code) qui renvoie vers
 * une page publique « Vérifier un document ». La page confirme qu'un document de ce type a bien été émis par l'agence et à quelle
 * date — sans révéler de coordonnées : nom masqué, numéro de dossier masqué, aucun e-mail ni téléphone.
 */

export type VerifiableKind = "receipt" | "receipt_complement" | "protocol" | "protocol_signed" | "bilan";

export const VERIFIABLE_LABELS: Record<VerifiableKind, string> = {
  receipt: "Reçu de confirmation de paiement",
  receipt_complement: "Reçu complémentaire",
  protocol: "Protocole d'accord N°01",
  protocol_signed: "Protocole d'accord N°01 — exemplaire signé",
  bilan: "Bilan d'évaluation préliminaire",
};

/** Alphabet sans caractères ambigus (ni 0/O, ni 1/I/L). */
export const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const CODE_PATTERN = /^3MV-[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$/;

export function normalizeVerificationCode(value: string): string {
  return value.trim().toUpperCase().replace(/[\s_]+/g, "-").replace(/^(?!3MV-)([A-Z0-9]{4})-?([A-Z0-9]{4})$/, "3MV-$1-$2");
}

export function isVerificationCode(value: string): boolean {
  return CODE_PATTERN.test(normalizeVerificationCode(value));
}

/** « Aïcha Test » → « A*** T*** » : assez pour reconnaître son propre document, pas pour identifier quelqu'un d'autre. */
export function maskName(fullName: string): string {
  return fullName
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => `${Array.from(part)[0]}${"*".repeat(Math.min(Math.max(Array.from(part).length - 1, 1), 3))}`)
    .join(" ");
}

/** « 3M-2026-00042 » → « 3M-2026-•••42 ». */
export function maskDossierNumber(dossierNumber: string): string {
  const value = dossierNumber.trim();
  if (value.length <= 5) return "•••";
  return `${value.slice(0, Math.max(value.length - 5, 3))}•••${value.slice(-2)}`;
}

export type VerificationRecord = {
  code: string;
  kind: VerifiableKind;
  dossierNumber: string;
  holderName: string;
  issuedAt: string;
  /** Montant, pour les reçus uniquement. */
  amount?: number;
  currency?: string;
  revokedAt?: string | null;
};

export type VerificationView =
  | { valid: false; reason: "invalid_format" | "not_found" }
  | { valid: true; revoked: boolean; kindLabel: string; issuedAt: string; holder: string; dossier: string; amount: { value: number; currency: string } | null };

export function verificationView(record: VerificationRecord): Extract<VerificationView, { valid: true }> {
  const isReceipt = record.kind === "receipt" || record.kind === "receipt_complement";
  return {
    valid: true,
    revoked: Boolean(record.revokedAt),
    kindLabel: VERIFIABLE_LABELS[record.kind],
    issuedAt: record.issuedAt,
    holder: maskName(record.holderName),
    dossier: maskDossierNumber(record.dossierNumber),
    amount: isReceipt && record.amount ? { value: record.amount, currency: record.currency || "XAF" } : null,
  };
}

export const verificationUrl = (siteUrl: string, code: string): string => `${siteUrl.replace(/\/+$/, "")}/verifier-document?code=${encodeURIComponent(code)}`;
