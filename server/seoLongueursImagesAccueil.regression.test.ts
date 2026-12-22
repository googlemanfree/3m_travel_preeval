import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { PUBLIC_PAGES } from "./publicPrerender";

describe("SEO : titres et descriptions des pages publiques indexables", () => {
  const pages = Object.entries(PUBLIC_PAGES).filter(([, meta]) => !meta.noindex);

  it("aucun titre n'est coupé par Google (65 caractères maximum, marque comprise)", () => {
    const tropLongs = pages.filter(([, meta]) => meta.title.length > 65).map(([path, meta]) => `${path} (${meta.title.length})`);
    expect(tropLongs).toEqual([]);
  });

  it("aucune description ne dépasse 160 caractères", () => {
    const tropLongues = pages.filter(([, meta]) => meta.description.length > 160).map(([path, meta]) => `${path} (${meta.description.length})`);
    expect(tropLongues).toEqual([]);
  });
});

describe("Photos de pays : poids raisonnable", () => {
  it("aucune photo de pays ou du Canada ne dépasse 260 Ko ni 1 200 px de large (lecture en-tête JPEG)", () => {
    const racine = join(process.cwd(), "client", "public");
    const trop: string[] = [];
    for (const dossier of ["photos-pays", "photos-canada"]) {
      for (const nom of readdirSync(join(racine, dossier)).filter((n) => n.endsWith(".jpg"))) {
        const fichier = join(racine, dossier, nom);
        const octets = readFileSync(fichier);
        let largeur = 0;
        for (let i = 2; i + 9 < octets.length; ) {
          if (octets[i] !== 0xff) { i += 1; continue; }
          const marqueur = octets[i + 1];
          if (marqueur >= 0xc0 && marqueur <= 0xc2) { largeur = (octets[i + 7] << 8) + octets[i + 8]; break; }
          i += 2 + (octets[i + 2] << 8) + octets[i + 3];
        }
        if (statSync(fichier).size > 260 * 1024 || largeur > 1200) trop.push(`${dossier}/${nom} (${Math.round(statSync(fichier).size / 1024)} Ko, ${largeur} px)`);
      }
    }
    expect(trop).toEqual([]);
  });
});

describe("Accueil sur téléphone : bloc employeurs replié", () => {
  const accueil = readFileSync(join(process.cwd(), "client/src/pages/Home.tsx"), "utf-8");
  const partenaires = readFileSync(join(process.cwd(), "client/src/pages/PartnersHub.tsx"), "utf-8");
  const pli = readFileSync(join(process.cwd(), "client/src/components/MobileFold.tsx"), "utf-8");

  it("le détail employeurs est sur la page partenaires, et l'accueil y renvoie", () => {
    expect(accueil).toContain('href="/partenaires#home-employer-b2b"');
    expect(accueil).not.toContain('data-testid="home-employer-b2b"');
    expect(partenaires).toContain('id="home-employer-b2b"');
    expect(pli).toContain('hidden md:block');
    expect(pli).toContain('md:hidden');
    expect(pli).toContain("aria-expanded");
  });

  it("un lien vers #home-employer-b2b déplie le bloc", () => {
    expect(pli).toContain("hashchange");
    expect(pli).toContain("scrollIntoView");
  });
});
