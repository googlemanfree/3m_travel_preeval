/**
 * Connexion par code à 6 chiffres (e-mail ou WhatsApp), sans mot de passe.
 * Le code n'est jamais stocké en clair (HMAC), vaut 10 minutes, est à usage unique et s'invalide après 5 essais faux.
 * Stockage dans agency_settings (« candidate_login_code:<id> »), sans migration.
 */
import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import type { getDb } from "../db";
import { readDraftSetting, writeDraftSetting } from "./documentDrafts";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

export const LOGIN_CODE_TTL_MS = 10 * 60_000;
export const LOGIN_CODE_MAX_ATTEMPTS = 5;
export const LOGIN_CODE_RESEND_GAP_MS = 60_000;

export type LoginCodeChannel = "email" | "whatsapp";
type LoginCodeState = { hash: string; issuedAt: string; expiresAt: string; attempts: number; channel: LoginCodeChannel };

const key = (candidateId: number) => `candidate_login_code:${candidateId}`;
const secret = () => process.env.JWT_SECRET || "login-code-dev-secret";

export const hashLoginCode = (candidateId: number, code: string) => createHmac("sha256", secret()).update(`${candidateId}:${code}`).digest("hex");

async function readState(db: Db, candidateId: number): Promise<LoginCodeState | null> {
  const raw = await readDraftSetting(db, key(candidateId));
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<LoginCodeState>;
    return value.hash && value.expiresAt && value.issuedAt ? { hash: value.hash, issuedAt: value.issuedAt, expiresAt: value.expiresAt, attempts: Number(value.attempts) || 0, channel: value.channel === "whatsapp" ? "whatsapp" : "email" } : null;
  } catch {
    return null;
  }
}

/** Émet un code, sauf si un code vient d'être émis (un renvoi trop rapide ne change rien et n'envoie rien). */
export async function issueLoginCode(db: Db, candidateId: number, channel: LoginCodeChannel, now: Date = new Date()): Promise<{ code: string } | { skipped: true }> {
  const previous = await readState(db, candidateId);
  if (previous && now.getTime() - new Date(previous.issuedAt).getTime() < LOGIN_CODE_RESEND_GAP_MS && new Date(previous.expiresAt).getTime() > now.getTime()) return { skipped: true };
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const state: LoginCodeState = { hash: hashLoginCode(candidateId, code), issuedAt: now.toISOString(), expiresAt: new Date(now.getTime() + LOGIN_CODE_TTL_MS).toISOString(), attempts: 0, channel };
  await writeDraftSetting(db, key(candidateId), JSON.stringify(state));
  return { code };
}

export type LoginCodeCheck = { ok: true } | { ok: false; reason: "none" | "expired" | "locked" | "wrong" };

export async function checkLoginCode(db: Db, candidateId: number, code: string, now: Date = new Date()): Promise<LoginCodeCheck> {
  const state = await readState(db, candidateId);
  if (!state) return { ok: false, reason: "none" };
  if (new Date(state.expiresAt).getTime() < now.getTime()) { await writeDraftSetting(db, key(candidateId), ""); return { ok: false, reason: "expired" }; }
  if (state.attempts >= LOGIN_CODE_MAX_ATTEMPTS) { await writeDraftSetting(db, key(candidateId), ""); return { ok: false, reason: "locked" }; }
  const expected = Buffer.from(state.hash, "hex");
  const given = Buffer.from(hashLoginCode(candidateId, code), "hex");
  if (expected.length === given.length && timingSafeEqual(expected, given)) {
    await writeDraftSetting(db, key(candidateId), "");
    return { ok: true };
  }
  await writeDraftSetting(db, key(candidateId), JSON.stringify({ ...state, attempts: state.attempts + 1 }));
  return { ok: false, reason: state.attempts + 1 >= LOGIN_CODE_MAX_ATTEMPTS ? "locked" : "wrong" };
}
