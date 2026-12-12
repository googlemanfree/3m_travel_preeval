/**
 * Compte l'ouverture d'une fiche pays (tableau admin « Conversions par pays ») : un seul envoi par navigateur, par pays et par
 * jour, sans cookie ni identifiant. Ne bloque jamais la page : en cas d'échec, rien n'est réessayé.
 */
const STORAGE_PREFIX = "3m-country-visit:";

export function trackCountryVisit(country: string | null | undefined, now: Date = new Date()): boolean {
  if (typeof window === "undefined" || !country) return false;
  const day = now.toISOString().slice(0, 10);
  const key = `${STORAGE_PREFIX}${country.toLowerCase()}`;
  try {
    if (window.localStorage.getItem(key) === day) return false;
    window.localStorage.setItem(key, day);
  } catch {
    // stockage indisponible (navigation privée stricte) : on compte quand même, une fois par chargement
  }
  const body = JSON.stringify({ country });
  try {
    if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function" && navigator.sendBeacon("/api/track/country-visit", body)) return true;
    void fetch("/api/track/country-visit", { method: "POST", body, headers: { "Content-Type": "text/plain" }, keepalive: true }).catch(() => undefined);
    return true;
  } catch {
    return false;
  }
}
