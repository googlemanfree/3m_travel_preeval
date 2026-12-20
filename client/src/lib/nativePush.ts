/**
 * Pont avec les notifications natives de l'application mobile (Capacitor). Le site est chargé dans l'application : les
 * extensions natives sont donc exposées par `window.Capacitor.Plugins`, sans rien embarquer dans le site web. Hors de
 * l'application, tout est inactif (`isNativeApp()` vaut false).
 */
type PermissionState = "granted" | "denied" | "prompt" | "prompt-with-rationale";
type PushPlugin = {
  checkPermissions(): Promise<{ receive: PermissionState }>;
  requestPermissions(): Promise<{ receive: PermissionState }>;
  register(): Promise<void>;
  addListener(event: "registration", listener: (token: { value: string }) => void): Promise<{ remove(): Promise<void> }>;
  addListener(event: "registrationError", listener: (error: { error: string }) => void): Promise<{ remove(): Promise<void> }>;
  addListener(event: "pushNotificationActionPerformed", listener: (action: { notification: { data?: { path?: string } } }) => void): Promise<{ remove(): Promise<void> }>;
};
type CapacitorGlobal = { isNativePlatform?: () => boolean; getPlatform?: () => string; Plugins?: { PushNotifications?: PushPlugin } };

const capacitor = (): CapacitorGlobal | undefined => (typeof window === "undefined" ? undefined : (window as unknown as { Capacitor?: CapacitorGlobal }).Capacitor);

export const isNativeApp = (): boolean => Boolean(capacitor()?.isNativePlatform?.());
export const nativePlatform = (): "ios" | "android" | null => {
  const platform = capacitor()?.getPlatform?.();
  return platform === "ios" || platform === "android" ? platform : null;
};
const plugin = (): PushPlugin | undefined => (isNativeApp() ? capacitor()?.Plugins?.PushNotifications : undefined);

export const nativePushAvailable = (): boolean => Boolean(plugin() && nativePlatform());

/** Chemin interne sûr à ouvrir au toucher d'une alerte : jamais une adresse externe ni protocole-relatif. */
export const safeNotificationPath = (value: unknown): string | null =>
  typeof value === "string" && value.startsWith("/") && !value.startsWith("//") ? value.slice(0, 300) : null;

/** Au toucher d'une alerte, ouvre la page indiquée. À appeler une fois au démarrage ; sans effet hors application. */
export function installNativePushRouting(): void {
  // Ne doit JAMAIS faire échouer le démarrage du site : cette fonction s'exécute avant le montage de React. Dans la WebView
  // de l'application, `addListener` ne renvoie pas toujours une vraie Promise (pas de `.catch`) : l'exception non
  // interceptée laissait l'application sur le HTML statique du pré-rendu, sans aucune interaction.
  try {
    const push = plugin();
    if (!push) return;
    const handle: unknown = push.addListener("pushNotificationActionPerformed", (action) => {
      const path = safeNotificationPath(action.notification?.data?.path);
      if (path && window.location.pathname + window.location.search !== path) window.location.assign(path);
    });
    void Promise.resolve(handle).catch(() => undefined);
  } catch {
    /* alertes indisponibles : le site continue de fonctionner normalement */
  }
}

export async function pushPermissionState(): Promise<PermissionState | "unavailable"> {
  const push = plugin();
  if (!push) return "unavailable";
  try {
    return (await push.checkPermissions()).receive;
  } catch {
    return "unavailable";
  }
}

/**
 * Demande l'autorisation au système si besoin (`prompt: true`, uniquement après un geste du candidat), puis récupère le jeton
 * de l'appareil et le transmet à `onToken`. Renvoie l'état final de l'autorisation.
 */
export async function enableNativePush(onToken: (token: string, platform: "ios" | "android") => void | Promise<void>, options: { prompt: boolean }): Promise<PermissionState | "unavailable"> {
  const push = plugin();
  const platform = nativePlatform();
  if (!push || !platform) return "unavailable";
  try {
    let state = (await push.checkPermissions()).receive;
    if (state !== "granted" && options.prompt) state = (await push.requestPermissions()).receive;
    if (state !== "granted") return state;
    await push.addListener("registration", (token) => { void onToken(token.value, platform); });
    await push.register();
    return "granted";
  } catch {
    return "unavailable";
  }
}
