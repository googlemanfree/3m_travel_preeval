import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { TRACKING_PERIOD_DAY_OPTIONS, TRACKING_STALE_DAY_OPTIONS, formatTrackingDays } from "@shared/adminTracking";
import { ADMISSION_GROUPS, ADMISSION_GROUP_LABELS, type CorridorRow, type CorridorStats } from "@shared/corridorStats";

type View = "country" | "corridor";

/**
 * Statistiques par pays et par corridor (pays × type de procédure) : où les dossiers avancent, où ils bloquent, délai moyen par étape.
 * Calculées sur les dossiers réels (dossiers en ligne + dossiers agence) et le journal des statuts ; corridor admission à part.
 */
export function AdminCorridorStats({ sessionToken }: { sessionToken: string }) {
  const [days, setDays] = useState<number>(90);
  const [staleDays, setStaleDays] = useState<number>(7);
  const [view, setView] = useState<View>("country");
  const [expanded, setExpanded] = useState<string | null>(null);
  const query = trpc.adminCorridorStats.adminCorridorStats.useQuery({ sessionToken, days, staleDays }, { enabled: Boolean(sessionToken), retry: false, refetchInterval: 10 * 60_000 });
  const data = query.data as CorridorStats | undefined;
  const rows = data ? (view === "country" ? data.byCountry : data.byCorridor) : [];

  return (
    <div className="space-y-4" data-testid="admin-corridor-stats">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-bold uppercase tracking-wide text-slate-500">Période</span>
        {TRACKING_PERIOD_DAY_OPTIONS.map((value) => <Button key={value} type="button" size="sm" variant={days === value ? "default" : "outline"} onClick={() => setDays(value)} data-testid={`corridor-period-${value}`}>{value === 365 ? "12 mois" : `${value} jours`}</Button>)}
        <span className="ml-2 text-xs font-bold uppercase tracking-wide text-slate-500">Bloqué après</span>
        {TRACKING_STALE_DAY_OPTIONS.map((value) => <Button key={value} type="button" size="sm" variant={staleDays === value ? "default" : "outline"} onClick={() => setStaleDays(value)}>{value} jours</Button>)}
        <Button type="button" size="sm" variant="ghost" onClick={() => void query.refetch()} disabled={query.isFetching} aria-label="Actualiser les statistiques"><RefreshCw className={`h-3.5 w-3.5 ${query.isFetching ? "animate-spin" : ""}`} aria-hidden="true" /></Button>
      </div>

      {query.error && <p className="text-sm text-rose-700" role="alert">{query.error.message}</p>}
      {query.isLoading && <p className="text-sm text-slate-600">Chargement des statistiques…</p>}

      {data && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              ["Dossiers en cours", data.totals.open, `${data.totals.dossiers} dossiers au total`],
              ["Pays ou zones", data.totals.countries, `${data.totals.corridors} corridors (pays × procédure)`],
              [`Bloqués (aucune action depuis ${data.staleDays} j)`, data.totals.stale, undefined],
              ["Procédure non renseignée", data.totals.unqualifiedProcedure, "classés « Procédure à qualifier »"],
            ].map(([label, value, hint]) => (
              <div key={String(label)} className={`rounded-xl border p-3 ${label === `Bloqués (aucune action depuis ${data.staleDays} j)` && Number(value) > 0 ? "border-rose-200 bg-rose-50" : "border-slate-200 bg-white"}`}>
                <p className="text-2xl font-black text-slate-900">{value}</p>
                <p className="text-xs font-semibold text-slate-700">{label}</p>
                {hint && <p className="mt-0.5 text-[11px] text-slate-500">{hint}</p>}
              </div>
            ))}
          </div>

          <section className="rounded-xl border border-slate-200 bg-white p-4" data-testid="corridor-table">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-black text-slate-950">{view === "country" ? "Par pays de destination" : "Par corridor (pays × procédure)"}</h3>
                <p className="text-xs text-slate-500">« Avancent » : dossiers ayant changé d'étape sur la période. « Bloque à » : étape où se trouvent le plus de dossiers sans action. Délais : temps passé dans l'étape par les dossiers qui l'ont quittée sur la période.</p>
              </div>
              <div className="flex gap-1" role="tablist" aria-label="Regroupement">
                <Button type="button" size="sm" role="tab" aria-selected={view === "country"} variant={view === "country" ? "default" : "outline"} onClick={() => { setView("country"); setExpanded(null); }} data-testid="corridor-view-country">Pays</Button>
                <Button type="button" size="sm" role="tab" aria-selected={view === "corridor"} variant={view === "corridor" ? "default" : "outline"} onClick={() => { setView("corridor"); setExpanded(null); }} data-testid="corridor-view-corridor">Corridors</Button>
              </div>
            </div>
            {rows.length === 0 ? <p className="mt-3 text-sm text-slate-600">Aucun dossier enregistré.</p> : (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[860px] text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
                      <th className="py-2 pr-3 font-bold">{view === "country" ? "Pays / zone" : "Corridor"}</th>
                      <th className="py-2 pr-3 font-bold">En cours</th>
                      <th className="py-2 pr-3 font-bold">Avancent</th>
                      <th className="py-2 pr-3 font-bold">Bloqués</th>
                      <th className="py-2 pr-3 font-bold">Bloque à</th>
                      <th className="py-2 pr-3 font-bold">Étape la plus longue</th>
                      <th className="py-2 pr-3 font-bold">Approuvés / refusés</th>
                      <th className="py-2 font-bold" />
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => <CorridorTableRow key={row.key} row={row} open={expanded === row.key} onToggle={() => setExpanded(expanded === row.key ? null : row.key)} />)}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-4" data-testid="corridor-admissions">
            <h3 className="text-base font-black text-slate-950">Corridor admission (candidatures études, par pays de l'établissement)</h3>
            <p className="text-xs text-slate-500">Vérification 3M : de la demande au dépôt auprès de l'établissement. Réponse : du dépôt à l'admission ou au refus. Délais mesurés sur la période.</p>
            {data.admissions.length === 0 ? <p className="mt-3 text-sm text-slate-600">Aucune candidature études enregistrée.</p> : (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[860px] text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
                      <th className="py-2 pr-3 font-bold">Pays</th>
                      {ADMISSION_GROUPS.map((group) => <th key={group} className="py-2 pr-3 font-bold">{ADMISSION_GROUP_LABELS[group]}</th>)}
                      <th className="py-2 pr-3 font-bold">Bloquées</th>
                      <th className="py-2 pr-3 font-bold">Délai vérification 3M</th>
                      <th className="py-2 font-bold">Délai de réponse</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.admissions.map((row) => (
                      <tr key={row.countryCode} className="border-b border-slate-100 last:border-0" data-testid={`corridor-admission-${row.countryCode}`}>
                        <td className="py-2 pr-3 font-semibold">{row.countryLabel} <span className="text-xs font-normal text-slate-500">({row.total})</span></td>
                        {ADMISSION_GROUPS.map((group) => <td key={group} className="py-2 pr-3">{row.byGroup[group]}</td>)}
                        <td className="py-2 pr-3">{row.stale > 0 ? <strong className="text-rose-700">{row.stale}</strong> : 0}</td>
                        <td className="py-2 pr-3">{formatTrackingDays(row.verificationDays)}{row.verificationCount > 0 && <span className="ml-1 text-xs text-slate-500">({row.verificationCount})</span>}</td>
                        <td className="py-2">{formatTrackingDays(row.answerDays)}{row.answerCount > 0 && <span className="ml-1 text-xs text-slate-500">({row.answerCount})</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}

function CorridorTableRow({ row, open, onToggle }: { row: CorridorRow; open: boolean; onToggle: () => void }) {
  return (
    <>
      <tr className="border-b border-slate-100" data-testid={`corridor-row-${row.key}`}>
        <td className="py-2 pr-3 font-semibold text-slate-900">{row.label} <span className="text-xs font-normal text-slate-500">({row.total})</span></td>
        <td className="py-2 pr-3">{row.open}</td>
        <td className="py-2 pr-3">{row.movedInPeriod > 0 ? <span className="font-bold text-emerald-700">{row.movedInPeriod}</span> : 0}</td>
        <td className="py-2 pr-3">{row.stale > 0 ? <span className="font-bold text-rose-700">{row.stale}</span> : 0}</td>
        <td className="py-2 pr-3">{row.bottleneck ? `${row.bottleneck.label} (${row.bottleneck.stale})` : "—"}</td>
        <td className="py-2 pr-3">{row.slowest ? `${row.slowest.label} · ${formatTrackingDays(row.slowest.averageDays)}` : "—"}</td>
        <td className="py-2 pr-3">{row.approved} / {row.refused}{row.approvalPercent !== null && <span className="ml-1 text-xs text-slate-500">({row.approvalPercent} % approuvés)</span>}</td>
        <td className="py-2"><Button type="button" size="sm" variant="ghost" onClick={onToggle} aria-expanded={open}>{open ? "Masquer" : "Étapes"}</Button></td>
      </tr>
      {open && (
        <tr className="border-b border-slate-100 bg-slate-50">
          <td colSpan={8} className="p-3">
            <div className="grid gap-2 sm:grid-cols-4 lg:grid-cols-7">
              {row.stages.map((cell) => (
                <div key={cell.stage} className="rounded-lg border border-slate-200 bg-white p-2 text-xs">
                  <span className={`inline-flex rounded-full px-2 py-0.5 font-bold ${cell.tone}`}>{cell.label}</span>
                  <p className="mt-1"><strong>{cell.count}</strong> dossier{cell.count > 1 ? "s" : ""}{cell.stale > 0 && <span className="ml-1 font-bold text-rose-700">· {cell.stale} bloqué{cell.stale > 1 ? "s" : ""}</span>}</p>
                  <p className="text-slate-600">Délai moyen : {formatTrackingDays(cell.averageDays)}{cell.exits > 0 && ` (${cell.exits})`}</p>
                </div>
              ))}
            </div>
          </td>
        </tr>
      )}
    </>
  );
}
