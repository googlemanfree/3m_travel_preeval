import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { isIosDevice, isIosNonSafari, storesForDevice, testflightUrl } from "../shared/mobileApp";

const read = (p: string) => readFileSync(resolve(__dirname, "..", p), "utf8");
const IPHONE_SAFARI = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
const IPHONE_CHROME = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/120.0.6099.119 Mobile/15E148 Safari/604.1";

describe("Série 33 : parcours iPhone", () => {
  it("reconnaît l'iPhone et distingue Safari des autres navigateurs iOS", () => {
    expect(isIosDevice(IPHONE_SAFARI)).toBe(true);
    expect(isIosDevice("Mozilla/5.0 (Linux; Android 14)")).toBe(false);
    expect(isIosNonSafari(IPHONE_SAFARI)).toBe(false);
    expect(isIosNonSafari(IPHONE_CHROME)).toBe(true);
    expect(storesForDevice(IPHONE_SAFARI)).toEqual(["ios"]);
  });

  it("n'accepte qu'un vrai lien public TestFlight", () => {
    expect(testflightUrl("")).toBeNull();
    expect(testflightUrl("https://testflight.apple.com/join/AbC123xy")).toBe("https://testflight.apple.com/join/AbC123xy");
    expect(testflightUrl("http://testflight.apple.com/join/AbC123xy")).toBeNull();
    expect(testflightUrl("https://testflight.apple.com.evil.example/join/AbC123xy")).toBeNull();
    expect(testflightUrl("https://evil.example/join/AbC123xy")).toBeNull();
    expect(testflightUrl("https://testflight.apple.com/autre/AbC123xy")).toBeNull();
    expect(testflightUrl("javascript:alert(1)")).toBeNull();
  });

  it("le pied de page guide l'iPhone (écran d'accueil + TestFlight si disponible), en FR et EN", () => {
    const block = read("client/src/components/AppDownloadBlock.tsx");
    expect(block).toContain('store === "ios" && !url && isIosDevice(userAgent)');
    expect(block).toContain("testflightUrl()");
    expect(block).toContain("Sur l’écran d’accueil");
    expect(block).toContain("Add to Home Screen");
    expect(block).toContain("Ouvrez ce site dans Safari.");
    expect(block).toContain("if (isNativeApp()) return null;");
  });

  it("le site se comporte comme une application une fois ajouté à l'écran d'accueil", () => {
    const html = read("client/index.html");
    expect(html).toContain('name="apple-mobile-web-app-capable" content="yes"');
    expect(html).toContain('name="apple-mobile-web-app-title"');
    expect(html).toContain('rel="apple-touch-icon" sizes="180x180"');
    const manifest = JSON.parse(read("client/public/manifest.json"));
    expect(manifest.display).toBe("standalone");
  });

  it("le guide de publication explique comment obtenir le lien public TestFlight", () => {
    const guide = read("mobile/PUBLICATION.md");
    expect(guide).toContain("TESTFLIGHT_URL");
  });
});
