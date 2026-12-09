import { useState } from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { TRACKING_PERIOD_DAY_OPTIONS, TRACKING_STALE_DAY_OPTIONS, formatTrackingDays, type TrackingDashboard } from "@shared/adminTracking";
import { formatDestinationLabel } from "@shared/dossierStages";

const Kpi = ({ label, value, hint, tone }: { label: string; value: string | number; hint?: string; tone?: "alert" | "good" }) => (
  <div className={`rounded-xl border p-3 ${tone === "alert" ? "border-rose-200 bg-rose-50" : tone === "good" ? "border-emerald-200 bg-emerald-50" : "border-slate-200 bg-white"}`}>
    <p className={`text-2xl font-black ${tone === "alert" ? "text-rose-700" : tone === "good" ? "text-emerald-800" : "text-slate-900"}`}>{value}</p>
    <p className="text-xs font-semibold text-slate-700">{label}</p>
    {hint && <p className="mt-0.5 text-[11px] text-slate-500">{hint}</p>}
  </div>
);

const Row = ({ label, value }: { label: string; value: string | number }) => (
  <li className="flex justify-between gap-3 py-0.5"><span className="text-slate-700">{label}</span><strong className="text-slate-950">{value}</strong></li>
);

/**
 * Tableau de bord de suivi de l'activité : dossiers par étape, délai moyen par étape, dossiers bloqués,
 * fiches synthèse et présentations aux recruteurs, conversion de l'évaluation au dossier actif.
 */
