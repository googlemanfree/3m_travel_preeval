import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { ANDROID_APK } from "../shared/mobileApp";

const root = resolve(__dirname, "..");
const read = (p: string) => readFileSync(resolve(root, p), "utf8");

describe("Série 32 : téléchargement de l'application Android depuis le site", () => {
  const apkPath = resolve(root, "client/public", ANDROID_APK.path.replace(/^\//, ""));

  it("le fichier proposé existe, est une archive APK et pèse moins de 25 Mo", () => {
    const data = readFileSync(apkPath);
    expect(data.subarray(0, 2).toString()).toBe("PK");
    expect(statSync(apkPath).size).toBeLessThan(25 * 1024 * 1024);
    expect(ANDROID_APK.path).toMatch(/^\/telechargements\/[a-z0-9-]+\.apk$/);
  });

  it("l'empreinte et la taille affichées correspondent exactement au fichier", () => {
    const data = readFileSync(apkPath);
    expect(ANDROID_APK.sha256).toBe(createHash("sha256").update(data).digest("hex"));
    expect(ANDROID_APK.sizeMb).toBeCloseTo(statSync(apkPath).size / 1024 / 1024, 0);
  });

  it("l'APK charge le site officiel (jamais une adresse de test)", () => {
    const text = readFileSync(apkPath).toString("latin1");
    expect(text).toContain("assets/capacitor.config.json");
    expect(text).not.toContain("railway.app");
  });

  it("le serveur le renvoie en téléchargement, non indexé, avec un cache d'une minute", () => {
    const vite = read("server/_core/vite.ts");
    expect(vite).toContain('.endsWith(".apk")');
    expect(vite).toContain("application/vnd.android.package-archive");
    expect(vite).toMatch(/Content-Disposition",\s*`attachment/);
    expect(vite).toContain('"X-Robots-Tag", "noindex"');
    expect(vite).toMatch(/Cache-Control", "public, max-age=60, must-revalidate"/);
  });

  it("le service worker laisse passer le téléchargement sans le mettre en cache", () => {
    expect(read("client/public/sw.js")).toContain("pathname.startsWith('/telechargements/')");
  });

  it("le pied de page propose le fichier sur tous les appareils (hors iPhone et hors application), avec mode d'emploi", () => {
    const block = read("client/src/components/AppDownloadBlock.tsx");
    expect(block).toContain("if (isNativeApp()) return null;");
    expect(block).toMatch(/const apkAvailable = ANDROID_APK\.sizeMb > 0\s*&&\s*!mobileAppStoreUrl\("android"\)/);
    expect(block).not.toContain("/Android/i.test(userAgent) && ANDROID_APK");
    expect(block).toContain("href={ANDROID_APK.path}");
    expect(block).toContain("download");
    expect(block).toContain("autorisez l’installation depuis cette source");
    expect(block).toContain("allow installation from this source");
    expect(block).toContain("ANDROID_APK.sha256");
  });

  it("le script de mise à jour refuse un fichier qui n'est pas un APK", () => {
    const script = read("scripts/update-android-apk.mjs");
    expect(script).toContain('toString() !== "PK"');
    expect(script).toContain("createHash(\"sha256\")");
  });
});
