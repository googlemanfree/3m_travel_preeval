import { ComponentProps, ComponentType, LazyExoticComponent, createElement, lazy, useState } from "react";

export const LAZY_PAGE_TIMEOUT_MS = 15_000;
export const CHUNK_RELOAD_NOTICE_KEY = "3m_chunk_reload_notice";
export const CHUNK_RELOAD_FLAG_KEY = "3m_chunk_error_reload_attempted";

export async function clearStaleClientCaches(): Promise<void> {
  if (typeof window === "undefined") return;
  try {
    const registrations = await navigator.serviceWorker?.getRegistrations?.();
    await Promise.all((registrations ?? []).map((registration) => registration.unregister()));
  } catch {
    // Une politique de navigateur peut bloquer la gestion des service workers.
  }
  try {
    const keys = await caches.keys();
    await Promise.all(keys.map((key) => caches.delete(key)));
  } catch {
    // Le chargement peut continuer même si Cache Storage est indisponible.
  }
}

/** Re-fetch the HTML shell after a stale/missing lazy chunk. */
export async function reloadAfterChunkFailure(): Promise<void> {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.setItem(CHUNK_RELOAD_NOTICE_KEY, "network");
  } catch {
    // Le rechargement reste possible si le stockage est indisponible.
  }
  await clearStaleClientCaches();
  const url = new URL(window.location.href);
  url.searchParams.set("__chunk_recovery", String(Date.now()));
  window.location.replace(url.toString());
}

export function clearChunkReloadAttempt(): void {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.removeItem(CHUNK_RELOAD_FLAG_KEY);
  } catch {
    // Le stockage peut être indisponible en navigation privée.
  }
  const url = new URL(window.location.href);
  if (!url.searchParams.has("__chunk_recovery")) return;
  url.searchParams.delete("__chunk_recovery");
  window.history.replaceState(window.history.state, "", url.toString());
}
const LAZY_PAGE_TIMEOUT_MESSAGE =
  "Failed to fetch dynamically imported module: page load timed out after 15000ms";

type LazyModule<T extends ComponentType<unknown>> = { default: T };
type LazyLoader<T extends ComponentType<unknown>> = () => Promise<LazyModule<T>>;

/**
 * Charge un module de page avec un délai maximal et des nouvelles tentatives : une coupure réseau passagère ou un
 * module lent ne remonte pas directement comme un écran d’erreur.
 */
async function loadWithTimeout<M>(loader: () => Promise<M>, timeoutMs: number, retries: number): Promise<M> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      let timeoutId: ReturnType<typeof setTimeout> | undefined;
      const timeout = new Promise<never>((_, reject) => {
        timeoutId = setTimeout(() => {
          reject(new Error(LAZY_PAGE_TIMEOUT_MESSAGE));
        }, timeoutMs);
      });

      const mod = await Promise.race([loader(), timeout]);
      if (timeoutId !== undefined) clearTimeout(timeoutId);
      return mod;
    } catch (err) {
      lastError = err;
      if (attempt < retries) {
        // Attente courte exponentielle avant de retenter
        await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
      }
    }
  }
  throw lastError;
}

/**
 * Wraps a React.lazy loader with a finite timeout and automatic retry logic
 * to prevent transient chunk load failures or network timeouts from throwing
 * unhandled "Oops" error screens to the user.
 */
export function lazyWithTimeout<T extends ComponentType<unknown>>(
  loader: LazyLoader<T>,
  timeoutMs = LAZY_PAGE_TIMEOUT_MS,
  retries = 2,
): LazyExoticComponent<T> {
  return lazy(() => loadWithTimeout(loader, timeoutMs, retries));
}

/** Page publique chargée à part, mais préchargeable avant le premier rendu et pendant les temps morts du navigateur. */
export type LazyRoutePage<T extends ComponentType<any>> = ComponentType<ComponentProps<T>> & {
  /** Télécharge le module de la page ; ne rejette jamais (un échec sera repris au rendu par la récupération habituelle). */
  preload: () => Promise<void>;
};

/**
 * Page publique sortie du lot JavaScript d’entrée, sans perdre la garantie « jamais de page blanche » :
 * - main.tsx précharge la page de l’URL d’arrivée AVANT le premier rendu React : pendant ce temps, l’indicateur de
 *   démarrage puis (si c’est lent) le pré-rendu SEO restent affichés, et la page s’affiche ensuite directement, sans
 *   écran « Chargement… » intermédiaire ;
 * - les autres pages publiques importantes sont préchargées quand le navigateur est inactif, pour qu’un clic dans le
 *   menu ne dépende pas d’un téléchargement ;
 * - si le module manque malgré tout, le chargement passe par le même délai, les mêmes tentatives et la même
 *   récupération (rechargement propre) que toutes les autres pages différées.
 */