export function AdminTrackingDashboard({ sessionToken, onOpenCandidate }: { sessionToken: string; onOpenCandidate?: (adminCandidateRef: string) => void }) {
  const [days, setDays] = useState<number>(30);
  const [staleDays, setStaleDays] = useState<number>(7);
  const query = trpc.adminTracking.adminTrackingDashboard.useQuery({ sessionToken, days, staleDays }, { enabled: Boolean(sessionToken), retry: false, refetchInterval: 5 * 60_000 });
  const data = query.data as TrackingDashboard | undefined;
  const maxCount = Math.max(1, ...(data?.stages.map((stage) => stage.count) ?? [1]));

  return (
    <div className="space-y-4" data-testid="admin-tracking-dashboard">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-bold uppercase tracking-wide text-slate-500">Période</span>
        {TRACKING_PERIOD_DAY_OPTIONS.map((value) => <Button key={value} type="button" size="sm" variant={days === value ? "default" : "outline"} onClick={() => setDays(value)} data-testid={`tracking-period-${value}`}>{value === 365 ? "12 mois" : `${value} jours`}</Button>)}
        <span className="ml-2 text-xs font-bold uppercase tracking-wide text-slate-500">Bloqué après</span>
        {TRACKING_STALE_DAY_OPTIONS.map((value) => <Button key={value} type="button" size="sm" variant={staleDays === value ? "default" : "outline"} onClick={() => setStaleDays(value)} data-testid={`tracking-stale-${value}`}>{value} jours</Button>)}
        <Button type="button" size="sm" variant="ghost" onClick={() => void query.refetch()} disabled={query.isFetching} aria-label="Actualiser le tableau de bord"><RefreshCw className={`h-3.5 w-3.5 ${query.isFetching ? "animate-spin" : ""}`} aria-hidden="true" /></Button>
      </div>

      {query.error && <p className="text-sm text-rose-700" role="alert">{query.error.message}</p>}
      {query.isLoading && <p className="text-sm text-slate-600">Chargement du tableau de bord…</p>}

      {data && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <Kpi label="Dossiers en cours" value={data.totals.open} hint={`${data.totals.dossiers} dossiers au total`} />
            <Kpi label={`Bloqués (aucune action depuis ${data.staleDays} j)`} value={data.totals.stale} tone={data.totals.stale > 0 ? "alert" : undefined} />
            <Kpi label="Fiches synthèse validées" value={data.summaries.validatedInPeriod} hint={`sur ${data.periodDays} j · ${data.summaries.total} fiches au total`} />
            <Kpi label="Profils présentés aux recruteurs" value={data.submissions.inPeriod} hint={`sur ${data.periodDays} j`} />
            <Kpi label="Évaluation → dossier actif" value={data.conversion.ratePercent === null ? "—" : `${data.conversion.ratePercent} %`} hint={`${data.conversion.activated} sur ${data.conversion.evaluatedPeople} personnes évaluées`} tone={data.conversion.ratePercent ? "good" : undefined} />
          </div>

          <section className="rounded-xl border border-slate-200 bg-white p-4" data-testid="tracking-stages">
            <h3 className="text-base font-black text-slate-950">Dossiers par étape de traitement</h3>
            <p className="text-xs text-slate-500">Mêmes étapes que la liste des candidats. Délai moyen : temps passé dans l'étape par les dossiers qui l'ont quittée sur la période.</p>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
                    <th className="py-2 pr-3 font-bold">Étape</th>
                    <th className="py-2 pr-3 font-bold">Dossiers</th>
                    <th className="py-2 pr-3 font-bold">Délai moyen dans l'étape</th>
                    <th className="py-2 pr-3 font-bold">Ancienneté actuelle</th>
                    <th className="py-2 font-bold">Bloqués</th>
                  </tr>
                </thead>
                <tbody>
                  {data.stages.map((stage) => (
                    <tr key={stage.stage} className="border-b border-slate-100 last:border-0" data-testid={`tracking-stage-${stage.stage}`}>
                      <td className="py-2 pr-3"><span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-bold ${stage.tone}`}>{stage.label}</span></td>
                      <td className="py-2 pr-3">
                        <div className="flex items-center gap-2">
                          <strong className="w-8 text-right">{stage.count}</strong>
                          <div className="h-2 w-28 rounded-full bg-slate-100" aria-hidden="true"><div className="h-2 rounded-full bg-blue-600" style={{ width: `${stage.count ? Math.max(4, Math.round((stage.count / maxCount) * 100)) : 0}%` }} /></div>
                        </div>
                      </td>
                      <td className="py-2 pr-3">{formatTrackingDays(stage.averageDays)}{stage.exits > 0 && <span className="ml-1 text-xs text-slate-500">({stage.exits} sortie{stage.exits > 1 ? "s" : ""})</span>}</td>
                      <td className="py-2 pr-3">{formatTrackingDays(stage.currentAgeDays)}</td>
                      <td className="py-2">{stage.stale > 0 ? <span className="font-bold text-rose-700">{stage.stale}</span> : <span className="text-slate-400">0</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-4" data-testid="tracking-stale">
            <h3 className="flex items-center gap-2 text-base font-black text-slate-950"><AlertTriangle className="h-4 w-4 text-rose-600" aria-hidden="true" />Dossiers bloqués : aucune action depuis {data.staleDays} jours ou plus</h3>
            {data.staleDossiers.length === 0 ? (
              <p className="mt-2 text-sm text-emerald-800">Aucun dossier en cours sans action depuis {data.staleDays} jours.</p>
            ) : (
              <ul className="mt-2 divide-y divide-slate-100">
                {data.staleDossiers.map((dossier) => (
                  <li key={dossier.ref} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm" data-testid={`tracking-stale-${dossier.ref}`}>
                    <div className="min-w-0">
                      <p className="font-bold text-slate-950">{dossier.fullName} <span className="font-mono text-xs font-normal text-slate-500">{dossier.reference}</span></p>
                      <p className="text-xs text-slate-600">{dossier.statusLabel} · {formatDestinationLabel(dossier.destination)} · {dossier.source === "agency" ? "Dossier agence" : "Dossier en ligne"}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${dossier.idleDays >= data.staleDays * 2 ? "bg-rose-100 text-rose-800" : "bg-amber-100 text-amber-900"}`}>{dossier.idleDays} j sans action</span>
                      {onOpenCandidate && <Button type="button" size="sm" variant="outline" onClick={() => onOpenCandidate(dossier.ref)}>Ouvrir la fiche 360</Button>}
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {data.totals.stale > data.staleDossiers.length && <p className="mt-2 text-xs text-slate-500">{data.staleDossiers.length} dossiers les plus anciens affichés sur {data.totals.stale}.</p>}
          </section>

          <div className="grid gap-3 lg:grid-cols-3">
            <section className="rounded-xl border border-slate-200 bg-white p-4 text-sm" data-testid="tracking-summaries">
              <h3 className="font-black text-slate-950">Fiches synthèse candidat</h3>
              <ul className="mt-2">
                <Row label={`Créées sur ${data.periodDays} j`} value={data.summaries.createdInPeriod} />
                <Row label={`Validées sur ${data.periodDays} j`} value={data.summaries.validatedInPeriod} />
              </ul>
              <p className="mt-2 text-xs font-bold uppercase tracking-wide text-slate-500">État actuel</p>
              <ul>{data.summaries.byStatus.map((item) => <Row key={item.status} label={item.label} value={item.count} />)}</ul>
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-4 text-sm" data-testid="tracking-submissions">
              <h3 className="font-black text-slate-950">Présentations aux recruteurs ({data.periodDays} j)</h3>
              <ul className="mt-2">
                <Row label="Aux agences de placement" value={data.submissions.toPlacementAgencies} />
                <Row label="Aux employeurs" value={data.submissions.toEmployers} />
                <Row label="Réponse reçue" value={data.submissions.answeredPercent === null ? "—" : `${data.submissions.answeredPercent} %`} />
                <Row label="Présélectionnés ou retenus" value={data.submissions.positiveInPeriod} />
              </ul>
              {data.submissions.byStatus.length > 0 && <><p className="mt-2 text-xs font-bold uppercase tracking-wide text-slate-500">Statut</p><ul>{data.submissions.byStatus.map((item) => <Row key={item.status} label={item.label} value={item.count} />)}</ul></>}
              <p className={`mt-2 rounded-lg px-2 py-1 text-xs ${data.submissions.awaitingOverdue > 0 ? "bg-amber-50 text-amber-900" : "bg-slate-50 text-slate-600"}`}>
                {data.submissions.awaitingResponse} en attente de réponse, dont {data.submissions.awaitingOverdue} depuis plus de {data.staleDays} jours.
              </p>
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-4 text-sm" data-testid="tracking-conversion">
              <h3 className="font-black text-slate-950">Conversion évaluation → dossier actif</h3>
              <ul className="mt-2">
                <Row label={`Personnes évaluées (${data.periodDays} j)`} value={data.conversion.evaluatedPeople} />
                <Row label="Devenues dossier actif (payé)" value={data.conversion.activated} />
                <Row label="Taux de conversion" value={data.conversion.ratePercent === null ? "—" : `${data.conversion.ratePercent} %`} />
                <Row label="Délai médian jusqu'à l'activation" value={formatTrackingDays(data.conversion.medianDaysToActivation)} />
              </ul>
              <p className="mt-2 text-xs text-slate-500">Une personne compte une fois, même avec plusieurs évaluations. Dossier actif : compte activé après paiement.</p>
            </section>
          </div>

          <p className="text-[11px] text-slate-500">Actualisé le {new Date(data.generatedAt).toLocaleString("fr-FR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}. « Sans action » : aucun changement de statut ni modification du dossier enregistré.</p>
        </>
      )}
    </div>
  );
}
