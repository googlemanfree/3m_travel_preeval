/** Lecture des tarifs relevés d'une recherche : uniquement des comparaisons entre les vols affichés, jamais un prix estimé. */
export type FareCandidate = { id: string; totalPrice: number; durationMinutes: number; stops: number };

export type FareView = "cheapest" | "fastest" | "direct";
export type FareHighlight<T extends FareCandidate> = { view: FareView; flight: T };

const lowest = <T extends FareCandidate>(flights: T[], key: (flight: T) => number, tie: (flight: T) => number): T | null =>
  flights.reduce<T | null>((best, flight) => (!best || key(flight) < key(best) || (key(flight) === key(best) && tie(flight) < tie(best)) ? flight : best), null);

/**
 * Trois repères au plus : le tarif le plus bas, le trajet le plus court et le vol direct le moins cher. Un vol qui cumule
 * deux repères n'apparaît qu'une fois, et un seul vol ne se compare à rien.
 */
export function fareHighlights<T extends FareCandidate>(flights: T[]): FareHighlight<T>[] {
  const priced = flights.filter((flight) => Number.isFinite(flight.totalPrice) && flight.totalPrice > 0);
  if (priced.length < 2) return [];
  const timed = priced.filter((flight) => flight.durationMinutes > 0);
  const candidates: Array<[FareView, T | null]> = [
    ["cheapest", lowest(priced, (flight) => flight.totalPrice, (flight) => flight.durationMinutes)],
    ["fastest", lowest(timed, (flight) => flight.durationMinutes, (flight) => flight.totalPrice)],
    ["direct", lowest(priced.filter((flight) => flight.stops === 0), (flight) => flight.totalPrice, (flight) => flight.durationMinutes)],
  ];
  const seen = new Set<string>();
  return candidates.flatMap(([view, flight]) => {
    if (!flight || seen.has(flight.id)) return [];
    seen.add(flight.id);
    return [{ view, flight }];
  });
}

/** Moyenne par voyageur payant (adultes et enfants) ; null pour un voyageur seul. */
export function averagePerTraveler(totalPrice: number, travelers: number): number | null {
  return travelers > 1 && Number.isFinite(totalPrice) ? Math.round(totalPrice / travelers) : null;
}
