import { readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { composePublicPrerender } from "./publicPrerender";

const root = resolve(__dirname, "..");
const read = (file: string) => readFileSync(resolve(root, file), "utf8");
const size = (file: string) => statSync(resolve(root, file)).size;

describe("photos d'en-tête des fiches procédure et e-visa", () => {
  it("utilisent les versions réduites (srcset) des photos hébergées", () => {
    for (const file of ["client/src/pages/CountryDetailPage.tsx", "client/src/pages/EvisaDetailPage.tsx"]) {
      const source = read(file);
      expect(source, file).toContain('import { photoSrcSet } from "@/lib/responsivePhoto"');
      expect(source, file).toMatch(/srcSet=\{photoSrcSet\((procedureImage|heroImage)\)\}/);
      expect(source, file).toContain('sizes="(max-width: 1024px) 100vw, 1024px"');
    }
    // La source « mobile » prime sur l'image : elle doit aussi proposer les versions réduites (sinon le JPEG complet reste servi).
    expect(read("client/src/pages/CountryDetailPage.tsx")).toContain("srcSet={photoSrcSet(procedureMobileImage) ?? procedureMobileImage}");
  });
});

describe("photos d'hôtel et en-tête CRS hébergés en WebP réduit", () => {
  const hotel = read("client/src/components/ThreeMBookingExperience.tsx");
  const crs = read("client/src/pages/CanadaCrsPage.tsx");

  it("plus aucune image de 3 000 px via /manus-storage pour ces vignettes", () => {
    expect(hotel).not.toContain("/manus-storage/hotel-");
    expect(crs).not.toContain("/manus-storage/canada-hero-original");
  });

  it("les vignettes d'hôtel sont différées, avec srcset 480/800", () => {
    expect(hotel).toContain('loading="lazy"');
    expect(hotel).toContain('decoding="async"');
    expect(hotel).toContain("-480.webp 480w");
    expect(hotel).toContain("-800.webp 800w");
  });

  it("les fichiers existent et restent légers", () => {
    for (const name of ["hotel-pool", "hotel-suite", "hotel-breakfast"]) {
      expect(size(`client/public/photos-services/${name}-480.webp`), name).toBeLessThan(60 * 1024);
      expect(size(`client/public/photos-services/${name}-800.webp`), name).toBeLessThan(110 * 1024);
    }
    expect(size("client/public/photos-services/canada-hero-original-800.webp")).toBeLessThan(60 * 1024);
    expect(size("client/public/photos-services/canada-hero-original-1280.webp")).toBeLessThan(110 * 1024);
    expect(crs).toContain("/photos-services/canada-hero-original-1280.webp");
    expect(crs).toContain('loading="lazy"');
  });
});

describe("préchargement du héros de l'accueil", () => {
  const template = read("client/index.html");

  it("le gabarit précharge le héros (accueil)", () => {
    expect(template).toContain('rel="preload" as="image" href="/photos-accueil/3m-hero-real-woman-man_f9790b0e.webp"');
  });

  it("l'accueil garde les deux préchargements, les autres pages aucun", () => {
    const home = composePublicPrerender(template, "/").html;
    expect(home).toContain("/photos-accueil/3m-hero-real-woman-man-mobile_335e606e.webp");
    expect(home).toContain("/photos-accueil/3m-hero-real-woman-man_f9790b0e.webp");
    for (const path of ["/tarifs", "/contact", "/procedures/france-etudes", "/canada", "/en"]) {
      const html = composePublicPrerender(template, path).html;
      expect(html, path).not.toContain("/photos-accueil/");
      expect(html, path).toContain('rel="preload" as="font"');
    }
  });
});

describe("publication Facebook affichée au clic", () => {
  const canada = read("client/src/pages/Canada.tsx");
  const embed = read("client/src/components/FacebookPostOnDemand.tsx");

  it("la page Canada n'inclut plus d'iframe Facebook directe", () => {
    expect(canada).not.toContain("<iframe");
    expect(canada).toContain("<FacebookPostOnDemand");
    expect(canada).not.toContain("peut nécessiter l’activation des contenus externes");
  });

  it("l'iframe n'existe qu'après le clic, avec un lien direct et sans web-share", () => {
    expect(embed).toContain("useState(false)");
    expect(embed.indexOf("{shown ? (")).toBeGreaterThan(0);
    expect(embed.indexOf("<iframe")).toBeGreaterThan(embed.indexOf("{shown ? ("));
    expect(embed).toContain("Afficher la publication Facebook");
    expect(embed).toContain('rel="noopener noreferrer"');
    expect(embed).not.toContain("web-share");
    expect(embed).not.toContain("loading=\"lazy\"");
  });
});

describe("contrôle après publication : budget d'images", () => {
  it("vérifie 150 Ko par image et l'absence de Facebook avant clic", () => {
    const script = read("scripts/post-publish-check.mjs");
    expect(script).toContain("MAX_IMAGE_KB = 150");
    expect(script).toContain("requête(s) Facebook sans clic");
    expect(script).toContain("Playwright n'est pas installé");
  });
});
