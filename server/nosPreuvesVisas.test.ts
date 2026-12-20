import { existsSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  PROOF_PHOTO_ARCHIVE,
  PROOF_PHOTOS,
  proofCountryAnchor,
  proofCountryLabel,
  proofDocumentCount,
  proofsByCountry,
} from "../client/src/data/proofPhotos";
import { PROOFS_PAGE_PATHS, PROOFS_PAGE_SEO } from "../shared/proofsPage";
import { DESTINATION_DETAILS, MULTI_DESTINATION_POSTERS } from "../shared/destinationPosters";
import { composePublicPrerender, getIndexablePublicPaths } from "./publicPrerender";

const read = (file: string) => readFileSync(resolve(process.cwd(), file), "utf8").replace(/\r\n/g, "\n");
const shell = '<!doctype html><html><head><title>t</title></head><body><div id="root"><!--prerender-app--></div></body></html>';
const batch = PROOF_PHOTO_ARCHIVE.filter((photo) => photo.consent?.date === "2026-12-20");

describe("lot de preuves de visas du 2026-12-20", () => {
  it("31 preuves, toutes publiées, en webp léger présent sur le disque, datées, avec pays et accord", () => {
    expect(batch).toHaveLength(31);
    const live = new Set(PROOF_PHOTOS.map((photo) => photo.src));
    for (const photo of batch) {
      expect(live.has(photo.src), photo.src).toBe(true);
      expect(photo.src).toMatch(/^\/proof-photos\/visa-[a-z0-9-]+\.webp$/);
      const file = resolve(process.cwd(), "client/public", photo.src.slice(1));
      expect(existsSync(file), photo.src).toBe(true);
      expect(statSync(file).size, photo.src).toBeLessThan(260_000);
      expect(photo.obtainedOn, photo.src).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(photo.country, photo.src).toBeTruthy();
      expect(photo.alt, photo.src).toMatch(/masquées par le logo 3M/);
      expect(photo.altEn && photo.captionEn, photo.src).toBeTruthy();
    }
  });

  it("aucune promesse ni chiffre inventé dans les légendes", () => {
    for (const photo of batch) {
      const text = `${photo.caption} ${photo.alt} ${photo.captionEn} ${photo.altEn}`;
      expect(text, photo.src).not.toMatch(/garanti|guarantee|%|taux|FCFA|€|(?<![\wÀ-ÿ])jours?\b|\bdays?\b/i);
    }
  });

  it("les images écartées (données trop fines, autre agence, photo d'enfant) ne sont pas dans le dépôt", () => {
    const listing = read("client/src/data/proofPhotos.ts");
    for (const word of ["itravel", "f1-", "visa-etats-unis-f1", "residence-permanente-confirmation"]) expect(listing).not.toContain(word);
  });
});

describe("compteurs par pays", () => {
  it("le total = somme des documents ; chaque groupe ne contient que son pays", () => {
    const groups = proofsByCountry(PROOF_PHOTOS);
    expect(groups.reduce((sum, group) => sum + group.documents, 0)).toBe(proofDocumentCount(PROOF_PHOTOS));
    expect(groups.reduce((sum, group) => sum + group.photos.length, 0)).toBe(PROOF_PHOTOS.length);
    for (const group of groups) expect(group.photos.every((photo) => photo.country === group.country)).toBe(true);
    for (let i = 1; i < groups.length; i += 1) expect(groups[i - 1].documents).toBeGreaterThanOrEqual(groups[i].documents);
  });
  it("une photo de plusieurs visas compte pour ce nombre de documents", () => {
    const im1 = PROOF_PHOTOS.find((photo) => photo.src.includes("canada-im1-x4"));
    expect(im1?.documents).toBe(4);
    expect(proofDocumentCount(im1 ? [im1] : [])).toBe(4);
  });
  it("ancres et libellés lisibles", () => {
    expect(proofCountryAnchor("États-Unis")).toBe("etats-unis");
    expect(proofCountryLabel("États-Unis", "en")).toBe("United States");
    expect(proofCountryLabel("Biélorussie", "en")).toBe("Belarus");
  });
});

