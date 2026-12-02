import { acquisitionFromReferrer, parseAcquisition, type Acquisition } from "@shared/acquisition";

const KEY = "3m_acquisition_v1";

/** Mémorise le canal de la première visite (premier contact gagnant) pour le rattacher à l'inscription, même plusieurs pages plus tard. */
export function captureAcquisition(): void {
  try {
    // Priorité à l'adresse du lien (campagne, utm…) ; sinon seulement le site d'origine, jamais une supposition.
    const found = parseAcquisition(window.location.search) ?? acquisitionFromReferrer(document.referrer, window.location.hostname);
    if (!found) return;
    if (window.localStorage.getItem(KEY)) return;
    window.localStorage.setItem(KEY, JSON.stringify({ ...found, at: Date.now() }));
  } catch {
    /* stockage indisponible : l'inscription fonctionne sans */
  }
}

export function readAcquisition(): Acquisition | undefined {
  try {
    const fromUrl = parseAcquisition(window.location.search);
    if (fromUrl) return fromUrl;
    const stored = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as (Acquisition & { at?: number }) | null;
    if (!stored || Date.now() - (stored.at ?? 0) > 60 * 86_400_000) return undefined;
    return { source: stored.source, campaign: stored.campaign };
  } catch {
    return undefined;
  }
}
