import { AlertTriangle, CheckCircle2, ChevronRight, CircleDashed, FileText } from "lucide-react";
import { buildDossierCockpit, type CockpitInput, type CockpitTab } from "@shared/dossierCockpit";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import TrackingLinkButton from "@/components/TrackingLinkButton";

const STATE_STYLE = {
  ok: "border-emerald-200 bg-emerald-50 text-emerald-950",
  todo: "border-amber-200 bg-amber-50 text-amber-950",
  blocked: "border-rose-200 bg-rose-50 text-rose-950",
} as const;

/** « Ce qui bloque ce dossier » : avancement, points bloquants nommés, et un bouton pour aller les lever. */
export function ActiveDossierCockpit({ input, onGoTo, tracking, onOpenSummary }: { input: CockpitInput; onGoTo: (tab: CockpitTab) => void; /** Ouvre la fiche synthèse candidat (PDF employeur / agence de placement) de la fiche 360. */ onOpenSummary?: () => void; /** Lien de suivi à remettre au client (absent : non proposé). */ tracking?: { sessionToken: string; candidateId: string; fullName: string; phone?: string | null } }) {
  const cockpit = buildDossierCockpit(input);
  const blockers = cockpit.blockers;
  return (
    <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm" data-testid="active-dossier-cockpit" aria-label="Ce qui bloque ce dossier">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Cockpit du dossier</p>
          <h4 className="text-lg font-bold text-slate-950" data-testid="cockpit-headline">
            {blockers.length === 0 ? "Rien ne bloque ce dossier" : `${blockers.length} point(s) à traiter`}
          </h4>
        </div>
        <div className="min-w-40 text-right">
          <p className="text-sm font-semibold text-slate-800" data-testid="cockpit-progress">{cockpit.done}/{cockpit.total} · {cockpit.percent} %</p>
          <Progress value={cockpit.percent} className="mt-1 h-2" aria-label="Avancement du dossier" />
        </div>
      </div>
      <ul className="grid gap-2 md:grid-cols-2">
        {cockpit.items.map((item) => (
          <li key={item.key} className={`flex items-start gap-2 rounded-lg border p-2.5 text-sm ${STATE_STYLE[item.state]}`} data-testid={`cockpit-item-${item.key}`} data-state={item.state}>
            {item.state === "ok" ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> : item.state === "blocked" ? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> : <CircleDashed className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />}
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{item.label}</p>
              <p className="text-xs leading-5">{item.detail}</p>
            </div>
            {item.state !== "ok" && item.tab && (
              <Button type="button" size="sm" variant="outline" className="shrink-0 bg-white" onClick={() => onGoTo(item.tab!)} data-testid={`cockpit-go-${item.key}`}>
                Traiter<ChevronRight className="ml-1 h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            )}
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-2">
        {onOpenSummary && (
          <Button type="button" size="sm" variant="outline" className="border-indigo-300 bg-indigo-50 text-indigo-900 hover:bg-indigo-100" onClick={onOpenSummary} data-testid="cockpit-open-candidate-summary">
            <FileText className="mr-1 h-3.5 w-3.5" aria-hidden="true" />Fiche synthèse candidat (PDF employeur)
          </Button>
        )}
        {tracking && <TrackingLinkButton {...tracking} />}
      </div>
    </section>
  );
}
