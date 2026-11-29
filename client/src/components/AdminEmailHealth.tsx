import { useState } from "react";
import { AlertTriangle, CheckCircle2, CircleHelp, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { trpc } from "@/lib/trpc";

const STATUS = {
  ok: { icon: CheckCircle2, tone: "text-emerald-700", badge: "border-emerald-200 bg-emerald-50 text-emerald-800", label: "En place" },
  warning: { icon: AlertTriangle, tone: "text-amber-700", badge: "border-amber-200 bg-amber-50 text-amber-900", label: "À améliorer" },
  missing: { icon: XCircle, tone: "text-rose-700", badge: "border-rose-200 bg-rose-50 text-rose-800", label: "Introuvable" },
  unknown: { icon: CircleHelp, tone: "text-slate-600", badge: "border-slate-200 bg-slate-50 text-slate-700", label: "Non vérifiable" },
} as const;
const VERDICT = { good: "border-emerald-200 bg-emerald-50 text-emerald-950", warning: "border-amber-200 bg-amber-50 text-amber-950", bad: "border-rose-200 bg-rose-50 text-rose-950" } as const;

/** Santé des e-mails : le domaine est-il correctement authentifié (SPF, DKIM, DMARC) ? Qu'est-ce qui échoue ? Un test d'envoi. */
export default function AdminEmailHealth({ sessionToken }: { sessionToken: string }) {
  const query = trpc.adminEmailHealth.check.useQuery({ sessionToken }, { enabled: Boolean(sessionToken), staleTime: 60_000, retry: false });
  const [to, setTo] = useState("");
  const test = trpc.adminEmailHealth.sendTest.useMutation({
    onSuccess: (result) => toast[result.ok ? "success" : "error"](result.message, { duration: 9000 }),
    onError: (error) => toast.error(error.message),
  });
  const data = query.data;

  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm lg:p-5" data-testid="email-health" aria-label="Santé des e-mails">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-lg font-bold text-slate-950">Santé des e-mails</h3>
          <p className="text-sm text-slate-600">Un candidat qui ne reçoit pas son e-mail d'activation vient presque toujours d'un domaine mal authentifié. Ce contrôle dit lequel des points est en cause.</p>
        </div>
        <Button type="button" size="sm" variant="outline" disabled={query.isFetching} onClick={() => void query.refetch()}>{query.isFetching ? "Contrôle…" : "Relancer le contrôle"}</Button>
      </div>
      {query.error ? <p className="text-sm text-rose-700" role="alert">Contrôle impossible : {query.error.message}</p> : null}
      {data ? (
        <>
          <p className={`rounded-xl border p-3 text-sm font-semibold ${VERDICT[data.verdict.level]}`} role="status" data-testid="email-verdict">{data.verdict.message}</p>
          <div className="text-xs text-slate-600">Domaine d'envoi : <strong>{data.domain}</strong> · expéditeur <strong>{data.smtp.from}</strong> · serveur SMTP {data.smtp.configured ? <strong>{data.smtp.host}</strong> : <strong className="text-rose-700">non configuré</strong>}
            {data.smtp.fromOverridden ? " · l'expéditeur demandé a été remplacé par l'adresse officielle" : ""}
            {data.smtp.configured && !data.smtp.smtpAccountMatchesSender ? " · le compte SMTP n'est pas la boîte noreply@ : l'adresse « Envoyer en tant que » doit être déclarée chez le fournisseur" : ""}</div>
          <ul className="space-y-2" data-testid="email-checks">
            {data.checks.map((check) => {
              const view = STATUS[check.status];
              const Icon = view.icon;
              return (
                <li key={check.key} className="rounded-xl border border-slate-200 p-3" data-status={check.status}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="flex items-center gap-2 font-semibold text-slate-900"><Icon className={`h-4 w-4 ${view.tone}`} aria-hidden="true" />{check.label}</p>
                    <Badge className={view.badge}>{view.label}</Badge>
                  </div>
                  <p className="mt-1 text-sm text-slate-700">{check.detail}</p>
                  {check.record ? <p className="mt-1 break-all rounded bg-slate-50 p-2 font-mono text-xs text-slate-700">{check.record}</p> : null}
                  {check.advice ? <p className="mt-1 text-sm text-slate-900"><strong>À faire :</strong> {check.advice}</p> : null}
                </li>
              );
            })}
          </ul>

          <form className="flex flex-wrap items-end gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3" onSubmit={(event) => { event.preventDefault(); test.mutate({ sessionToken, to: to.trim() }); }} data-testid="email-test-form">
            <div className="min-w-0 flex-1">
              <label htmlFor="email-test-to" className="text-sm font-semibold text-slate-900">Envoyer un e-mail de test à</label>
              <Input id="email-test-to" type="email" value={to} onChange={(event) => setTo(event.target.value)} placeholder="Une adresse Gmail de préférence" className="mt-1 bg-white" maxLength={320} />
            </div>
            <Button type="submit" disabled={test.isPending || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to.trim())}>{test.isPending ? "Envoi…" : "Envoyer le test"}</Button>
            <p className="w-full text-xs text-slate-600">Regardez ensuite la boîte de réception ET les courriers indésirables. 5 tests par heure au maximum.</p>
          </form>

          {data.logs ? (
            <div data-testid="email-logs">
              <h4 className="text-sm font-bold text-slate-900">Envois des 7 derniers jours : {data.logs.sent} réussis, {data.logs.failed} échoués ({data.logs.failureRate} %)</h4>
              {data.logs.reasons.length === 0 ? <p className="mt-1 text-sm text-emerald-800">Aucun échec enregistré.</p> : (
                <ul className="mt-2 space-y-1.5 text-sm">
                  {data.logs.reasons.map((reason) => <li key={reason.reason} className="rounded-lg border border-slate-100 p-2"><Badge className="mr-2 border-rose-200 bg-rose-50 text-rose-800">{reason.count}×</Badge>{reason.reason}<span className="block text-xs text-slate-500">dernier : {new Date(reason.lastAt).toLocaleString("fr-FR")} · ex. {reason.example}</span></li>)}
                </ul>
              )}
            </div>
          ) : null}
        </>
      ) : query.isLoading ? <p className="text-sm text-slate-500">Contrôle du domaine en cours…</p> : null}
    </section>
  );
}
