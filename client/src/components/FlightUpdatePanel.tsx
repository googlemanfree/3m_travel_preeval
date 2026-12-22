import { useState } from "react";
import { Megaphone } from "lucide-react";
import FlightNotices from "@/components/FlightNotices";
import { useToast } from "@/components/ui/use-toast";
import { trpc } from "@/lib/trpc";
import type { HistoryRow } from "@shared/flightFollowUps";
import { FLIGHT_LEG_LABELS, FLIGHT_UPDATE_KINDS, FLIGHT_UPDATE_LABELS, collectFlightUpdates, refuseFlightUpdate, type FlightLegKey, type FlightUpdateKind } from "@shared/flightUpdates";

type Props = { request: any; history: any[]; sessionToken: string };

const field = "h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-base";

/**
 * Billet émis : le conseiller publie ce que la compagnie vient de lui dire (horaire, retard, terminal, annulation).
 * Le client le voit dans son suivi et le reçoit par e-mail, et par WhatsApp quand l'envoi automatique est configuré.
 */
export default function FlightUpdatePanel({ request, history, sessionToken }: Props) {
  const { toast } = useToast();
  const utils = trpc.useUtils();
  const [leg, setLeg] = useState<FlightLegKey>("outbound");
  const [kind, setKind] = useState<FlightUpdateKind>("confirmed");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [terminal, setTerminal] = useState("");
  const [note, setNote] = useState("");
  const [notifyClient, setNotifyClient] = useState(true);
  const publish = trpc.flightFollowUp.publishFlightUpdate.useMutation({
    onSuccess: (result) => {
      setDate(""); setTime(""); setTerminal(""); setNote("");
      void utils.flightBooking.getRequest.invalidate();
      void utils.flightFollowUp.deskOverview.invalidate();
      const channels = [result.emailed ? "e-mail" : "", result.whatsapp ? "WhatsApp" : ""].filter(Boolean).join(" et ");
      toast({ title: "Information publiée", description: channels ? `Client prévenu par ${channels}.` : notifyClient ? "Visible dans le suivi, mais aucun message n’a pu partir : appelez le client." : "Visible dans le suivi du client, sans message envoyé." });
    },
    onError: (error) => toast({ title: "Publication refusée", description: error.message, variant: "destructive" }),
  });
  if (request.status !== "issued") return null;

  const hasReturn = Boolean(request.flightData?.returnFlight);
  const updates = collectFlightUpdates(history.map((entry): HistoryRow => ({ id: entry.id, requestId: request.id, action: entry.action, newValue: entry.newValue ?? null, createdAt: new Date(entry.createdAt) })));
  const draft = { leg, kind, date: date || null, time: time || null, terminal: terminal.trim() || null, note: note.trim() };
  const problem = refuseFlightUpdate(draft, request.flightData);
  const id = (name: string) => `flight-update-${name}-${request.id}`;

  return (
    <section className="rounded-2xl border border-slate-200 bg-slate-50 p-4" data-testid="flight-update-panel">
      <h3 className="flex items-center gap-2 text-sm font-black text-slate-900"><Megaphone className="h-4 w-4" aria-hidden="true" />Informations de vol</h3>
      <p className="mt-1 text-xs text-slate-700">Le site ne reçoit pas le statut des vols en direct : publiez ici ce que la compagnie vous confirme.</p>
      <FlightNotices updates={updates.slice(0, 4)} className="mt-3" />
      <form className="mt-3 grid gap-3 sm:grid-cols-2" onSubmit={(event) => { event.preventDefault(); publish.mutate({ sessionToken, requestId: request.id, ...draft, notifyClient }); }}>
        {hasReturn && <label className="text-xs font-bold text-slate-700" htmlFor={id("leg")}>Vol<select id={id("leg")} value={leg} onChange={(event) => setLeg(event.target.value as FlightLegKey)} className={field}>{(["outbound", "inbound"] as const).map((value) => <option key={value} value={value}>{FLIGHT_LEG_LABELS[value]}</option>)}</select></label>}
        <label className="text-xs font-bold text-slate-700" htmlFor={id("kind")}>Information<select id={id("kind")} value={kind} onChange={(event) => setKind(event.target.value as FlightUpdateKind)} className={field}>{FLIGHT_UPDATE_KINDS.map((value) => <option key={value} value={value}>{FLIGHT_UPDATE_LABELS[value]}</option>)}</select></label>
        <label className="text-xs font-bold text-slate-700" htmlFor={id("date")}>Date de départ (si elle change)<input id={id("date")} type="date" value={date} onChange={(event) => setDate(event.target.value)} className={field} /></label>
        <label className="text-xs font-bold text-slate-700" htmlFor={id("time")}>Heure de départ (heure locale)<input id={id("time")} type="time" value={time} onChange={(event) => setTime(event.target.value)} className={field} /></label>
        <label className="text-xs font-bold text-slate-700" htmlFor={id("terminal")}>Terminal<input id={id("terminal")} value={terminal} onChange={(event) => setTerminal(event.target.value)} maxLength={20} placeholder="Ex : 2E" className={field} /></label>
        <label className="text-xs font-bold text-slate-700 sm:col-span-2" htmlFor={id("note")}>Précision pour le client<textarea id={id("note")} value={note} onChange={(event) => setNote(event.target.value)} maxLength={500} rows={2} className="w-full rounded-lg border border-slate-300 bg-white p-3 text-base" /></label>
        <label className="flex min-h-11 items-center gap-2 text-sm font-semibold text-slate-800 sm:col-span-2"><input type="checkbox" checked={notifyClient} onChange={(event) => setNotifyClient(event.target.checked)} className="h-5 w-5" />Prévenir le client par e-mail et WhatsApp</label>
        {problem && <p className="text-xs text-slate-700 sm:col-span-2" data-testid="flight-update-problem">{problem}</p>}
        <button type="submit" disabled={Boolean(problem) || publish.isPending} className="min-h-11 rounded-lg bg-[#0a2b5c] px-4 text-sm font-black text-white hover:bg-[#071a36] disabled:opacity-50 sm:col-span-2" data-testid="publish-flight-update">{publish.isPending ? "Publication…" : "Publier l’information"}</button>
      </form>
    </section>
  );
}
