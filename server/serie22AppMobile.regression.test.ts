import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Série 22 : application mobile (Capacitor) autour du site officiel.
 * Garde-fous : identifiant unique sur les 3 plateformes, URL du site,
 * permissions des documents/notifications, page de secours hors ligne,
 * et aucun secret de signature dans le dépôt.
 */
const root = path.resolve(import.meta.dirname, "..");
const read = (p: string) => readFileSync(path.join(root, p), "utf8");

describe("Application mobile iOS + Android", () => {
  const config = read("mobile/capacitor.config.ts");

  it("charge le site officiel et reste limité à ses domaines", () => {
    // Sans CAP_SERVER_URL (builds de publication), l'adresse chargée est le site officiel ; la variable ne sert qu'aux tests.
    expect(config).toContain('const SITE_URL = process.env.CAP_SERVER_URL || "https://www.3mtravelagency.com";');
    expect(config).toContain("url: SITE_URL,");
    expect(config).toContain('allowNavigation: ["www.3mtravelagency.com", "3mtravelagency.com", new URL(SITE_URL).host]');
    expect(config).toContain("cleartext: false");
  });

  it("utilise le même identifiant d'application partout", () => {
    expect(config).toContain('appId: "com.mtravelagency.app"');
    expect(read("mobile/android/app/build.gradle")).toContain('applicationId "com.mtravelagency.app"');
    expect(read("mobile/ios/App/App.xcodeproj/project.pbxproj")).toContain(
      "PRODUCT_BUNDLE_IDENTIFIER = com.mtravelagency.app;",
    );
  });

  it("déclare les permissions nécessaires aux documents et aux alertes", () => {
    const manifest = read("mobile/android/app/src/main/AndroidManifest.xml");
    for (const p of ["INTERNET", "ACCESS_NETWORK_STATE", "CAMERA", "POST_NOTIFICATIONS"]) {
      expect(manifest).toContain(`android.permission.${p}`);
    }
    expect(manifest).toContain('android:allowBackup="false"');
    const plist = read("mobile/ios/App/App/Info.plist");
    expect(plist).toContain("NSCameraUsageDescription");
    expect(plist).toContain("NSPhotoLibraryUsageDescription");
    expect(plist).toContain("ITSAppUsesNonExemptEncryption");
  });

  it("garde une page de secours hors ligne et les icônes générées", () => {
    expect(existsSync(path.join(root, "mobile/www/index.html"))).toBe(true);
    expect(read("mobile/www/index.html")).toContain("Réessayer");
    expect(existsSync(path.join(root, "mobile/resources/icon.png"))).toBe(true);
    expect(existsSync(path.join(root, "mobile/android/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png"))).toBe(true);
    expect(existsSync(path.join(root, "mobile/ios/App/App/Assets.xcassets/AppIcon.appiconset"))).toBe(true);
  });

  it("exclut les secrets de signature et de notifications du dépôt", () => {
    const ignore = read("mobile/.gitignore");
    for (const s of ["*.keystore", "*.jks", "google-services.json", "GoogleService-Info.plist", "*.p8", "*.p12"]) {
      expect(ignore).toContain(s);
    }
  });

  it("n'alourdit pas le site : l'application vit dans mobile/, hors du build web", () => {
    const rootPkg = JSON.parse(read("package.json"));
    const deps = { ...rootPkg.dependencies, ...rootPkg.devDependencies };
    expect(Object.keys(deps).some(d => d.startsWith("@capacitor/"))).toBe(false);
    expect(read("tsconfig.json")).not.toContain("mobile");
  });
});
