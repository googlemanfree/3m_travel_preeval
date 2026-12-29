/** Filtres des résultats de vols : appliqués aux vols déjà relevés, sans nouvelle recherche payante chez le fournisseur. */
export type FilterableFlight = {
  airline?: { code?: string; name?: string; logo?: string; alliance?: string } | null;
  departureTime: string;
  durationMinutes: number;
  stops: number;
  totalPrice: number;
};

export const DEPARTURE_SLOTS = [
  { id: "night", label: "Nuit", hours: "0 h à 6 h", from: 0, to: 6 },
  { id: "morning", label: "Matin", hours: "6 h à 12 h", from: 6, to: 12 },
  { id: "afternoon", label: "Après-midi", hours: "12 h à 18 h", from: 12, to: 18 },
  { id: "evening", label: "Soir", hours: "18 h à minuit", from: 18, to: 24 },
] as const;
export type DepartureSlot = (typeof DEPARTURE_SLOTS)[number]["id"];

export const STOP_LABELS: Record<number, string> = { 0: "Direct uniquement", 1: "1 escale max", 2: "2 escales max" };

/** Créneau de départ (heure locale) ; null si l'horaire est absent : le vol n'est alors jamais rangé au hasard. */
export function slotOf(departureTime: string | null | undefined): DepartureSlot | null {
  const match = /^(\d{1,2}):\d{2}/.exec((departureTime ?? "").trim());
  const hour = match ? Number(match[1]) : NaN;
  return DEPARTURE_SLOTS.find((slot) => hour >= slot.from && hour < slot.to)?.id ?? null;
}

/** Compagnies de la recherche, avec leur tarif relevé le plus bas et le nombre de vols, de la moins chère à la plus chère. */
export function airlineOptions<T extends FilterableFlight>(flights: T[]): Array<{ code: string; name: string; logo: string; lowest: number | null; count: number }> {
  const byCode = new Map<string, { code: string; name: string; logo: string; lowest: number | null; count: number }>();
  for (const flight of flights) {
    const code = flight.airline?.code;
    if (!code) continue;
    const price = Number.isFinite(flight.totalPrice) && flight.totalPrice > 0 ? flight.totalPrice : null;
    const entry = byCode.get(code) ?? { code, name: flight.airline?.name ?? code, logo: flight.airline?.logo ?? "", lowest: null, count: 0 };
    entry.count += 1;
    if (price !== null && (entry.lowest === null || price < entry.lowest)) entry.lowest = price;
    byCode.set(code, entry);
  }
  return Array.from(byCode.values()).sort((a, b) => (a.lowest ?? Infinity) - (b.lowest ?? Infinity) || a.name.localeCompare(b.name));
}

/** Bornes du curseur de durée, en heures entières ; null quand tous les vols durent à peu près autant (rien à filtrer). */
export function durationBounds(flights: Array<Pick<FilterableFlight, "durationMinutes">>): { min: number; max: number } | null {
  const minutes = flights.map((flight) => flight.durationMinutes).filter((value) => Number.isFinite(value) && value > 0);
  if (minutes.length < 2) return null;
  const min = Math.ceil(Math.min(...minutes) / 60);
  const max = Math.ceil(Math.max(...minutes) / 60);
  return max > min ? { min, max } : null;
}

export function matchesTimeFilters(flight: FilterableFlight, filters: { slots: readonly DepartureSlot[]; maxHours: number | null }): boolean {
  const slot = slotOf(flight.departureTime);
  if (filters.slots.length > 0 && (slot === null || !filters.slots.includes(slot))) return false;
  return filters.maxHours === null || (flight.durationMinutes > 0 && flight.durationMinutes <= filters.maxHours * 60);
}

/** Nombre de voyageurs lu dans l'adresse de la page, ramené aux limites du sélecteur. */
export function passengerParam(value: string | null, min: number, max: number): number {
  const parsed = Number.parseInt(value ?? "", 10);
  return Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : min;
}

/** Règles communes aux compagnies : neuf voyageurs au plus par demande, un bébé sur les genoux par adulte. */
export const MAX_TRAVELERS = 9;
export function clampPassengers<T extends { adults: number; children: number; infants: number }>(value: T): T {
  const adults = Math.min(MAX_TRAVELERS, Math.max(1, value.adults));
  const children = Math.min(MAX_TRAVELERS - adults, Math.max(0, value.children));
  const infants = Math.min(adults, 4, MAX_TRAVELERS - adults - children, Math.max(0, value.infants));
  return { ...value, adults, children, infants };
}
