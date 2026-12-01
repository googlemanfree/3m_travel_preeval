import { useMemo, useState } from "react";
import { trpc } from "@/lib/trpc";
import { AGENDA_KINDS, AGENDA_KIND_LABEL, groupByDay, type AgendaEvent, type AgendaKind } from "@shared/unifiedAgenda";

const KIND_STYLE: Record<AgendaKind, string> = {
  stay: "bg-emerald-100 text-emerald-900",
  flight: "bg-sky-100 text-sky-900",
  appointment: "bg-violet-100 text-violet-900",
  passport: "bg-amber-100 text-amber-900",
};

const dayLabel = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

/** Agenda de l'équipe : séjours confirmés, départs de vol, rendez-vous et passeports à renouveler, sur les 60 prochains jours. Lecture seule. */
export default function AgendaPanel() {
  const query = trpc.adminCandidateManagement.unifiedAgenda.useQuery({ days: 60 }, { staleTime: 60_000, retry: false });
  const [hidden, setHidden] = useState<AgendaKind[]>([]);
  const data = query.data as unknown as { from: string; to: string; events: AgendaEvent[]; counts: Record<AgendaKind, number> } | undefined;
  const days = useMemo(() => groupByDay((data?.events ?? []).filter((event) => !hidden.includes(event.kind))), [data, hidden]);
  if (query.isLoading) return <p role="status" className="text-sm text-slate-700">Chargement…</p>;
  if (query.error || !data) return <p role="alert" className="text-sm text-red-800">Impossible de charger l'agenda : {query.error?.message}</p>;
  return (
    <div className="space-y-3" data-testid="agenda-panel">
      <p className="text-xs text-slate-600">Du {data.from} au {data.to}. Les demandes de vol marquées « Test » n'apparaissent pas. Lecture seule : rien n'est modifié ni envoyé d'ici.</p>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Types d'événements">
        {AGENDA_KINDS.map((kind) => {
          const off = hidden.includes(kind);
          return (
            <button key={kind} type="button" aria-pressed={!off} data-testid={`agenda-filter-${kind}`} onClick={() => setHidden((current) => (off ? current.filter((value) => value !== kind) : [...current, kind]))}
              className={`rounded-full border px-3 py-1 text-xs font-semibold ${off ? "border-slate-200 bg-white text-slate-500 line-through" : `border-transparent ${KIND_STYLE[kind]}`}`}>
              {AGENDA_KIND_LABEL[kind]} · {data.counts[kind]}
            </button>
          );
        })}
      </div>
      {days.length === 0 ? <p className="text-sm text-slate-600" data-testid="agenda-empty">Rien de prévu sur cette période.</p> : (
        <ul className="max-h-[55vh] space-y-3 overflow-y-auto" data-testid="agenda-days">
          {days.map(({ day, events }) => (
            <li key={day} className="rounded-xl border border-slate-200 p-3" data-testid="agenda-day">
              <p className="text-sm font-bold capitalize text-slate-950">{dayLabel(day)}</p>
              <ul className="mt-1.5 space-y-1">
                {events.map((event) => (
                  <li key={event.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 p-2 text-sm" data-testid={`agenda-event-${event.kind}`}>
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${KIND_STYLE[event.kind]}`}>{AGENDA_KIND_LABEL[event.kind]}</span>
                    {event.hasTime && <span className="text-xs font-semibold text-slate-700">{event.at.slice(11, 16)}</span>}
                    <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{event.title}</span><span className="block truncate text-xs text-slate-600">{event.detail}</span></span>
                    {event.href && <a className="text-xs font-semibold text-blue-800 underline" href={event.href}>Ouvrir</a>}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
