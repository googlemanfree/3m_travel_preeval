/**
 * Application mobile 3M TRAVEL AGENCY : adresses de téléchargement affichées sur le site.
 *
 * INTERRUPTEUR UNIQUE : tant qu'une adresse est vide, le site n'affiche pas de bouton de magasin.
 * Le jour de la publication sur les magasins, coller ici les adresses publiques des fiches :
 *   ios     : https://apps.apple.com/fr/app/3m-travel-agency/id<identifiant>
 *   android : https://play.google.com/store/apps/details?id=com.mtravelagency.app
 * En attendant, l'iPhone peut ajouter le site à l'écran d'accueil et Android peut installer l'APK de test.
 */
export const MOBILE_APP_STORE_URLS: { ios: string; android: string } = {
  ios: "",
  android: "",
};

/**
 * Téléchargement direct de l'application Android (APK), proposé aux visiteurs sur téléphone Android tant que la fiche Google
 * Play n'est pas publiée. C'est une version de test : à mettre à jour avec `node scripts/update-android-apk.mjs <apk>`, qui
 * recopie le fichier dans client/public/telechargements/ et recalcule `sha256` et `sizeMb`.
 */
export const ANDROID_APK: { path: string; version: string; sizeMb: number; sha256: string } = {
  path: "/telechargements/3m-travel-agency-android.apk",
  version: "1.0",
  sizeMb: 10.6,
  sha256: "ade3e1e7cf20a24488eedad56ba8e0767ff84deabada22852cfe7a682a7e326b",
};

/**
 * Lien public TestFlight (test de l'application iPhone avant l'App Store). À renseigner après le premier envoi réussi de
 * `mobile-release` en `ios` : App Store Connect, TestFlight, groupe de testeurs externes, « Lien public », puis coller
 * `https://testflight.apple.com/join/<code>` ici. Vide : le site propose seulement l'ajout à l'écran d'accueil.
 */
export const TESTFLIGHT_URL = "";

/** Lien TestFlight valide (https, testflight.apple.com, /join/<code>) ou null. */
export function testflightUrl(url: string = TESTFLIGHT_URL): string | null {
  const value = url.trim();
  if (!value) return null;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" && parsed.hostname === "testflight.apple.com" && /^\/join\/[A-Za-z0-9_-]+$/.test(parsed.pathname)
      ? parsed.toString()
      : null;
  } catch {
    return null;
  }
}

/** iPhone, iPad ou iPod. Un iPad qui se présente comme un Mac reçoit la version ordinateur. */
export const isIosDevice = (userAgent: string): boolean => /iPhone|iPad|iPod/i.test(userAgent);

/** Sur iOS, seul Safari propose « Sur l'écran d'accueil » partout ; les autres navigateurs demandent d'ouvrir Safari. */
export const isIosNonSafari = (userAgent: string): boolean => /CriOS|FxiOS|EdgiOS|OPiOS|GSA\//i.test(userAgent);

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