describe("page « Nos preuves » indexable", () => {
  it("titres ≤ 65 caractères, routes déclarées, sitemap", () => {
    expect(PROOFS_PAGE_SEO.fr.title.length).toBeLessThanOrEqual(65);
    expect(PROOFS_PAGE_SEO.en.title.length).toBeLessThanOrEqual(65);
    const app = read("client/src/App.tsx");
    expect(app).toContain('path={"/nos-preuves"}');
    expect(app).toContain('path={"/en/our-proofs"}');
    const paths = getIndexablePublicPaths();
    expect(paths).toContain(PROOFS_PAGE_PATHS.fr);
    expect(paths).toContain(PROOFS_PAGE_PATHS.en);
  });
  it("HTML sans JavaScript : sections par pays, images lazy avec alt, galerie schema.org, hreflang", () => {
    const { html } = composePublicPrerender(shell, PROOFS_PAGE_PATHS.fr);
    expect(html).toContain(PROOFS_PAGE_SEO.fr.title);
    expect(html).toContain('id="russie"');
    expect(html).toContain("Russie : visas obtenus");
    expect(html).toMatch(/<img src="\/proof-photos\/visa-[^"]+\.webp" alt="[^"]+" loading="lazy"/);
    expect(html).toContain('"@type":"ImageGallery"');
    expect(html).toContain(`hreflang="en"`);
    const { html: en } = composePublicPrerender(shell, PROOFS_PAGE_PATHS.en);
    expect(en).toContain("Russia: visas obtained");
  });
  it("liens depuis la galerie (accueil, pages pays), le pied de page et la page confiance", () => {
    expect(read("client/src/components/ProofGallerySection.tsx")).toMatch(/PROOFS_PAGE_PATHS\[lang\]/);
    expect(read("client/src/components/Footer.tsx")).toContain('href: "/nos-preuves"');
    expect(read("client/src/pages/TrustProof.tsx")).toContain("PROOFS_PAGE_PATHS[lang]");
  });
});

describe("affiches « Nos destinations » (lot du 2026-12-20)", () => {
  const all = [...DESTINATION_DETAILS.flatMap((d) => d.posters), ...MULTI_DESTINATION_POSTERS];
  it("chaque affiche existe en webp léger", () => {
    expect(all).toHaveLength(11);
    for (const poster of all) {
      const file = resolve(process.cwd(), "client/public", poster.src.slice(1));
      expect(existsSync(file), poster.src).toBe(true);
      expect(statSync(file).size, poster.src).toBeLessThan(150_000);
      expect(poster.alt.fr && poster.alt.en).toBeTruthy();
    }
  });
  it("aucun taux, montant, délai ni promesse de permis inclus dans les textes", () => {
    const text = JSON.stringify(DESTINATION_DETAILS) + JSON.stringify(MULTI_DESTINATION_POSTERS);
    expect(text).not.toMatch(/%|taux|acceptation|FCFA|€|garanti|inclus|libre circulation|\+33|3mtravelservices|3m-travel-services|Paris/i);
    expect(text).not.toMatch(/\bEUR\b/);
  });
  it("chaque fiche procédure liée existe", () => {
    const ids = new Set(Array.from(read("client/src/data/procedures107Complete.ts").matchAll(/'([a-z-]+-(?:travail|visiteur))'/g), (m) => m[1]));
    for (const d of DESTINATION_DETAILS) for (const id of d.procedureIds) expect(ids.has(id), id).toBe(true);
  });
  it("la page « Nos preuves » détaille les destinations, aussi sans JavaScript", () => {
    expect(read("client/src/pages/OurProofs.tsx")).toContain("DESTINATION_DETAILS.map");
    const { html } = composePublicPrerender(shell, PROOFS_PAGE_PATHS.fr);
    expect(html).toContain('id="nos-destinations"');
    expect(html).toContain("/affiches/affiche-flyer-pologne.webp");
    expect(html).toContain('href="/procedures/pologne-travail"');
  });
});
