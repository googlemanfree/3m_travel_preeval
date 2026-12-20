import { trpc } from "@/lib/trpc";
import { COOKIE_NAME, UNAUTHED_ERR_MSG } from '@shared/const';
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { httpBatchLink, TRPCClientError } from "@trpc/client";
import { createRoot } from "react-dom/client";
import superjson from "superjson";

import App, { INITIAL_ROUTE_PRELOADS } from "./App";
import { toast } from "sonner";
import { CHUNK_RELOAD_FLAG_KEY, reloadAfterChunkFailure, clearChunkReloadAttempt, clearStaleClientCaches, preloadRouteForPath, prefetchRoutesWhenIdle } from "./lib/lazyWithTimeout";

const INITIAL_ROUTE_PRELOAD_MAX_WAIT_MS = 12_000;
import { startLogin } from "./const";
import { LanguageProvider } from "./contexts/LanguageContext";
import { translateApiErrorMessage } from "./lib/apiErrorTranslator";
import { normalizeApiResponse } from "./lib/apiResponseGuard";
import { adminLoginUrl, clearAdminSession, getAdminSessionToken, isAdminSessionError } from "./lib/adminSession";
import { API_NETWORK_ERROR_EVENT } from "./components/ApiConnectionFallback";
import { captureAcquisition } from "./lib/acquisition";
import { installNativePushRouting } from "./lib/nativePush";
import "./index.css";
import "./styles/carnetPalette.css";
import { registerQueryClient } from "./lib/queryClientRegistry";

captureAcquisition();
try {
  installNativePushRouting();
} catch {
  // le pont natif ne doit jamais empêcher le site de démarrer
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Évite les refetch agressifs au focus / remount qui donnent une sensation de site « lent ».
      staleTime: 60_000,
      gcTime: 10 * 60_000,
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});
registerQueryClient(queryClient);

// Filet de sécurité global : un échec de chargement de "chunk" (fichier
// JavaScript différé, ex: React.lazy) après un redéploiement du site
// remonte souvent comme un rejet de promesse non géré plutôt qu'une
// erreur de rendu React — donc invisible pour ErrorBoundary. On le
// rattrape ici et on recharge la page une seule fois par session.
window.addEventListener("unhandledrejection", (event) => {
  const message = event.reason?.message || String(event.reason || "");
  const isChunkError =
    /Failed to fetch dynamically imported module/i.test(message) ||
    /Loading chunk .* failed/i.test(message) ||
    /Importing a module script failed/i.test(message) ||
    /dynamically imported module/i.test(message);

  if (isChunkError) {
    const alreadyAttempted = sessionStorage.getItem(CHUNK_RELOAD_FLAG_KEY);
    if (!alreadyAttempted) {
      sessionStorage.setItem(CHUNK_RELOAD_FLAG_KEY, "1");
      toast.info("Problème réseau détecté", {
        description: "Une page n’a pas pu être chargée. Rechargement automatique en cours…",
        duration: 5000,
      });
      void reloadAfterChunkFailure();
    }
  }
});

const getCurrentLanguage = (): "fr" | "en" => {
  if (typeof document === "undefined") return "fr";
  const cookie = document.cookie
    .split(";")
    .map(p => p.trim())
    .find(p => p.startsWith("3m_travel_lang="));
  if (cookie) {
    const val = decodeURIComponent(cookie.split("=")[1]);
    if (val === "en" || val === "fr") return val;
  }
  return document.documentElement.lang === "en" ? "en" : "fr";
};

/**
 * Reprise de session avant déconnexion : le cookie sécurisé de l'administrateur peut rester valide alors que le jeton gardé dans la page est
 * périmé (autre onglet, autre appareil, rechargement). On demande alors au serveur un jeton neuf depuis le cookie ; ce n'est qu'en cas
 * d'échec que l'on renvoie vers la connexion. Une seule tentative à la fois, et les échecs tardifs des requêtes parties avant la reprise (10 s) sont ignorés.
 */
let adminRecovery: Promise<boolean> | null = null;
let adminLastRecoveredAt = 0;
const tryRecoverAdminSession = (): Promise<boolean> => {
  // Requêtes déjà parties avec l'ancien jeton juste avant la reprise : leur échec tardif ne doit pas déconnecter une session qui vient d'être reprise.
  if (Date.now() - adminLastRecoveredAt < 10_000) return Promise.resolve(true);
  if (!adminRecovery) {
    adminRecovery = (async () => {
      try {
        const renewed = await trpcClient.adminAuth.renewSession.mutate({ sessionToken: getAdminSessionToken() || undefined });
        if (!renewed?.sessionToken) return false;
        try {
          localStorage.setItem("adminSessionToken", renewed.sessionToken);
          sessionStorage.setItem("adminSessionToken", renewed.sessionToken);
        } catch { /* le stockage peut être indisponible : le cookie garde la session */ }
        adminLastRecoveredAt = Date.now();
        void queryClient.invalidateQueries();
        return true;
      } catch {
        return false;
      } finally {
        window.setTimeout(() => { adminRecovery = null; }, 3_000);
      }
    })();
  }
  return adminRecovery;
};

