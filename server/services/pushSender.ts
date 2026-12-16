/**
 * Envoi des notifications poussées : Android via Firebase Cloud Messaging (API HTTP v1), iOS directement via APNs
 * (clé .p8, HTTP/2). Aucune dépendance ajoutée : jetons JWT signés avec `node:crypto`.
 *
 * Désactivé tant que les clés ne sont pas configurées (variables d'environnement ci-dessous) : l'envoi ne fait alors rien,
 * ne bloque jamais l'action métier (changement d'étape) et ne lève jamais d'erreur.
 *   Android : FCM_SERVICE_ACCOUNT_JSON  (compte de service Firebase, JSON complet)
 *   iOS     : APNS_KEY_P8, APNS_KEY_ID, APNS_TEAM_ID, [APNS_BUNDLE_ID = com.mtravelagency.app], [APNS_SANDBOX = 1 pour les builds de développement]
 */
import { createSign, createPrivateKey, sign as cryptoSign } from "node:crypto";
import { connect } from "node:http2";
import { eq } from "drizzle-orm";
import { agencySettings } from "../../drizzle/schema";
import { parsePushDevices, pushDevicesKey, removePushDevice, sanitizePushPayload, type PushDevice, type PushPayload } from "../../shared/pushNotifications";
import type { getDb } from "../db";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;
type Env = Record<string, string | undefined>;

export const DEFAULT_APNS_BUNDLE_ID = "com.mtravelagency.app";

const b64url = (input: Buffer | string): string => Buffer.from(input).toString("base64url");

export function pushConfigured(env: Env = process.env): { android: boolean; ios: boolean } {
  return {
    android: Boolean(env.FCM_SERVICE_ACCOUNT_JSON),
    ios: Boolean(env.APNS_KEY_P8 && env.APNS_KEY_ID && env.APNS_TEAM_ID),
  };
}

// ─── Android : FCM HTTP v1 ──────────────────────────────────────────────────

type ServiceAccount = { project_id: string; client_email: string; private_key: string };

export function parseServiceAccount(raw: string | undefined): ServiceAccount | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (typeof parsed?.project_id !== "string" || typeof parsed?.client_email !== "string" || typeof parsed?.private_key !== "string") return null;
    return parsed as ServiceAccount;
  } catch {
    return null;
  }
}

/** Assertion JWT (RS256) échangée contre un jeton d'accès Google, valable 1 h. */
export function buildFcmAssertion(account: ServiceAccount, nowSeconds: number): string {
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64url(JSON.stringify({ iss: account.client_email, scope: "https://www.googleapis.com/auth/firebase.messaging", aud: "https://oauth2.googleapis.com/token", iat: nowSeconds, exp: nowSeconds + 3600 }));
  const signature = createSign("RSA-SHA256").update(`${header}.${claims}`).sign(account.private_key);
  return `${header}.${claims}.${b64url(signature)}`;
}

export function buildFcmMessage(token: string, payload: PushPayload) {
  const message = sanitizePushPayload(payload);
  return {
    message: {
      token,
      notification: { title: message.title, body: message.body },
      data: { path: message.path },
      android: { priority: "HIGH" },
    },
  };
}

let cachedAccessToken: { value: string; expiresAt: number } | null = null;

async function fcmAccessToken(account: ServiceAccount, now = Date.now()): Promise<string | null> {
  if (cachedAccessToken && cachedAccessToken.expiresAt > now + 60_000) return cachedAccessToken.value;
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: buildFcmAssertion(account, Math.floor(now / 1000)) }),
  });
  if (!response.ok) return null;
  const json = (await response.json()) as { access_token?: string; expires_in?: number };
  if (!json.access_token) return null;
  cachedAccessToken = { value: json.access_token, expiresAt: now + (json.expires_in ?? 3600) * 1000 };
  return json.access_token;
}

type SendOutcome = "sent" | "invalid_token" | "failed";

async function sendAndroid(device: PushDevice, payload: PushPayload, env: Env): Promise<SendOutcome> {
  const account = parseServiceAccount(env.FCM_SERVICE_ACCOUNT_JSON);
  if (!account) return "failed";
  const accessToken = await fcmAccessToken(account);
  if (!accessToken) return "failed";
  const response = await fetch(`https://fcm.googleapis.com/v1/projects/${account.project_id}/messages:send`, {
    method: "POST",
    headers: { authorization: `Bearer ${accessToken}`, "content-type": "application/json" },
    body: JSON.stringify(buildFcmMessage(device.token, payload)),
  });
  if (response.ok) return "sent";
  const text = await response.text().catch(() => "");
  return response.status === 404 || /UNREGISTERED|INVALID_ARGUMENT/.test(text) ? "invalid_token" : "failed";
}

