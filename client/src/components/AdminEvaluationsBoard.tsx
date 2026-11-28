import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { trpc } from "@/lib/trpc";

type Filter = "all" | "late" | "missing" | "in_progress";

/** Suivi des évaluations réalisées par l'agence (équivalence du diplôme, évaluation WES…) : ce qui est en attente, depuis quand, ce qui manque au candidat. */
export default function AdminEvaluationsBoard({ sessionToken, onOpenCandidate }: { sessionToken: string; onOpenCandidate?: (dossier: string) => void }) {
  const utils = trpc.useUtils();
  const query = trpc.adminAgencyDeliverables.board.useQuery({ sessionToken }, { enabled: Boolean(sessionToken), refetchInterval: 120_000 });
  const save = trpc.adminAgencyDeliverables.setReminderDays.useMutation({
    onSuccess: async (result) => { await utils.adminAgencyDeliverables.board.invalidate({ sessionToken }); toast.success(result.days === null ? "Rappels automatiques désactivés" : `Rappel réglé à ${result.days} jour(s)`); },
    onError: (error) => toast.error(error.message),
  });
  const [filter, setFilter] = useState<Filter>("all");
  const [country, setCountry] = useState("");
  const [days, setDays] = useState("");
  const data = query.data;
  const countries = useMemo(() => Array.from(new Set((data?.rows ?? []).map((row) => row.country).filter((value): value is string => Boolean(value)))).sort((a, b) => a.localeCompare(b, "fr")), [data]);
  const rows = (data?.rows ?? []).filter((row) => (!country || row.country === country)
    && (filter === "all" || (filter === "late" && row.late) || (filter === "missing" && (row.missingInputs?.length ?? 0) > 0) || (filter === "in_progress" && row.status === "in_progress")));

  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm lg:p-5" data-testid="evaluations-board" aria-label="Suivi des évaluations de l'agence">
      <div>
        <h3 className="text-lg font-bold text-slate-950">Évaluations à remettre aux candidats</h3>
        <p className="text-sm text-slate-600">Équivalence du diplôme, évaluation des diplômes (WES…) : ce que l'agence doit encore réaliser, depuis quand, et si le candidat a fourni ses pièces.</p>
      </div>
      {query.error ? <p className="text-sm text-rose-700" role="alert">Suivi indisponible : {query.error.message}</p> : null}
      {data ? (
        <>
          <div className="flex flex-wrap items-center gap-2 text-sm" data-testid="evaluations-counts">
            <Badge className="border-slate-200 bg-slate-50 text-slate-800">{data.counts.total} à remettre</Badge>
            <Badge className="border-blue-200 bg-blue-50 text-blue-800">{data.counts.inProgress} en cours</Badge>
            <Badge className="border-rose-200 bg-rose-50 text-rose-800">{data.counts.late} en retard</Badge>
            <Badge className="border-amber-200 bg-amber-50 text-amber-900">{data.counts.missingInputs} avec pièces manquantes</Badge>
          </div>

          <form className="flex flex-wrap items-end gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3" onSubmit={(event) => { event.preventDefault(); save.mutate({ sessionToken, days: days.trim() ? Number(days) : null }); }} data-testid="evaluations-threshold">
            <div>
              <label htmlFor="eval-threshold" className="text-sm font-semibold text-slate-900">Rappel automatique après (jours)</label>
              <Input id="eval-threshold" type="number" min={1} max={365} value={days} onChange={(event) => setDays(event.target.value)} placeholder={data.thresholdDays ? String(data.thresholdDays) : "Désactivé"} className="mt-1 w-40 bg-white" />
            </div>
            <Button type="submit" size="sm" disabled={save.isPending}>Enregistrer</Button>
            <p className="min-w-0 flex-1 text-xs text-slate-600">{data.thresholdDays ? `Réglé à ${data.thresholdDays} jour(s) : une tâche est créée pour l'équipe quand une évaluation traîne, et le candidat est relancé (3 fois au plus) s'il manque ses diplômes ou relevés.` : "Aucune durée n'est supposée : tant qu'un seuil n'est pas réglé, aucun rappel automatique n'est envoyé. Laissez vide puis enregistrez pour désactiver."}</p>
          </form>

          <div className="flex flex-wrap gap-2 text-sm">
            <select aria-label="Filtre" className="h-9 rounded-md border border-slate-300 bg-white px-2" value={filter} onChange={(event) => setFilter(event.target.value as Filter)}>
              <option value="all">Toutes</option><option value="late">En retard</option><option value="missing">Pièces manquantes</option><option value="in_progress">En cours</option>
            </select>
            <select aria-label="Pays" className="h-9 rounded-md border border-slate-300 bg-white px-2" value={country} onChange={(event) => setCountry(event.target.value)}>
              <option value="">Tous les pays</option>{countries.map((name) => <option key={name} value={name}>{name}</option>)}
            </select>
          </div>

          {rows.length === 0 ? <p className="text-sm text-emerald-800">Aucune évaluation en attente avec ces filtres.</p> : (
            <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200" data-testid="evaluations-rows">
              {rows.map((row) => (
                <li key={row.key} className="space-y-1 p-3 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span><button type="button" className="font-semibold text-blue-800 underline" onClick={() => onOpenCandidate?.(`${row.ref.source}_${row.ref.id}`)}>{row.fullName}</button> <span className="text-xs text-slate-500">· {row.dossierNumber} · {row.procedure}</span></span>
                    <span className="flex flex-wrap items-center gap-2">
                      <Badge className={row.status === "in_progress" ? "border-blue-200 bg-blue-50 text-blue-800" : "border-slate-200 bg-slate-50 text-slate-700"}>{row.status === "in_progress" ? "En cours" : "À réaliser"}</Badge>
                      <Badge className={row.late ? "border-rose-200 bg-rose-50 text-rose-800" : "border-slate-200 bg-white text-slate-700"}>{row.days} j</Badge>
                      {row.level === "required" ? <Badge className="border-rose-200 bg-rose-50 text-rose-800">Obligatoire</Badge> : null}
                    </span>
                  </div>
                  <p className="text-slate-800">{row.evaluation}</p>
                  {row.missingInputs && row.missingInputs.length > 0 ? <p className="text-xs text-amber-900">Pièces du candidat manquantes : {row.missingInputs.join(", ")}</p> : null}
                  {row.missingInputs === null ? <p className="text-xs text-slate-500">Pièces non vérifiables (pas de compte client).</p> : null}
                </li>
              ))}
            </ul>
          )}
        </>
      ) : <p className="text-sm text-slate-500">Chargement…</p>}
    </section>
  );
}
