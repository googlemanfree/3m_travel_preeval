import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { trpc } from "@/lib/trpc";

const PERIODS = [{ days: 7, label: "7 jours" }, { days: 30, label: "30 jours" }, { days: 90, label: "90 jours" }, { days: 365, label: "12 mois" }];
const KINDS = [
  { value: "all", label: "Toutes les procédures" }, { value: "travail", label: "Travail" }, { value: "etudes", label: "Études" }, { value: "visiteur", label: "Visiteur" },
  { value: "famille", label: "Regroupement familial" }, { value: "residence", label: "Résidence permanente" }, { value: "evisa", label: "e-Visa" },
] as const;

const ADVICE: Record<string, string> = {
  "E-mail confirmé": "L'e-mail d'activation n'est pas ouvert : la relance automatique (2 h, 24 h, 72 h) agit ici. Vérifiez aussi la délivrabilité des e-mails.",
  "Évaluation envoyée": "Le compte est activé mais l'évaluation n'est pas remplie : le CV lu d'emblée et le profil repris doivent raccourcir ce pas. Relancez par WhatsApp.",
  "Bilan reçu": "L'évaluation est envoyée mais le bilan n'est pas encore reçu : regardez « Bilans à valider » et « Bilans à relancer ».",
  "Dossier ouvert (paiement)": "Le bilan est reçu mais les frais d'ouverture ne sont pas réglés : relancez la confirmation du bilan et le paiement.",
  "Protocole signé": "Le dossier est ouvert mais le protocole n'est pas signé : la relance automatique du protocole agit ici.",
};

