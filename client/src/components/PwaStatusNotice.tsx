import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { CloudOff, Download, RefreshCw, Wifi, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { activatePwaUpdate, isPwaPreviewHost } from "@/lib/pwaClient";
import { getCandidateToken } from "@/hooks/useCandidateAuth";

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

const INSTALL_PROMPT_PREFERENCE = "3m-pwa-install-preference";
/** « Plus tard » est retenu 14 jours (et non jusqu'à la fin de l'onglet) : la proposition ne revient plus à chaque page. */
const INSTALL_LATER_UNTIL = "3m-pwa-install-later-until";
const INSTALL_LATER_MS = 14 * 24 * 60 * 60 * 1000;
/** Espaces connectés : jamais de bandeau d'installation. */
const PRIVATE_PATHS = /^\/(mon-espace|mon-dossier|admin|login|paiement|document-upload|changer-mot-de-passe|complete-profile)(\/|$|\?)/;

function installLaterActive(): boolean {
  try { return Number(window.localStorage.getItem(INSTALL_LATER_UNTIL) ?? "0") > Date.now(); } catch { return false; }
}

export default function PwaStatusNotice() {
  const [online, setOnline] = useState(() => typeof navigator === "undefined" || navigator.onLine);
  const [updateRegistration, setUpdateRegistration] = useState<ServiceWorkerRegistration | null>(null);
  const [updateDismissed, setUpdateDismissed] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [installPromptDismissed, setInstallPromptDismissed] = useState(() => {
    if (typeof window === "undefined") return false;
    return window.localStorage.getItem(INSTALL_PROMPT_PREFERENCE) === "permanent"
      || window.sessionStorage.getItem(INSTALL_PROMPT_PREFERENCE) === "temporary"
      || installLaterActive();
  });
  const [location] = useLocation();
  const hideInstallPrompt = PRIVATE_PATHS.test(location) || Boolean(getCandidateToken());

  useEffect(() => {
    const goOnline = () => setOnline(true);
    const goOffline = () => setOnline(false);
    const captureInstallPrompt = (event: Event) => {
      event.preventDefault();
      const permanentlyDismissed = window.localStorage.getItem(INSTALL_PROMPT_PREFERENCE) === "permanent";
      const temporarilyDismissed = window.sessionStorage.getItem(INSTALL_PROMPT_PREFERENCE) === "temporary" || installLaterActive();
      if (permanentlyDismissed || temporarilyDismissed) return;
      setInstallPrompt(event as InstallPromptEvent);
    };
    const handleInstalled = () => {
      setInstalled(true);
      setInstallPrompt(null);
    };
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    window.addEventListener("beforeinstallprompt", captureInstallPrompt);
    window.addEventListener("appinstalled", handleInstalled);

    if (!("serviceWorker" in navigator) || isPwaPreviewHost()) {
      return () => {
        window.removeEventListener("online", goOnline);
        window.removeEventListener("offline", goOffline);
        window.removeEventListener("beforeinstallprompt", captureInstallPrompt);
        window.removeEventListener("appinstalled", handleInstalled);
      };
    }

    let activeRegistration: ServiceWorkerRegistration | null = null;
    const inspectRegistration = (registration: ServiceWorkerRegistration) => {
      activeRegistration = registration;
      if (registration.waiting) setUpdateRegistration(registration);
      const onUpdateFound = () => {
        const worker = registration.installing;
        if (!worker) return;
        worker.addEventListener("statechange", () => {
          if (worker.state === "installed" && navigator.serviceWorker.controller) setUpdateRegistration(registration);
        });
      };
      registration.addEventListener("updatefound", onUpdateFound);
      return () => registration.removeEventListener("updatefound", onUpdateFound);
    };

    let removeUpdateListener: (() => void) | undefined;
    navigator.serviceWorker.getRegistration().then((registration) => {
      if (registration) removeUpdateListener = inspectRegistration(registration);
    }).catch(() => undefined);

    return () => {
      removeUpdateListener?.();
      activeRegistration = null;
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
      window.removeEventListener("beforeinstallprompt", captureInstallPrompt);
      window.removeEventListener("appinstalled", handleInstalled);
    };
  }, []);

  const installApp = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === "accepted") setInstalled(true);
    setInstallPrompt(null);
  };

  const dismissInstallPrompt = (preference: "temporary" | "permanent") => {
    const storage = preference === "permanent" ? window.localStorage : window.sessionStorage;
    storage.setItem(INSTALL_PROMPT_PREFERENCE, preference);
    if (preference === "temporary") { try { window.localStorage.setItem(INSTALL_LATER_UNTIL, String(Date.now() + INSTALL_LATER_MS)); } catch { /* stockage indisponible */ } }
    setInstallPromptDismissed(true);
    setInstallPrompt(null);
  };

  return (
    <>
      {!online && (
        <div className="fixed inset-x-0 top-0 z-[100] flex min-h-10 items-center justify-center gap-2 bg-slate-950 px-4 py-2 text-center text-xs font-bold text-white shadow-lg" role="status" aria-live="polite">
          <CloudOff className="h-4 w-4 shrink-0 text-amber-300" />
          <span>Mode hors connexion — les informations déjà consultées restent disponibles.</span>
        </div>
      )}
      {updateRegistration && !updateDismissed && (
        <div className="fixed bottom-4 right-4 z-[90] flex w-[min(22rem,calc(100%-2rem))] items-center gap-3 rounded-xl border border-slate-200/90 bg-white/95 px-3 py-2.5 shadow-lg shadow-slate-900/10 backdrop-blur" role="status" aria-live="polite">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-700"><Download className="h-4 w-4" aria-hidden="true" /></span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-bold text-slate-900">Nouvelle version disponible</p>
            <p className="mt-0.5 text-[11px] text-slate-500">Actualisez quand cela vous convient.</p>
          </div>
          <Button type="button" size="sm" onClick={() => activatePwaUpdate(updateRegistration)} className="h-8 shrink-0 rounded-lg bg-blue-800 px-2.5 text-xs font-bold text-white hover:bg-blue-950">
            <RefreshCw className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" /> Actualiser
          </Button>
          <button type="button" onClick={() => setUpdateDismissed(true)} className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700" aria-label="Masquer la notification de mise à jour">
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}
      {installPrompt && !installed && !installPromptDismissed && !hideInstallPrompt && (
        <div className="fixed bottom-24 left-4 z-[90] flex w-[min(22rem,calc(100%-2rem))] items-center gap-3 rounded-xl border border-amber-200/90 bg-white/95 px-3 py-2.5 shadow-lg shadow-slate-900/10 backdrop-blur sm:bottom-4" role="status" aria-live="polite">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-700"><Download className="h-4 w-4" aria-hidden="true" /></span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-bold text-slate-900">Installer 3M TRAVEL AGENCY</p>
            <p className="mt-0.5 text-[11px] text-slate-500">Accédez plus vite à vos procédures et à votre espace.</p>
          </div>
          <Button type="button" size="sm" onClick={() => void installApp()} className="h-8 shrink-0 animate-[pulse_2.4s_ease-in-out_3] rounded-lg bg-amber-700 px-2.5 text-xs font-bold text-white transition-transform hover:bg-amber-800 active:scale-[0.97] motion-reduce:animate-none">
            Installer
          </Button>
          <button type="button" onClick={() => dismissInstallPrompt("temporary")} className="inline-flex h-7 shrink-0 items-center rounded-md px-1.5 text-[11px] font-semibold text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-700" aria-label="Masquer l’invite d’installation pour cette session">
            Plus tard
          </button>
          <button type="button" onClick={() => dismissInstallPrompt("permanent")} className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-700" aria-label="Ne plus proposer l’installation de la PWA">
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}
      {online && !updateRegistration && <span role="status" className="sr-only"><Wifi /> Connexion active</span>}
    </>
  );
}
