/**
 * Application mobile 3M TRAVEL AGENCY : adresses de téléchargement affichées sur le site.
 *
 * INTERRUPTEUR UNIQUE : tant que les deux adresses sont vides, le site annonce « bientôt » sans lien cassé.
 * Le jour de la publication sur les magasins, coller ici les adresses publiques des fiches :
 *   ios     : https://apps.apple.com/fr/app/3m-travel-agency/id<identifiant>
 *   android : https://play.google.com/store/apps/details?id=com.mtravelagency.app
 * Un magasin sans adresse reste « bientôt » ; l'autre s'affiche déjà comme téléchargeable.
 */
export const MOBILE_APP_STORE_URLS: { ios: string; android: string } = {
  ios: "",
  android: "",
};

export type MobileAppStore = "ios" | "android";

/** Adresse publique d'un magasin, ou null si l'application n'y est pas encore publiée (ou si l'adresse n'est pas sûre). */
export function mobileAppStoreUrl(store: MobileAppStore, urls: { ios: string; android: string } = MOBILE_APP_STORE_URLS): string | null {
  const url = urls[store].trim();
  if (!url) return null;
  const allowedHost = store === "ios" ? "apps.apple.com" : "play.google.com";
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && parsed.hostname === allowedHost ? parsed.toString() : null;
  } catch {
    return null;
  }
}

/** Magasins à proposer selon l'appareil : un iPhone ne voit que l'App Store, un téléphone Android que Google Play. */
export function storesForDevice(userAgent: string): MobileAppStore[] {
  if (/iPhone|iPad|iPod/i.test(userAgent)) return ["ios"];
  if (/Android/i.test(userAgent)) return ["android"];
  return ["ios", "android"];
}