export function lazyRoutePage<T extends ComponentType<any>>(
  loader: () => Promise<{ default: T }>,
  timeoutMs = LAZY_PAGE_TIMEOUT_MS,
  retries = 2,
): LazyRoutePage<T> {
  let loaded: T | undefined;
  let pending: Promise<{ default: T }> | undefined;
  const load = () =>
    (pending ??= loadWithTimeout(loader, timeoutMs, retries).then(
      (mod) => {
        loaded = mod.default;
        return mod;
      },
      (error) => {
        // Un échec ne doit pas rester mémorisé : le prochain rendu ou préchargement retente.
        pending = undefined;
        throw error;
      },
    ));
  const Lazy = lazy(load);
  function RoutePage(props: ComponentProps<T>) {
    // Choix figé au montage : basculer de Lazy vers le composant direct pendant la vie de la page la remonterait.
    const [Direct] = useState<T | undefined>(() => loaded);
    return createElement((Direct ?? Lazy) as ComponentType<ComponentProps<T>>, props);
  }
  RoutePage.preload = () => load().then(
    () => undefined,
    () => undefined,
  );
  return RoutePage as LazyRoutePage<T>;
}

type RoutePreload = readonly [pattern: string, page: { preload: () => Promise<void> }];

/** Vrai si `pathname` correspond au motif de route (« /destinations/:countryId »), barre finale tolérée. */
export function routePatternMatches(pattern: string, pathname: string): boolean {
  const split = (value: string) => value.replace(/\/+$/, "").split("/").filter(Boolean);
  const expected = split(pattern);
  const actual = split(pathname);
  if (expected.length !== actual.length) return false;
  return expected.every((segment, index) => segment.startsWith(":") || segment === actual[index]);
}

/** Précharge la page de l’URL d’arrivée, sans jamais attendre plus de `maxWaitMs`. */
export function preloadRouteForPath(routes: readonly RoutePreload[], pathname: string, maxWaitMs: number): Promise<void> {
  const match = routes.find(([pattern]) => routePatternMatches(pattern, pathname));
  if (!match) return Promise.resolve();
  return Promise.race([match[1].preload(), new Promise<void>((resolve) => setTimeout(resolve, maxWaitMs))]);
}

export type NetworkHint = { saveData?: boolean; effectiveType?: string } | undefined;
/**
 * Pages préchargées sur un réseau 3G (fréquent en Afrique centrale) : seulement les étapes du parcours principal
 * (créer un compte, contact, visa travail, visa études). Le reste se charge au clic. Sur 4G / Wi-Fi, tout est préchargé.
 */
export const PREFETCH_3G_PATHS: readonly string[] = ["/register", "/contact", "/travail", "/etudes"];

/** Politique de préchargement selon le réseau annoncé par le navigateur : rien en économie de données ou 2G, l'essentiel en 3G. */
export function prefetchPolicy(connection: NetworkHint): "none" | "priority" | "all" {
  if (connection?.saveData || connection?.effectiveType === "slow-2g" || connection?.effectiveType === "2g") return "none";
  if (connection?.effectiveType === "3g") return "priority";
  return "all";
}

/**
 * Précharge les pages publiques importantes une fois la page affichée et le navigateur inactif, une par une pour ne pas
 * concurrencer les images. Rien n’est préchargé en mode « économie de données » ou en 2G ; en 3G, seulement le parcours principal
 * (environ 230 Ko compressés économisés par première visite, mesure du 2026-12-11, voir PREFETCH_3G_PATHS).
 */
export function prefetchRoutesWhenIdle(routes: readonly RoutePreload[]): void {
  if (typeof window === "undefined") return;
  const policy = prefetchPolicy((navigator as Navigator & { connection?: NetworkHint }).connection);
  if (policy === "none") return;
  const selected = policy === "priority" ? routes.filter(([pattern]) => PREFETCH_3G_PATHS.includes(pattern)) : routes;
  const pages = Array.from(new Set(selected.map(([, page]) => page)));
  const idle = (callback: () => void) => {
    const requestIdle = (window as Window & { requestIdleCallback?: (cb: () => void, options?: { timeout: number }) => number }).requestIdleCallback;
    if (requestIdle) requestIdle(callback, { timeout: 5000 });
    else setTimeout(callback, 1500);
  };
  const next = () => {
    const page = pages.shift();
    if (!page) return;
    void page.preload().then(() => idle(next));
  };
  const start = () => setTimeout(() => idle(next), 2500);
  if (document.readyState === "complete") start();
  else window.addEventListener("load", start, { once: true });
}