/** Entonnoir d'inscription : où les candidats abandonnent, par période, pays et procédure. */
export default function AdminRegistrationFunnel({ sessionToken }: { sessionToken: string }) {
  const [days, setDays] = useState(30);
  const [country, setCountry] = useState("");
  const [source, setSource] = useState<"" | "facebook" | "whatsapp" | "direct" | "other">("");
  const [kind, setKind] = useState<(typeof KINDS)[number]["value"]>("all");
  const query = trpc.adminCandidateManagement.registrationFunnel.useQuery({ sessionToken, days, country: country || undefined, kind, source: source || undefined }, { enabled: Boolean(sessionToken), placeholderData: (previous) => previous });
  const data = query.data;

  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm lg:p-5" data-testid="registration-funnel" aria-label="Entonnoir d'inscription">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 className="text-lg font-bold text-slate-950">Entonnoir d'inscription</h3>
          <p className="text-sm text-slate-600">Parmi les comptes créés pendant la période : combien atteignent chaque étape, et où l'on perd du monde.</p>
        </div>
        <div className="flex flex-wrap gap-2 text-sm">
          <select aria-label="Période" className="h-9 rounded-md border border-slate-300 bg-white px-2" value={days} onChange={(event) => setDays(Number(event.target.value))}>
            {PERIODS.map((period) => <option key={period.days} value={period.days}>{period.label}</option>)}
          </select>
          <select aria-label="Pays" className="h-9 rounded-md border border-slate-300 bg-white px-2" value={country} onChange={(event) => setCountry(event.target.value)}>
            <option value="">Tous les pays</option>
            {(data?.countries ?? []).map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
          <select aria-label="Canal d'arrivée" className="h-9 rounded-md border border-slate-300 bg-white px-2" value={source} onChange={(event) => setSource(event.target.value as typeof source)}>
            <option value="">Tous les canaux</option>
            <option value="facebook">Facebook</option>
            <option value="whatsapp">WhatsApp</option>
            <option value="direct">Accès direct</option>
            <option value="other">Autre canal</option>
          </select>
          <select aria-label="Procédure" className="h-9 rounded-md border border-slate-300 bg-white px-2" value={kind} onChange={(event) => setKind(event.target.value as typeof kind)}>
            {KINDS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
        </div>
      </div>

      {query.isLoading && !data ? <p className="text-sm text-slate-500">Chargement…</p> : null}
      {query.error ? <p className="text-sm text-rose-700" role="alert">Impossible de charger l'entonnoir : {query.error.message}</p> : null}
      {data && data.total === 0 ? <p className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-600">Aucun compte créé sur cette période avec ces filtres.</p> : null}

      {data && data.total > 0 ? (
        <>
          {data.biggestLoss ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950" role="status" data-testid="funnel-biggest-loss">
              <p className="font-semibold">Plus gros point de fuite : {data.biggestLoss.from} → {data.biggestLoss.to}</p>
              <p className="mt-1">{data.biggestLoss.lost} candidat(s) perdu(s) à ce pas ({data.biggestLoss.percent} % de l'étape précédente). {ADVICE[data.biggestLoss.to] ?? ""}</p>
            </div>
          ) : null}
          <ol className="space-y-2" data-testid="funnel-stages">
            {data.stages.map((stage, index) => (
              <li key={stage.key} className="rounded-lg border border-slate-100 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span className="font-semibold text-slate-900">{index + 1}. {stage.label}</span>
                  <span className="flex items-center gap-2">
                    <strong className="text-slate-950">{stage.count}</strong>
                    <Badge className="border-slate-200 bg-slate-50 text-slate-700">{stage.percentOfRegistered} % des inscrits</Badge>
                    {index > 0 && stage.lost > 0 ? <Badge className="border-rose-200 bg-rose-50 text-rose-800">−{stage.lost} depuis l'étape précédente</Badge> : null}
                  </span>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuenow={stage.percentOfRegistered} aria-valuemin={0} aria-valuemax={100} aria-label={`${stage.label} : ${stage.percentOfRegistered} %`}>
                  <div className="h-full rounded-full bg-blue-600" style={{ width: `${stage.percentOfRegistered}%` }} />
                </div>
              </li>
            ))}
          </ol>
          {data.bySource.length > 0 ? (
            <div className="overflow-x-auto" data-testid="funnel-sources">
              <h4 className="mb-1 text-sm font-semibold text-slate-900">Par canal d'arrivée</h4>
              <table className="w-full text-left text-sm">
                <thead><tr className="border-b text-xs uppercase tracking-wide text-slate-500"><th className="py-2 pr-3">Canal</th><th className="px-3">Inscrits</th><th className="px-3">Activés</th><th className="px-3">Évalués</th><th className="px-3">Dossiers ouverts</th><th className="px-3">Signés</th></tr></thead>
                <tbody>
                  {data.bySource.map((row) => (
                    <tr key={row.source} className="border-b border-slate-100">
                      <td className="py-2 pr-3 font-medium text-slate-900">{row.label}</td>
                      <td className="px-3">{row.registered}</td>
                      <td className="px-3">{row.activated} <span className="text-xs text-slate-500">({row.activationRate} %)</span></td>
                      <td className="px-3">{row.evaluated}</td>
                      <td className="px-3">{row.opened} <span className="text-xs text-slate-500">({row.openedRate} %)</span></td>
                      <td className="px-3">{row.signed}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {data.byCampaign.length > 0 ? (
                <p className="mt-2 text-xs text-slate-600" data-testid="funnel-campaigns">
                  Campagnes : {data.byCampaign.map((row) => `${row.campaign} (${row.registered} inscrits, ${row.openedRate} % de dossiers ouverts)`).join(" · ")}
                </p>
              ) : null}
            </div>
          ) : null}
          {data.byCountry.length > 1 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm" data-testid="funnel-countries">
                <thead><tr className="border-b text-xs uppercase tracking-wide text-slate-500"><th className="py-2 pr-3">Pays</th><th className="px-3">Inscrits</th><th className="px-3">Activés</th><th className="px-3">Dossiers ouverts</th></tr></thead>
                <tbody>
                  {data.byCountry.map((row) => (
                    <tr key={row.country} className="border-b border-slate-100">
                      <td className="py-2 pr-3 font-medium text-slate-900">{row.country}</td>
                      <td className="px-3">{row.registered}</td>
                      <td className="px-3">{row.activated} <span className="text-xs text-slate-500">({row.registered ? Math.round((row.activated / row.registered) * 100) : 0} %)</span></td>
                      <td className="px-3">{row.opened} <span className="text-xs text-slate-500">({row.registered ? Math.round((row.opened / row.registered) * 100) : 0} %)</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
          {data.truncated ? <p className="text-xs text-amber-800">Plus de 5 000 comptes sur la période : l'échantillon est tronqué, réduisez la période.</p> : null}
        </>
      ) : null}
    </section>
  );
}
