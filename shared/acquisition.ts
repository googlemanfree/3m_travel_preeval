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
