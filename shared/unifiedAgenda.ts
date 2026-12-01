/**
 * Agenda unifié de l'équipe : séjours confirmés, départs de vol, rendez-vous de consultation et passeports qui expirent,
 * sur une même fenêtre de dates. Lecture seule. Fonctions pures : la lecture en base est dans services/unifiedAgenda.ts.
 */
export const AGENDA_KINDS = ["stay", "flight", "appointment", "passport"] as const;
export type AgendaKind = (typeof AGENDA_KINDS)[number];

export const AGENDA_KIND_LABEL: Record<AgendaKind, string> = {
  stay: "Séjour confirmé",
  flight: "Départ de vol",
  appointment: "Rendez-vous",
  passport: "Passeport à renouveler",
};

export type AgendaEvent = {
  id: string;
  kind: AgendaKind;
  /** ISO 8601 (jour seul ou date et heure). */
  at: string;
  /** Vrai si l'heure est connue ; sinon on n'affiche que le jour. */
  hasTime: boolean;
  title: string;
  detail: string;
  /** Lien interne éventuel (ex. /admin?open=account_12). */
  href?: string;
};

export function dayOf(at: string): string {
  return /^\d{4}-\d{2}-\d{2}/.test(at) ? at.slice(0, 10) : "";
}

/** Garde les événements de la fenêtre [from, to] (jours inclus, « AAAA-MM-JJ »), sans doublon d'identifiant, triés par date. */
export function buildAgenda(events: AgendaEvent[], from: string, to: string): AgendaEvent[] {
  const seen = new Set<string>();
  const kept: AgendaEvent[] = [];
  for (const event of events) {
    const day = dayOf(event.at);
    if (!day || day < from || day > to || seen.has(event.id)) continue;
    seen.add(event.id);
    kept.push(event);
  }
  return kept.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.id < b.id ? -1 : 1));
}

export type AgendaDay = { day: string; events: AgendaEvent[] };

export function groupByDay(events: AgendaEvent[]): AgendaDay[] {
  const map = new Map<string, AgendaEvent[]>();
  for (const event of events) {
    const day = dayOf(event.at);
    map.set(day, [...(map.get(day) ?? []), event]);
  }
  return Array.from(map.entries()).map(([day, list]) => ({ day, events: list }));
}

export function countByKind(events: AgendaEvent[]): Record<AgendaKind, number> {
  const out = Object.fromEntries(AGENDA_KINDS.map((kind) => [kind, 0])) as Record<AgendaKind, number>;
  for (const event of events) out[event.kind] += 1;
  return out;
}

export function addDays(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
