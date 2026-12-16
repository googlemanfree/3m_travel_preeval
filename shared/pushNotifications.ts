/**
 * Notifications poussées de l'application mobile (iOS + Android) : appareils enregistrés par candidat.
 * Stockés dans `agency_settings` (même patron que les demandes de suppression : une clé par candidat, une valeur JSON,
 * aucune migration de base). Un appareil n'est enregistré que si le candidat a accepté les notifications dans le système
 * (consentement explicite du téléphone) après avoir appuyé sur « Activer les alertes ».
 */

export type PushPlatform = "ios" | "android";

export type PushDevice = {
  token: string;
  platform: PushPlatform;
  appVersion?: string;
  registeredAt: string;
  lastSeenAt: string;
};

/** Un candidat peut avoir un téléphone et une tablette, pas plus : les plus anciens sont remplacés. */
export const PUSH_MAX_DEVICES_PER_CANDIDATE = 5;
export const PUSH_TOKEN_MIN_LENGTH = 20;
export const PUSH_TOKEN_MAX_LENGTH = 4096;

export const pushDevicesKey = (candidateId: number): string => `push_devices:${candidateId}`;

export function parsePushDevices(raw: string | null | undefined): PushDevice[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (device): device is PushDevice =>
        Boolean(device) &&
        typeof device.token === "string" &&
        device.token.length >= PUSH_TOKEN_MIN_LENGTH &&
        (device.platform === "ios" || device.platform === "android"),
    );
  } catch {
    return [];
  }
}

/** Ajoute ou rafraîchit un appareil (même jeton = même appareil), les plus récents d'abord, plafonné. */
export function upsertPushDevice(devices: PushDevice[], incoming: { token: string; platform: PushPlatform; appVersion?: string }, now: Date = new Date()): PushDevice[] {
  const iso = now.toISOString();
  const existing = devices.find((device) => device.token === incoming.token);
  const next: PushDevice = {
    token: incoming.token,
    platform: incoming.platform,
    appVersion: incoming.appVersion?.slice(0, 20),
    registeredAt: existing?.registeredAt ?? iso,
    lastSeenAt: iso,
  };
  return [next, ...devices.filter((device) => device.token !== incoming.token)].slice(0, PUSH_MAX_DEVICES_PER_CANDIDATE);
}

export const removePushDevice = (devices: PushDevice[], token: string): PushDevice[] => devices.filter((device) => device.token !== token);

/** Charge utile envoyée au téléphone : texte court, et un chemin interne du site à ouvrir au toucher (jamais une adresse externe). */
export type PushPayload = { title: string; body: string; path: string };

export function sanitizePushPayload(payload: PushPayload): PushPayload {
  const path = payload.path.startsWith("/") && !payload.path.startsWith("//") ? payload.path.slice(0, 300) : "/mon-espace";
  return { title: payload.title.trim().slice(0, 60), body: payload.body.trim().slice(0, 240), path };
}
