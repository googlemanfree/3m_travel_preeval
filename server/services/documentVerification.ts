import crypto from "node:crypto";
import QRCode from "qrcode";
import { eq } from "drizzle-orm";
import { agencySettings } from "../../drizzle/schema";
import {
  CODE_ALPHABET,
  isVerificationCode,
  normalizeVerificationCode,
  verificationUrl,
  verificationView,
  type VerifiableKind,
  type VerificationRecord,
  type VerificationView,
} from "../../shared/documentVerification";
import type { getDb } from "../db";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

const KEY_PREFIX = "doc_verify:";
const siteUrl = () => (process.env.SITE_URL || process.env.VITE_SITE_URL || "https://www.3mtravelagency.com").replace(/\/+$/, "");

function randomCode(): string {
  const pick = () => Array.from({ length: 4 }, () => CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)]).join("");
  return `3MV-${pick()}-${pick()}`;
}

export type IssuedVerification = { code: string; url: string; qrDataUri: string };

/** Émet un code de vérification pour un document (un code par émission : un renvoi du même document crée un nouveau code). */
export async function issueVerificationCode(
  db: Db,
  input: { kind: VerifiableKind; dossierNumber: string; holderName: string; amount?: number; currency?: string; issuedAt?: Date },
): Promise<IssuedVerification> {
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const code = randomCode();
    const [existing] = await db.select({ id: agencySettings.id }).from(agencySettings).where(eq(agencySettings.settingKey, `${KEY_PREFIX}${code}`)).limit(1);
    if (existing) continue;
    const record: VerificationRecord = {
      code, kind: input.kind, dossierNumber: input.dossierNumber, holderName: input.holderName,
      issuedAt: (input.issuedAt ?? new Date()).toISOString(), amount: input.amount, currency: input.currency, revokedAt: null,
    };
    await db.insert(agencySettings).values({ settingKey: `${KEY_PREFIX}${code}`, settingValue: JSON.stringify(record) });
    const url = verificationUrl(siteUrl(), code);
    return { code, url, qrDataUri: await QRCode.toDataURL(url, { margin: 1, width: 240, errorCorrectionLevel: "M" }) };
  }
  throw new Error("Impossible de générer un code de vérification unique.");
}

/**
 * Code de vérification d'un document, réutilisé tant que le document reste le même (même dossier, même type, même empreinte :
 * montant pour un reçu). Ainsi le PDF téléchargé, imprimé, envoyé par e-mail ou renvoyé porte TOUJOURS le même code, et la page publique
 * ne s'encombre pas d'un code par ouverture.
 */
export async function ensureVerificationCode(db: Db, input: Parameters<typeof issueVerificationCode>[1] & { fingerprint?: string }): Promise<IssuedVerification> {
  const refKey = `doc_verify_ref:${crypto.createHash("sha1").update(`${input.kind}|${input.dossierNumber}|${input.fingerprint ?? ""}`).digest("hex")}`;
  const [existing] = await db.select({ value: agencySettings.settingValue }).from(agencySettings).where(eq(agencySettings.settingKey, refKey)).limit(1);
  if (existing?.value && isVerificationCode(existing.value)) {
    const url = verificationUrl(siteUrl(), existing.value);
    return { code: existing.value, url, qrDataUri: await QRCode.toDataURL(url, { margin: 1, width: 240, errorCorrectionLevel: "M" }) };
  }
  const issued = await issueVerificationCode(db, input);
  await db.insert(agencySettings).values({ settingKey: refKey, settingValue: issued.code }).catch(() => undefined);
  return issued;
}

/** Émission tolérante : une panne de ce service ne doit jamais empêcher l'envoi du reçu (le document part alors sans QR code, et l'erreur est journalisée). */
export async function tryIssueVerificationCode(db: Db, input: Parameters<typeof issueVerificationCode>[1] & { fingerprint?: string }): Promise<IssuedVerification | null> {
  try {
    return await ensureVerificationCode(db, input);
  } catch (error) {
    console.error("[documentVerification] code non émis : le document part SANS QR code —", error instanceof Error ? error.message : error);
    return null;
  }
}

export async function lookupVerification(db: Db, rawCode: string): Promise<VerificationView> {
  const code = normalizeVerificationCode(rawCode);
  if (!isVerificationCode(code)) return { valid: false, reason: "invalid_format" };
  const [row] = await db.select({ value: agencySettings.settingValue }).from(agencySettings).where(eq(agencySettings.settingKey, `${KEY_PREFIX}${code}`)).limit(1);
  if (!row?.value) return { valid: false, reason: "not_found" };
  try {
    return verificationView(JSON.parse(row.value) as VerificationRecord);
  } catch {
    return { valid: false, reason: "not_found" };
  }
}
