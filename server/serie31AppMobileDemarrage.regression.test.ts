import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Régression : dans la WebView de l'application, `window.Capacitor.Plugins.PushNotifications.addListener(...)` ne renvoie
 * pas toujours une Promise. L'ancien code appelait `.catch` dessus au démarrage : TypeError non interceptée, React ne
 * montait jamais et l'application restait sur le HTML statique (« s'installe mais ne s'ouvre pas »).
 */
describe("Série 31 : le pont natif ne bloque jamais le démarrage du site", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  async function charger(addListener: (...args: unknown[]) => unknown) {
    vi.stubGlobal("window", {
      Capacitor: { isNativePlatform: () => true, getPlatform: () => "android", Plugins: { PushNotifications: { addListener } } },
      location: { pathname: "/", search: "", assign: vi.fn() },
    });
    return import("../client/src/lib/nativePush");
  }

  it("ne lève pas quand addListener renvoie un objet sans .catch (WebView Android)", async () => {
    const mod = await charger(() => ({ remove: () => undefined }));
    expect(() => mod.installNativePushRouting()).not.toThrow();
  });

  it("ne lève pas quand addListener renvoie undefined ou lève lui-même", async () => {
    const a = await charger(() => undefined);
    expect(() => a.installNativePushRouting()).not.toThrow();
    vi.resetModules();
    const b = await charger(() => { throw new Error("plugin indisponible"); });
    expect(() => b.installNativePushRouting()).not.toThrow();
  });

  it("ne lève pas quand la promesse est rejetée", async () => {
    const mod = await charger(() => Promise.reject(new Error("refusé")));
    expect(() => mod.installNativePushRouting()).not.toThrow();
    await new Promise((r) => setTimeout(r, 0));
  });

  it("branche bien l'écoute quand tout fonctionne", async () => {
    const addListener = vi.fn(() => Promise.resolve({ remove: () => Promise.resolve() }));
    const mod = await charger(addListener);
    mod.installNativePushRouting();
    expect(addListener).toHaveBeenCalledWith("pushNotificationActionPerformed", expect.any(Function));
  });

  it("main.tsx protège l'appel au démarrage", () => {
    const main = readFileSync(resolve(__dirname, "../client/src/main.tsx"), "utf8");
    expect(main).toMatch(/try\s*\{\s*installNativePushRouting\(\);\s*\}\s*catch/);
  });

  it("l'application avertit quand la WebView du téléphone est trop ancienne", () => {
    const java = readFileSync(resolve(__dirname, "../mobile/android/app/src/main/java/com/mtravelagency/app/MainActivity.java"), "utf8");
    expect(java).toMatch(/MIN_WEBVIEW_MAJOR\s*=\s*111/);
    expect(java).toContain("com.google.android.webview");
    expect(java).toMatch(/try\s*\{\s*warnIfWebViewTooOld\(\);\s*\}\s*catch/);
  });

  it("les builds de publication chargent toujours le site officiel par défaut", () => {
    const cfg = readFileSync(resolve(__dirname, "../mobile/capacitor.config.ts"), "utf8");
    expect(cfg).toContain('process.env.CAP_SERVER_URL || "https://www.3mtravelagency.com"');
    const release = readFileSync(resolve(__dirname, "../.github/workflows/mobile-release.yml"), "utf8");
    expect(release).not.toContain("CAP_SERVER_URL");
  });
});
