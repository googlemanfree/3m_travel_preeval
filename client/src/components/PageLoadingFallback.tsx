import { useEffect, useState } from "react";
import { LAZY_PAGE_TIMEOUT_MS } from "@/lib/lazyWithTimeout";
import { useLanguage } from "@/contexts/LanguageContext";

export default function PageLoadingFallback() {
  const { language } = useLanguage();
  const en = language === "en";
  const [secondsLeft, setSecondsLeft] = useState(() => Math.ceil(LAZY_PAGE_TIMEOUT_MS / 1000));

  useEffect(() => {
    const startedAt = Date.now();
    const intervalId = window.setInterval(() => {
      const elapsed = Date.now() - startedAt;
      setSecondsLeft(Math.max(0, Math.ceil((LAZY_PAGE_TIMEOUT_MS - elapsed) / 1000)));
    }, 250);

    return () => window.clearInterval(intervalId);
  }, []);

  const totalSeconds = Math.ceil(LAZY_PAGE_TIMEOUT_MS / 1000);
  const progress = Math.min(100, Math.max(0, ((totalSeconds - secondsLeft) / totalSeconds) * 100));
  const isRecovering = secondsLeft === 0;

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={en ? "Loading the page" : "Chargement de la page"}
      className="bg-3m-chart relative isolate flex min-h-[calc(100vh-5rem)] items-center justify-center overflow-hidden px-5 py-12 text-white sm:px-8"
    >
      {/* Fond de marque plein (bleu nuit + graticule) : plus de lueurs floues ni de halos, rien ne bouge hormis l'escale. */}
      <div className="w-full max-w-2xl rounded-2xl border border-white/15 bg-[#071a36]/80 p-5 sm:p-8">
        <div className="flex flex-col items-center gap-6 text-center sm:flex-row sm:items-start sm:text-left">
          <div className="relative flex h-20 w-20 shrink-0 items-center justify-center rounded-full border-2 border-amber-200/60 bg-white p-2">
            <img src="/logo-3m.webp" alt="" className="h-full w-full object-contain" />
          </div>

          <div className="min-w-0 flex-1 space-y-3">
            <p className="text-xs font-black uppercase tracking-[.2em] text-amber-200">3M TRAVEL AGENCY</p>
            <div>
              <h2 className="carnet-title text-2xl tracking-tight text-white sm:text-3xl">{en ? "We are preparing your space" : "Nous préparons votre espace"}</h2>
              <p className="mt-2 max-w-xl text-sm leading-6 text-blue-100 sm:text-base">{en ? "The requested content is loading. Your navigation and session stay active." : "Le contenu demandé est en cours de chargement. Votre navigation et votre session restent actives."}</p>
            </div>

            <div className="space-y-3 pt-2">
              <div className="flex items-center justify-between gap-4 text-xs font-semibold text-blue-100">
                <span className="flex items-center gap-2"><span aria-hidden="true" className="h-2 w-2 rounded-full bg-amber-300" />{en ? "Secure loading" : "Chargement sécurisé"}</span>
                <span className="tabular-nums text-amber-100">{isRecovering ? (en ? "Checking" : "Vérification") : (en ? "In progress" : "En cours")}</span>
              </div>
              {isRecovering ? (
                <div
                  className="h-2.5 w-full overflow-hidden rounded-full border border-white/15 bg-white/10 p-[2px]"
                  role="progressbar"
                  aria-label={en ? "Time before automatic recovery" : "Temps avant récupération automatique"}
                  aria-valuemin={0}
                  aria-valuemax={totalSeconds}
                  aria-valuenow={secondsLeft}
                >
                  <div className="h-full rounded-full bg-amber-300 transition-[width] duration-200 ease-out" style={{ width: `${progress}%` }} />
                </div>
              ) : (
                // Attente normale : l'escale suit le trajet pointillé (route-loader), sans compte à rebours ni lueur.
                <div className="route-loader" role="progressbar" aria-label={en ? "Loading the page" : "Chargement de la page"} />
              )}
              <p className="text-xs leading-5 text-blue-100" aria-live="polite">
            {isRecovering
              ? (en ? "The network is not responding. Automatic recovery in progress…" : "Le réseau ne répond pas. Récupération automatique en cours…")
              : (en ? "Loading the page…" : "Chargement de la page…")}
              </p>
            </div>

            {isRecovering && (
              <div className="flex flex-col gap-2 pt-2 sm:flex-row">
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="min-h-11 flex-1 rounded-xl bg-amber-300 px-4 py-2 text-sm font-black text-slate-950 shadow-lg shadow-amber-950/20 transition hover:bg-amber-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-200"
                >
                  {en ? "Reload the page" : "Recharger la page"}
                </button>
                <button
                  type="button"
                  onClick={() => { window.location.href = "/"; }}
                  className="min-h-11 flex-1 rounded-xl border border-white/25 bg-white/10 px-4 py-2 text-sm font-bold text-white transition hover:bg-white/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                >
                  {en ? "Back to home" : "Retour à l’accueil"}
                </button>
              </div>
            )}
          </div>
        </div>

      </div>
    </div>
  );
}
