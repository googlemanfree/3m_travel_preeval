import { ArrowRight } from "lucide-react";
import { trpc } from "@/lib/trpc";

type Props = { sessionToken: string; candidateId: string };

const TONE: Record<string, string> = {
  ok: "border-emerald-300 bg-emerald-50",
  info: "border-sky-200 bg-white",
  warn: "border-amber-300 bg-amber-50",
  error: "border-rose-300 bg-rose-50",
};

/** Chronologie du dossier : paiement, reçu, protocole, relances, versements, signature — et la prochaine étape attendue. */
export function AdminDossierTimeline({ sessionToken, candidateId }: Props) {
  const query = trpc.adminPaymentLedger.timeline.useQuery({ sessionToken, candidateId }, { refetchOnWindowFocus: false, retry: false });
  if (query.isLoading) return <p className="py-6 text-center text-sm text-slate-600">Chargement…</p>;
  if (query.isError || !query.data) return <p className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-900" role="alert">{query.error?.message ?? "Historique indisponible."}</p>;
  const { events, next, delivery } = query.data;
  return (
    <div className="space-y-3" data-testid="dossier-timeline">
      <div className="rounded-lg border border-indigo-200 bg-indigo-50 p-3 text-sm" data-testid="timeline-next-step">
        <p className="flex items-center gap-1 text-xs font-bold uppercase tracking-wide text-indigo-800"><ArrowRight className="h-3.5 w-3.5" />Prochaine étape · {next.owner === "agence" ? "à faire par l'agence" : next.owner === "candidat" ? "attendue du candidat" : "rien d'urgent"}</p>
        <p className="mt-1 font-semibold text-indigo-950">{next.label}</p>
        <p className="mt-1 text-xs text-indigo-900">Lot reçu + protocole : {delivery.label}</p>
      </div>
      {events.length === 0 ? <p className="text-sm text-slate-600">Aucun événement enregistré pour l'instant.</p> : (
        <ol className="space-y-2">
          {events.map((event, index) => (
            <li key={`${event.at}-${index}`} className={`rounded-lg border-l-4 p-2 text-sm ${TONE[event.tone] ?? TONE.info}`} data-testid="timeline-event">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <strong>{event.label}</strong>
                <span className="text-xs text-slate-600">{new Date(event.at).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short", timeZone: "Africa/Douala" })}</span>
              </div>
              {event.detail && <p className="text-xs text-slate-700">{event.detail}</p>}
              {event.by && <p className="text-[11px] text-slate-500">par {event.by}</p>}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
