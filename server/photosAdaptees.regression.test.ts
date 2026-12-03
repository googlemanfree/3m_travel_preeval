import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DEFAULT_PHOTO_SIZES, photoSrcSet } from "../client/src/lib/responsivePhoto";

const PUBLIC = join(__dirname, "..", "client", "public");
const DIRS = ["photos-pays", "photos-canada"];
const src = (p: string) => readFileSync(join(__dirname, "..", p), "utf8");

describe("photos adaptées à l'écran (srcset)", () => {
  it("chaque photo JPEG a ses versions 480 px et 800 px, nettement plus légères", () => {
    let count = 0;
    for (const dir of DIRS) {
      for (const f of readdirSync(join(PUBLIC, dir)).filter((n) => n.endsWith(".jpg"))) {
        const base = join(PUBLIC, dir, f.slice(0, -4));
        const original = statSync(join(PUBLIC, dir, f)).size;
        const small = statSync(`${base}-480.webp`).size;
        const medium = statSync(`${base}-800.webp`).size;
        expect(small, `${f} : 480 px`).toBeLessThan(original * 0.5);
        expect(small).toBeLessThan(80 * 1024);
        expect(medium).toBeLessThan(original);
        count++;
      }
    }
    expect(count).toBeGreaterThan(90);
  });

  it("photoSrcSet ne concerne que les photos hébergées (aucun effet sur les autres images)", () => {
    expect(photoSrcSet("/photos-pays/etudes-france-1.jpg")).toBe(
      "/photos-pays/etudes-france-1-480.webp 480w, /photos-pays/etudes-france-1-800.webp 800w, /photos-pays/etudes-france-1.jpg 1100w",
    );
    expect(photoSrcSet("/photos-canada/canada-vancouver.jpg")).toContain("canada-vancouver-480.webp 480w");
    expect(photoSrcSet("https://exemple.org/photo.jpg")).toBeUndefined();
    expect(photoSrcSet("/logo-3m.webp")).toBeUndefined();
    expect(photoSrcSet(undefined)).toBeUndefined();
    expect(DEFAULT_PHOTO_SIZES).toBe("100vw");
  });

  it("les composants photo utilisent srcSet + sizes, et les grilles précisent leur largeur", () => {
    expect(src("client/src/components/PremiumCoverImage.tsx")).toMatch(/srcSet=\{photoSrcSet\(src\)\}/);
    expect(src("client/src/components/CountryPhotoGallery.tsx")).toMatch(/srcSet=\{photoSrcSet\(photo\.src\)\}/);
    for (const f of ["DestinationsShowcaseSection", "IllustrativeDestinationStrip", "ServicesOverviewSection"]) {
      expect(src(`client/src/components/${f}.tsx`), f).toMatch(/sizes="\(max-width/);
    }
  });
});
