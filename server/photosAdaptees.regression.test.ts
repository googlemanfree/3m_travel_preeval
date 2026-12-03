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

describe("page Canada : photos hébergées par le site (plus de dépendance au serveur Manus)", () => {
  const page = src("client/src/pages/Canada.tsx");

  it("n'utilise plus aucune image /manus-storage et déclare srcSet + dimensions", () => {
    expect(page).not.toContain("/manus-storage/");
    for (const name of ["canada-toronto-skyline", "canada-etudiants-campus", "canada-montagnes-rocheuses"]) {
      expect(page, name).toContain(`/photos-canada/${name}.jpg`);
      expect(page, name).toContain(`photoSrcSet("/photos-canada/${name}.jpg")`);
    }
    expect(page).toContain("srcSet={photoSrcSet(item.src)}");
  });

  it("les trois photos ont été rapatriées en 1280 px, légères, avec leurs versions 480 et 800 px", () => {
    for (const name of ["canada-toronto-skyline", "canada-etudiants-campus", "canada-montagnes-rocheuses"]) {
      const jpg = statSync(join(PUBLIC, "photos-canada", `${name}.jpg`)).size;
      expect(jpg, name).toBeLessThan(200 * 1024);
      expect(statSync(join(PUBLIC, "photos-canada", `${name}-480.webp`)).size).toBeLessThan(30 * 1024);
      expect(statSync(join(PUBLIC, "photos-canada", `${name}-800.webp`)).size).toBeLessThan(70 * 1024);
    }
  });
});
