import { useEffect } from "react";
import { useParams } from "wouter";
import { AlertTriangle, FileWarning, Lock } from "lucide-react";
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
  const stateLabel = { done: "Franchie", current: "Vous êtes ici", todo: "À venir" } as const;
  return (
    <main className="min-h-screen bg-3m-paper px-4 py-8 sm:py-12" data-testid="dossier-tracking">
      <div className="mx-auto max-w-2xl space-y-5">
        <header>
          <p className="section-kicker">3M TRAVEL AGENCY · Suivi</p>
          <h1 className="mt-2 text-3xl text-slate-950 sm:text-4xl">Où en est mon dossier ?</h1>
        </header>

        {query.isLoading && (
          <div role="status" className="flex flex-col items-center gap-3 py-10 text-sm text-slate-700">
            <div className="route-loader route-loader--on-light" aria-hidden="true" />Lecture de votre dossier…
          </div>
        )}
        {query.error && (
          <p role="alert" className="flex items-start gap-2 rounded-xl border border-rose-200 bg-white p-4 text-sm text-rose-900" data-testid="tracking-invalid">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />Ce lien est invalide ou a expiré. Demandez-en un nouveau à votre conseiller.
          </p>
        )}

        {view && (
          <>
            {/* Billet de suivi : talon bleu nuit (titulaire, projet), perforation, puis la situation et la prochaine étape. */}
            <section className="route-ticket" aria-labelledby="tracking-headline">
              <div className="route-ticket__stub bg-[#071a36]">
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-white/70">Dossier de</p>
                  <p className="carnet-title mt-1 text-2xl text-white" data-testid="tracking-name">{view.firstName}</p>
                  {view.project && <p className="mt-1 text-sm text-white/80">{view.project}</p>}
                </div>
                <span className="route-ticket__code text-white/90" aria-hidden="true">SUI</span>
              </div>
              <div className="px-5 pb-5 pt-4">
                <h2 id="tracking-headline" className="text-xl text-slate-950" data-testid="tracking-headline">{view.headline}</h2>
                <p className="mt-2 text-sm leading-6 text-slate-800" data-testid="tracking-next">{view.nextStep}</p>
              </div>
              {view.lastUpdate && (
                <>
                  <div className="route-ticket__perforation" aria-hidden="true" />
                  <p className="px-5 py-3 text-xs text-slate-600">Dernière mise à jour : {new Date(view.lastUpdate).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })}</p>
                </>
              )}
            </section>

            <section className="carnet-paper p-5 sm:p-6" aria-label="Étapes du dossier">
              <ol className="itinerary" data-testid="tracking-steps">
                {view.steps.map((step, index) => (
                  <li key={step.id} data-state={step.state} aria-current={step.state === "current" ? "step" : undefined}>
                    <span className="itinerary__stop" aria-hidden="true">{step.state === "done" ? "✓" : index + 1}</span>
                    <p className={`pt-1 ${step.state === "current" ? "font-bold text-slate-950" : step.state === "done" ? "text-slate-700" : "text-slate-500"}`}>{step.label}</p>
                    <p className={`itinerary__state ${step.state === "current" ? "text-[#8a5a12]" : step.state === "done" ? "text-green-800" : "text-slate-500"}`}>{stateLabel[step.state as keyof typeof stateLabel] ?? ""}</p>
                  </li>
                ))}
              </ol>
            </section>

            {(view.missing.length > 0 || view.toReplace.length > 0 || view.pendingReview > 0) && (
              <section className="field-note space-y-3 p-5" aria-label="Ce qui reste à faire" data-testid="tracking-todo">
                <h3 className="flex items-center gap-2 font-bold text-slate-950"><FileWarning className="h-5 w-5 text-[#8a5a12]" aria-hidden="true" />Ce qui reste à faire</h3>
                {view.missing.length > 0 && <div><p className="text-sm font-semibold text-slate-900">Pièces à fournir</p><ul className="carnet-checklist mt-1 text-sm text-slate-800">{view.missing.map((item) => <li key={item}>{item}</li>)}</ul></div>}
                {view.toReplace.length > 0 && <div><p className="text-sm font-semibold text-rose-900">Pièces à remplacer</p><ul className="carnet-checklist mt-1 text-sm text-slate-800" data-tone="fix">{view.toReplace.map((item) => <li key={item}>{item}</li>)}</ul></div>}
                {view.pendingReview > 0 && <p className="text-sm text-slate-800">{view.pendingReview} pièce(s) déposée(s) attendent le contrôle de l’agence.</p>}
                <p className="text-xs text-slate-600">Pour déposer une pièce, connectez-vous à votre espace client.</p>
              </section>
            )}

            <p className="flex items-start gap-2 text-xs text-slate-600"><Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />Ce lien est personnel et en lecture seule : il ne montre ni vos coordonnées, ni vos paiements. Ne le partagez qu’avec une personne de confiance. Les décisions finales appartiennent toujours aux autorités, établissements et employeurs.</p>
          </>
        )}
      </div>
    </main>
  );
}
