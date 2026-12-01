import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { HIRING_SOURCES, HIRING_SOURCE_LABEL, HIRING_STAGES, HIRING_STAGE_LABEL, followUpDue, type HiringNeed } from "@shared/hiringNeeds";

/** Mini-pipeline commercial : besoins reçus par le site, étape, source, dernier contact et prochaine relance. Rien n'est envoyé d'ici. */
export default function HiringNeedsPanel({ sessionToken }: { sessionToken: string }) {
  const utils = trpc.useUtils();
  const query = trpc.hiringNeeds.adminList.useQuery({ sessionToken }, { enabled: Boolean(sessionToken), retry: false, staleTime: 15_000 });
  const update = trpc.hiringNeeds.adminUpdate.useMutation({ onSuccess: () => { toast.success("Demande mise à jour."); void utils.hiringNeeds.adminList.invalidate(); }, onError: (error) => toast.error(error.message) });
  if (query.isLoading) return <p role="status" className="text-sm text-slate-700">Chargement…</p>;
  if (query.error) return <p role="alert" className="text-sm text-red-800">Impossible de charger les besoins : {query.error.message}</p>;
  const { needs, bySource } = query.data as unknown as { needs: HiringNeed[]; bySource: Record<(typeof HIRING_SOURCES)[number], number> };
  const patch = (need: HiringNeed, change: Record<string, unknown>) => update.mutate({ sessionToken, code: need.code, ...change });
  return (
    <div className="space-y-3" data-testid="hiring-needs-panel">
      <p className="text-sm font-semibold text-slate-900">{needs.length} demande(s) · {needs.filter((need) => followUpDue(need)).length} relance(s) à faire</p>
      <p className="text-xs text-slate-600">Par source : {HIRING_SOURCES.map((source) => `${HIRING_SOURCE_LABEL[source]} ${bySource[source]}`).join(" · ")}. Aucun profil n'est donné à l'employeur depuis cet écran ; aucun message ne part sans votre action.</p>
      <ul className="max-h-[55vh] divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
        {needs.map((need) => (
          <li key={need.code} className={`space-y-2 p-3 text-sm ${followUpDue(need) ? "bg-amber-50" : ""}`} data-testid="hiring-need-row">
            <p className="font-bold text-slate-950">{need.company} · {need.role} ×{need.positions} · {need.country}{need.startDate ? ` · début ${need.startDate}` : ""}</p>
            <p className="text-xs text-slate-700">{need.contactName} · <a className="underline" href={`mailto:${need.contactEmail}`}>{need.contactEmail}</a>{need.contactPhone ? ` · ${need.contactPhone}` : ""} · reçu le {new Date(need.createdAt).toLocaleDateString("fr-FR")} · réf. {need.code}</p>
            {need.message && <p className="rounded bg-slate-50 p-2 text-xs text-slate-800">{need.message}</p>}
            <div className="flex flex-wrap items-end gap-3 text-xs">
              <label className="grid gap-1">Étape<select className="rounded border border-slate-300 p-1" value={need.stage} onChange={(event) => patch(need, { stage: event.target.value })}>{HIRING_STAGES.map((stage) => <option key={stage} value={stage}>{HIRING_STAGE_LABEL[stage]}</option>)}</select></label>
              <label className="grid gap-1">Source<select className="rounded border border-slate-300 p-1" value={need.source} onChange={(event) => patch(need, { source: event.target.value })}>{HIRING_SOURCES.map((source) => <option key={source} value={source}>{HIRING_SOURCE_LABEL[source]}</option>)}</select></label>
              <label className="grid gap-1">Dernier contact<input type="date" className="rounded border border-slate-300 p-1" defaultValue={need.lastContactAt ?? ""} onBlur={(event) => event.target.value !== (need.lastContactAt ?? "") && patch(need, { lastContactAt: event.target.value || null })} /></label>
              <label className="grid gap-1">Prochaine relance<input type="date" className="rounded border border-slate-300 p-1" defaultValue={need.nextFollowUpAt ?? ""} onBlur={(event) => event.target.value !== (need.nextFollowUpAt ?? "") && patch(need, { nextFollowUpAt: event.target.value || null })} /></label>
            </div>
          </li>
        ))}
        {needs.length === 0 && <li className="p-3 text-sm text-slate-600">Aucun besoin reçu pour l'instant.</li>}
      </ul>
    </div>
  );
}