let adminSessionRedirecting = false;
/**
 * Session administrateur perdue (expirée, ou remplacée par une connexion ailleurs) : toute l'administration le sait, pas seulement
 * la liste des dossiers. On efface le jeton périmé et on renvoie vers la connexion, qui ramène ensuite à la page en cours.
 */
const handleAdminSessionLost = (error: unknown) => {
  if (typeof window === "undefined" || adminSessionRedirecting) return;
  const path = window.location.pathname;
  if (!path.startsWith("/admin") || path.startsWith("/admin/login")) return;
  if (!isAdminSessionError(error)) return;
  void tryRecoverAdminSession().then((recovered) => {
    if (recovered || adminSessionRedirecting) return;
    adminSessionRedirecting = true;
    clearAdminSession();
    toast.error("Session administrateur terminée", { description: "Reconnectez-vous : vous reviendrez sur cette page." });
    window.setTimeout(() => window.location.assign(adminLoginUrl(`${path}${window.location.search}`)), 600);
  });
};

const redirectToLoginIfUnauthorized = (error: unknown) => {
  if (!(error instanceof TRPCClientError)) return;
  if (typeof window === "undefined") return;

  const isUnauthorized = error.message === UNAUTHED_ERR_MSG;

  if (!isUnauthorized) return;
  // Administration : la session perdue est gérée par handleAdminSessionLost (message en français, retour à la page en cours).
  // Ne jamais envoyer un administrateur vers la page de connexion Manus en anglais.
  if (window.location.pathname.startsWith("/admin")) return;

  startLogin();
};

const API_TRANSFORM_RELOAD_KEY = "3m_api_transform_error_reload_attempted";

const recoverFromApiTransformError = () => {
  if (typeof window === "undefined") return;
  try {
    if (sessionStorage.getItem(API_TRANSFORM_RELOAD_KEY)) return;
    sessionStorage.setItem(API_TRANSFORM_RELOAD_KEY, "1");
  } catch {
    return;
  }
  toast.info("Actualisation de la connexion", {
    description: "La réponse du serveur a changé. Actualisation automatique en cours…",
    duration: 4000,
  });
  void clearStaleClientCaches().finally(() => window.location.reload());
};

// Gestionnaire global pour les erreurs de transformation de réponse
const handleResponseError = (error: unknown) => {
  if (typeof window === "undefined") return;
  
  // Erreur de transformation JSON
  if (error instanceof Error && error.message.includes("Unable to transform response")) {
    console.error("[Response Transform Error]", error);
    recoverFromApiTransformError();
    return "Erreur de communication avec le serveur. Veuillez réessayer.";
  }
  
  // Erreur réseau générale
  if (error instanceof Error && (error.message.includes("fetch") || error.message.includes("network"))) {
    console.error("[Network Error]", error);
    window.dispatchEvent(new Event(API_NETWORK_ERROR_EVENT));
    return "Erreur de connexion réseau. Vérifiez votre connexion Internet.";
  }
  
  return null;
};

queryClient.getQueryCache().subscribe(event => {
  if (event.type === "updated" && event.action.type === "error") {
    const error = event.query.state.error;
    handleAdminSessionLost(error);
    redirectToLoginIfUnauthorized(error);
    handleResponseError(error);
    if (error instanceof TRPCClientError) {
      error.message = translateApiErrorMessage(error.message, getCurrentLanguage());
    }
    console.error("[API Query Error]", error);
  }
});

queryClient.getMutationCache().subscribe(event => {
  if (event.type === "updated" && event.action.type === "error") {
    const error = event.mutation.state.error;
    handleAdminSessionLost(error);
    redirectToLoginIfUnauthorized(error);
    handleResponseError(error);
    if (error instanceof TRPCClientError) {
      error.message = translateApiErrorMessage(error.message, getCurrentLanguage());
    }
    console.error("[API Mutation Error]", error);
  }
});

