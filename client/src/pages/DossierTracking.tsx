import { useEffect } from "react";
import { useParams } from "wouter";
import { AlertTriangle, CheckCircle2, Circle, FileWarning, Lock } from "lucide-react";
import { trpc } from "@/lib/trpc";

/** « Où en est mon dossier ? » : page publique en lecture seule, ouverte par un lien privé remis par le conseiller (aucun mot de passe). */
export default function DossierTracking() {
  const { token = "" } = useParams<{ token: string }>();
  const query = trpc.dossierTracking.view.useQuery({ token }, { retry: false, refetchOnWindowFocus: false });

  useEffect(() => {
    document.title = "Suivi de mon dossier — 3M TRAVEL AGENCY";
    const meta = document.createElement("meta");
    meta.name = "robots";
    meta.content = "noindex, nofollow";
    document.head.appendChild(meta);
    return () => { document.head.removeChild(meta); };
  }, []);

  const view = query.data;
  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8" data-testid="dossier-tracking">
      <div className="mx-auto max-w-2xl space-y-5">
        <header className="text-center">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-blue-800">3M TRAVEL AGENCY</p>
          <h1 className="mt-2 text-2xl font-extrabold text-slate-950 sm:text-3xl">Où en est mon dossier ?</h1>
        </header>

        {query.isLoading && <p role="status" className="text-center text-sm text-slate-700">Chargement…</p>}
        {query.error && (
          <p role="alert" className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900" data-testid="tracking-invalid">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />Ce lien est invalide ou a expiré. Demandez-en un nouveau à votre conseiller.
          </p>
        )}

        {view && (
          <>
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <p className="text-sm text-slate-600">Dossier de <strong className="text-slate-900" data-testid="tracking-name">{view.firstName}</strong>{view.project ? ` · ${view.project}` : ""}</p>
              <h2 className="mt-2 text-xl font-bold text-slate-950" data-testid="tracking-headline">{view.headline}</h2>
              <p className="mt-2 text-sm leading-6 text-slate-800" data-testid="tracking-next">{view.nextStep}</p>
              {view.lastUpdate && <p className="mt-3 text-xs text-slate-500">Dernière mise à jour : {new Date(view.lastUpdate).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })}</p>}
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" aria-label="Étapes du dossier">
              <ol className="space-y-3" data-testid="tracking-steps">
                {view.steps.map((step) => (
                  <li key={step.id} className="flex items-center gap-3" data-state={step.state}>
                    {step.state === "done" ? <CheckCircle2 className="h-5 w-5 text-emerald-600" aria-hidden="true" /> : step.state === "current" ? <Circle className="h-5 w-5 fill-blue-600 text-blue-600" aria-hidden="true" /> : <Circle className="h-5 w-5 text-slate-300" aria-hidden="true" />}
                    <span className={step.state === "current" ? "font-bold text-blue-900" : step.state === "done" ? "text-slate-700" : "text-slate-500"}>{step.label}</span>
                    {step.state === "current" && <span className="rounded-full bg-blue-100 px-2 py-0.5 text-xs font-semibold text-blue-900">Vous êtes ici</span>}
                  </li>
                ))}
              </ol>
            </section>

            {(view.missing.length > 0 || view.toReplace.length > 0 || view.pendingReview > 0) && (
              <section className="space-y-3 rounded-2xl border border-amber-200 bg-amber-50 p-5" aria-label="Ce qui reste à faire" data-testid="tracking-todo">
                <h3 className="flex items-center gap-2 font-bold text-amber-950"><FileWarning className="h-5 w-5" aria-hidden="true" />Ce qui reste à faire</h3>
                {view.missing.length > 0 && <div><p className="text-sm font-semibold text-amber-950">Pièces à fournir</p><ul className="list-disc pl-5 text-sm text-amber-950">{view.missing.map((item) => <li key={item}>{item}</li>)}</ul></div>}
                {view.toReplace.length > 0 && <div><p className="text-sm font-semibold text-amber-950">Pièces à remplacer</p><ul className="list-disc pl-5 text-sm text-amber-950">{view.toReplace.map((item) => <li key={item}>{item}</li>)}</ul></div>}
                {view.pendingReview > 0 && <p className="text-sm text-amber-950">{view.pendingReview} pièce(s) déposée(s) attendent le contrôle de l’agence.</p>}
                <p className="text-xs text-amber-900">Pour déposer une pièce, connectez-vous à votre espace client.</p>
              </section>
            )}

            <p className="flex items-start gap-2 text-xs text-slate-500"><Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />Ce lien est personnel et en lecture seule : il ne montre ni vos coordonnées, ni vos paiements. Ne le partagez qu’avec une personne de confiance. Les décisions finales appartiennent toujours aux autorités, établissements et employeurs.</p>
          </>
        )}
      </div>
    </main>
  );
}
