import { useState } from "react";
import { trpc } from "@/lib/trpc";

const PERIODS = [{ days: 7, label: "7 jours" }, { days: 30, label: "30 jours" }, { days: 90, label: "90 jours" }, { days: 365, label: "12 mois" }];
const rate = (value: number | null) => (value === null ? "—" : `${value.toLocaleString("fr-FR")} %`);

/** Conversions par pays : visites des fiches pays → évaluations lancées → dossiers ouverts, sur la même période. */
export default function AdminCountryConversions() {
  const [days, setDays] = useState(30);
  const query = trpc.autoRelance.conversions.useQuery({ days }, { placeholderData: (previous) => previous });
  const data = query.data;

  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm lg:p-5" data-testid="conversions-par-pays" aria-label="Conversions par pays">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 className="text-lg font-bold text-slate-950">Conversions par pays</h3>
          <p className="text-sm text-slate-600">Visites des fiches pays, évaluations lancées et dossiers ouverts (payés en ligne ou créés à l'agence) pendant la même période.</p>
        </div>
        <select aria-label="Période des conversions" className="h-9 rounded-md border border-slate-300 bg-white px-2 text-sm" value={days} onChange={(event) => setDays(Number(event.target.value))}>
          {PERIODS.map((period) => <option key={period.days} value={period.days}>{period.label}</option>)}
        </select>
      </div>
      {query.isLoading && !data ? <p className="text-sm text-slate-500">Chargement…</p> : null}
      {query.error ? <p className="text-sm text-rose-700" role="alert">Conversions indisponibles : {query.error.message}</p> : null}
      {data && !data.visitsAvailable ? <p className="text-sm text-amber-800">Le compteur de visites est indisponible : seules les évaluations et les dossiers sont comptés.</p> : null}
      {data && data.rows.length === 0 ? <p className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-600">Aucune visite, évaluation ni dossier sur cette période.</p> : null}
      {data && data.rows.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm" data-testid="conversions-tableau">
            <thead className="text-xs uppercase text-slate-500">
              <tr><th className="py-1 pr-3">Pays</th><th className="py-1 pr-3 text-right">Visites</th><th className="py-1 pr-3 text-right">Évaluations</th><th className="py-1 pr-3 text-right">Visite → évaluation</th><th className="py-1 pr-3 text-right">Dossiers ouverts</th><th className="py-1 text-right">Évaluation → dossier</th></tr>
            </thead>
            <tbody>
              {data.rows.map((row) => (
                <tr key={row.key} className="border-t border-slate-100">
                  <td className="py-1.5 pr-3 font-medium text-slate-900">{row.label}</td>
                  <td className="py-1.5 pr-3 text-right tabular-nums">{row.visits}</td>
                  <td className="py-1.5 pr-3 text-right tabular-nums">{row.evaluations}</td>
                  <td className="py-1.5 pr-3 text-right tabular-nums text-slate-600">{rate(row.visitToEvaluation)}</td>
                  <td className="py-1.5 pr-3 text-right tabular-nums">{row.dossiers}</td>
                  <td className="py-1.5 text-right tabular-nums text-slate-600">{rate(row.evaluationToDossier)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-slate-200 font-semibold">
                <td className="py-1.5 pr-3">Total</td>
                <td className="py-1.5 pr-3 text-right tabular-nums">{data.totals.visits}</td>
                <td className="py-1.5 pr-3 text-right tabular-nums">{data.totals.evaluations}</td>
                <td className="py-1.5 pr-3 text-right tabular-nums">{rate(data.totals.visitToEvaluation)}</td>
                <td className="py-1.5 pr-3 text-right tabular-nums">{data.totals.dossiers}</td>
                <td className="py-1.5 text-right tabular-nums">{rate(data.totals.evaluationToDossier)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      ) : null}
      {data && (data.unknownCountry.evaluations > 0 || data.unknownCountry.dossiers > 0) ? (
        <p className="text-xs text-slate-500">Sans pays précis (comptés dans le total) : {data.unknownCountry.evaluations} évaluation(s), {data.unknownCountry.dossiers} dossier(s).</p>
      ) : null}
      <p className="text-xs text-slate-500">Volumes de la même période, pas un suivi personne par personne : un taux au-dessus de 100 % signifie par exemple des dossiers ouverts à l'agence sans passer par le site. Visites comptées une fois par navigateur, par pays et par jour, sans cookie ni adresse IP ; elles démarrent à la mise en ligne de ce tableau.</p>
    </section>
  );
}