const trpcClient = trpc.createClient({
  links: [
    httpBatchLink({
      url: "/api/trpc",
      // ⚠️ NE JAMAIS RETIRER CETTE LIGNE — obligatoire en tRPC v11 (le
      // transformer se configure sur le lien, pas seulement côté serveur,
      // voir https://trpc.io/docs/migrate-from-v10-to-v11#transformers-are-moved-to-links-breaking).
      // Sans elle : erreur "Unable to transform response from server" sur
      // TOUTES les requêtes (connexion, inscription, réinitialisation...).
      // TypeScript affiche ici une erreur de type connue et sans impact
      // (bug d'inférence de cette version de tRPC) — le comportement runtime
      // est correct et conforme à la documentation officielle.
      // @ts-expect-error - faux positif TypeScript, voir commentaire ci-dessus
      transformer: superjson,
      // Les réponses groupées pouvaient être partielles lorsqu’un endpoint
      // public échouait : tRPC signalait alors « Missing result » ou une
      // transformation impossible pour les autres appels de l’accueil.
      // Une requête par lot isole chaque résultat et laisse React Query
      // réessayer uniquement l’appel concerné.
      maxItems: 1,
      headers() {
        const isAdminRoute = window.location.pathname.startsWith("/admin");
        // 1. Jeton administrateur : uniquement dans l’espace admin, afin de ne
        // jamais écraser le jeton candidat après un rechargement de son espace.
        try {
          // Même ordre que le reste de l'espace admin : le jeton partagé entre onglets (le plus récent) d'abord.
          const adminToken = getAdminSessionToken();
          if (isAdminRoute && adminToken) {
            return { Authorization: `Bearer ${adminToken}`, "X-Admin-Token": adminToken };
          }
        } catch {
          // localStorage unavailable
        }
        // 2. Candidate JWT (email/password auth) — takes priority for candidate routes
        // Vérifie localStorage ET sessionStorage : Login.tsx stocke dans
        // sessionStorage quand "Se souvenir de moi" n'est pas coché (cas par
        // défaut) — sans ce fallback, ces candidats seraient vus comme
        // déconnectés par le serveur dès leur premier appel API.
        try {
          const candidateToken = localStorage.getItem("3m_candidate_token") ?? sessionStorage.getItem("3m_candidate_token");
          if (!isAdminRoute && candidateToken) {
            return { Authorization: `Bearer ${candidateToken}` };
          }
        } catch {
          // localStorage unavailable
        }
        // 3. Preview auto-login fallback: when the browser blocks iframe cookies
        // (Safari ITP / private browsing / WebView), the runtime mirrors the
        // session into sessionStorage so we can forward it as a Bearer token.
        // The regular OAuth cookie flow keeps working and takes priority server-side.
        try {
          const raw = sessionStorage.getItem("manus-cookie");
          if (raw) {
            const prefix = `${COOKIE_NAME}=`;
            const pair = raw.split(";").find(s => s.trim().startsWith(prefix));
            const token = pair?.trim().slice(prefix.length);
            if (token) {
              return { Authorization: `Bearer ${token}` };
            }
          }
        } catch {
          // sessionStorage unavailable
        }
        return {};
      },
      async fetch(input, init) {
        const maxNetworkRetries = 2;
        let lastError: unknown;
        for (let attempt = 0; attempt <= maxNetworkRetries; attempt += 1) {
          try {
            const response = await globalThis.fetch(input, {
              ...(init ?? {}),
              credentials: "include",
              cache: "no-store",
              headers: {
                ...(init?.headers ?? {}),
                Accept: "application/json",
              },
            });
            return normalizeApiResponse(response);
          } catch (error) {
            lastError = error;
            const isTransientNetworkError = error instanceof TypeError || (error instanceof Error && /fetch|network|load failed/i.test(error.message));
            if (!isTransientNetworkError || attempt === maxNetworkRetries) throw error;
            await new Promise((resolve) => window.setTimeout(resolve, attempt === 0 ? 250 : 750));
          }
        }
        throw lastError instanceof Error ? lastError : new Error("Unable to reach the API server.");
      },
    }),
  ],
});

function renderApp() {
  createRoot(document.getElementById("root")!).render(
    <trpc.Provider client={trpcClient} queryClient={queryClient}>
      <QueryClientProvider client={queryClient}>
        <LanguageProvider>
          <App />
        </LanguageProvider>
      </QueryClientProvider>
    </trpc.Provider>
  );

  // Signale que React a pris la main : le CSS peut alors masquer le pré-rendu SEO
  // sans laisser une page blanche pendant le téléchargement du bundle.
  requestAnimationFrame(() => {
    clearChunkReloadAttempt();
    document.documentElement.classList.add("app-ready");
    document.documentElement.classList.remove("app-boot-slow");
  });

  // Les autres pages publiques importantes sont téléchargées pendant les temps morts : un clic dans le menu ne dépend
  // alors plus du réseau, comme lorsqu’elles faisaient partie du lot d’entrée.
  prefetchRoutesWhenIdle(INITIAL_ROUTE_PRELOADS);
}

// La page de l’URL d’arrivée est téléchargée AVANT le premier rendu : l’indicateur de démarrage (puis le pré-rendu SEO si
// c’est lent) reste affiché, et la page apparaît directement, sans écran « Chargement… » intermédiaire. Attente plafonnée :
// au-delà, React démarre quand même et la page passe par la récupération habituelle des pages différées.
void preloadRouteForPath(INITIAL_ROUTE_PRELOADS, window.location.pathname, INITIAL_ROUTE_PRELOAD_MAX_WAIT_MS).finally(renderApp);
