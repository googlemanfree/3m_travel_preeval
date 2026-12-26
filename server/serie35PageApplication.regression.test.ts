import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { PUBLIC_PAGES } from "./publicPrerender";
import { ANDROID_APK } from "../shared/mobileApp";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

describe("série 35 : page publique /application", () => {
  it("la page est une route publique, pré-rendue et dans le plan du site", () => {
    expect(read("client/src/App.tsx")).toContain('<Route path={"/application"} component={ApplicationMobile} />');
    expect(PUBLIC_PAGES["/application"]?.title).toContain("Application mobile");
    expect(read("client/src/pages/Sitemap.tsx")).toContain('href: "/application"');
  });

  it("le bouton Android est visible sur tous les appareils, sans condition de téléphone", () => {
    const page = read("client/src/pages/ApplicationMobile.tsx");
    expect(page).toContain("href={ANDROID_APK.path}");
    expect(page).not.toMatch(/navigator\.userAgent|\/Android\/i/);
    expect(page).toContain("ANDROID_APK.sha256");
  });

  it("un code QR de la page permet de poursuivre sur le téléphone depuis un ordinateur", () => {
    const page = read("client/src/pages/ApplicationMobile.tsx");
    expect(page).toContain('https://www.3mtravelagency.com/application');
    expect(page).toContain("toDataURL");
  });

  it("l'iPhone a son mode d'emploi, et les boutons des magasins passent par les adresses contrôlées", () => {
    const page = read("client/src/pages/ApplicationMobile.tsx");
    expect(page).toContain("app-page-ios-steps");
    expect(page).toContain('mobileAppStoreUrl("android")');
    expect(page).toContain('mobileAppStoreUrl("ios")');
    expect(page).toContain("testflightUrl()");
  });

  it("le pied de page renvoie vers la page, en français et en anglais", () => {
    const block = read("client/src/components/AppDownloadBlock.tsx");
    expect(block).toContain('href={fr ? "/application" : "/en/application"}');
    expect(block).toContain("Toutes les options d’installation");
    expect(block).toContain("All installation options");
  });

  it("le fichier annoncé existe à la bonne taille", () => {
    const bytes = readFileSync(new URL(`../client/public${ANDROID_APK.path}`, import.meta.url)).length;
    expect(Math.round((bytes / 1024 / 1024) * 10) / 10).toBe(ANDROID_APK.sizeMb);
  });
});
