/** Canal d'arrivée d'un candidat (première visite) : lu dans l'adresse du lien, jamais deviné au-delà de ce qu'elle indique. */

export type AcquisitionSource = "facebook" | "whatsapp" | "direct" | "other";
export type Acquisition = { source: AcquisitionSource; campaign?: string };

const FACEBOOK = new Set(["facebook", "fb", "meta", "instagram", "ig"]);
const WHATSAPP = new Set(["whatsapp", "wa"]);

export function parseAcquisition(search: string): Acquisition | null {
  const params = new URLSearchParams(search.startsWith("?") ? search : `?${search}`);
  const raw = (params.get("source") ?? params.get("utm_source") ?? params.get("ref") ?? "").trim().toLowerCase();
  const campaign = (params.get("campaign") ?? params.get("campagne") ?? params.get("utm_campaign") ?? "").trim().slice(0, 160) || undefined;
  // Les liens internes (?source=client-space) ne sont pas un canal d'acquisition.
  if (raw === "client-space") return null;
  let source: AcquisitionSource | null = null;
  if (FACEBOOK.has(raw)) source = "facebook";
  else if (WHATSAPP.has(raw)) source = "whatsapp";
  else if (raw) source = "other";
  else if (params.get("fbclid")) source = "facebook";
  return source ? { source, campaign } : null;
}

const FACEBOOK_HOSTS = ["facebook.com", "fb.com", "fb.me", "instagram.com", "messenger.com", "l.facebook.com", "lm.facebook.com"];
const WHATSAPP_HOSTS = ["wa.me", "whatsapp.com", "api.whatsapp.com", "web.whatsapp.com"];
const SEARCH_HOSTS: Array<[RegExp, string]> = [
  [/(^|\.)google\.[a-z.]+$/, "google"], [/(^|\.)bing\.com$/, "bing"], [/(^|\.)duckduckgo\.com$/, "duckduckgo"], [/(^|\.)yahoo\.com$/, "yahoo"], [/(^|\.)ecosia\.org$/, "ecosia"], [/(^|\.)qwant\.com$/, "qwant"],
];

const hostMatches = (host: string, list: string[]) => list.some((entry) => host === entry || host.endsWith(`.${entry}`));

/**
 * Canal déduit du site d'origine (document.referrer), SEULEMENT quand le lien ne porte aucun paramètre d'acquisition.
 * Rien n'est deviné : sans site d'origine, ou avec le site de l'agence lui-même, aucun canal n'est donné (le candidat reste « direct »).
 * Seul le nom du site est conservé (jamais l'adresse complète, qui peut contenir des données personnelles).
 */
export function acquisitionFromReferrer(referrer: string | null | undefined, ownHost?: string | null): Acquisition | null {
  const raw = (referrer ?? "").trim();
  if (!raw) return null;
  let host = "";
  try { host = new URL(raw).hostname.toLowerCase().replace(/^www\./, ""); } catch { return null; }
  if (!host) return null;
  const own = (ownHost ?? "").toLowerCase().replace(/^www\./, "");
  if (own && (host === own || host.endsWith(`.${own}`))) return null;
  if (hostMatches(host, FACEBOOK_HOSTS)) return { source: "facebook", campaign: `site:${host}` };
  if (hostMatches(host, WHATSAPP_HOSTS)) return { source: "whatsapp", campaign: `site:${host}` };
  const search = SEARCH_HOSTS.find(([pattern]) => pattern.test(host));
  if (search) return { source: "other", campaign: `recherche:${search[1]}` };
  return { source: "other", campaign: `site:${host}`.slice(0, 160) };
}