// ─── iOS : APNs HTTP/2 ──────────────────────────────────────────────────────

/** Jeton d'authentification APNs (ES256, format brut r‖s), à renouveler au plus toutes les heures. */
export function buildApnsJwt(env: Env, nowSeconds: number): string {
  const header = b64url(JSON.stringify({ alg: "ES256", kid: env.APNS_KEY_ID }));
  const claims = b64url(JSON.stringify({ iss: env.APNS_TEAM_ID, iat: nowSeconds }));
  const key = createPrivateKey((env.APNS_KEY_P8 ?? "").replace(/\\n/g, "\n"));
  const signature = cryptoSign("sha256", Buffer.from(`${header}.${claims}`), { key, dsaEncoding: "ieee-p1363" });
  return `${header}.${claims}.${b64url(signature)}`;
}

export function buildApnsBody(payload: PushPayload) {
  const message = sanitizePushPayload(payload);
  return { aps: { alert: { title: message.title, body: message.body }, sound: "default" }, path: message.path };
}

function sendIos(device: PushDevice, payload: PushPayload, env: Env): Promise<SendOutcome> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (outcome: SendOutcome, client?: ReturnType<typeof connect>) => {
      if (settled) return;
      settled = true;
      client?.close();
      resolve(outcome);
    };
    try {
      const host = env.APNS_SANDBOX === "1" ? "https://api.sandbox.push.apple.com" : "https://api.push.apple.com";
      const client = connect(host);
      client.on("error", () => finish("failed", client));
      client.setTimeout(10_000, () => finish("failed", client));
      const request = client.request({
        ":method": "POST",
        ":path": `/3/device/${device.token}`,
        authorization: `bearer ${buildApnsJwt(env, Math.floor(Date.now() / 1000))}`,
        "apns-topic": env.APNS_BUNDLE_ID || DEFAULT_APNS_BUNDLE_ID,
        "apns-push-type": "alert",
        "apns-priority": "10",
      });
      let status = 0;
      let body = "";
      request.on("response", (headers) => { status = Number(headers[":status"]); });
      request.setEncoding("utf8");
      request.on("data", (chunk) => { body += chunk; });
      request.on("end", () => finish(status === 200 ? "sent" : status === 410 || /BadDeviceToken|Unregistered/.test(body) ? "invalid_token" : "failed", client));
      request.on("error", () => finish("failed", client));
      request.end(JSON.stringify(buildApnsBody(payload)));
    } catch {
      finish("failed");
    }
  });
}

// ─── Envoi à un candidat ────────────────────────────────────────────────────

/**
 * Envoie une alerte à tous les appareils enregistrés du candidat et retire ceux que le système a invalidés (application
 * désinstallée). Ne lève jamais d'erreur : une alerte qui ne part pas ne doit pas empêcher le changement d'étape.
 */
export async function sendPushToCandidate(db: Db, candidateId: number, payload: PushPayload, env: Env = process.env): Promise<{ sent: number; removed: number }> {
  const result = { sent: 0, removed: 0 };
  try {
    const configured = pushConfigured(env);
    if (!configured.android && !configured.ios) return result;
    const key = pushDevicesKey(candidateId);
    const [row] = await db.select({ id: agencySettings.id, settingValue: agencySettings.settingValue }).from(agencySettings).where(eq(agencySettings.settingKey, key)).limit(1);
    let devices = parsePushDevices(row?.settingValue);
    if (!row || devices.length === 0) return result;
    const stale: string[] = [];
    for (const device of devices) {
      if ((device.platform === "android" && !configured.android) || (device.platform === "ios" && !configured.ios)) continue;
      const outcome = device.platform === "android" ? await sendAndroid(device, payload, env) : await sendIos(device, payload, env);
      if (outcome === "sent") result.sent += 1;
      if (outcome === "invalid_token") stale.push(device.token);
    }
    if (stale.length > 0) {
      for (const token of stale) devices = removePushDevice(devices, token);
      result.removed = stale.length;
      await db.update(agencySettings).set({ settingValue: JSON.stringify(devices) }).where(eq(agencySettings.id, row.id));
    }
  } catch (error) {
    console.error("[Push] envoi impossible", error instanceof Error ? error.message : error);
  }
  return result;
}
