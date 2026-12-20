import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(resolve(__dirname, "..", path), "utf8");

const PHOTO_CARDS = [
  "client/src/components/DestinationsShowcaseSection.tsx",
  "client/src/components/CountryPhotoGallery.tsx",
  "client/src/components/FlightDiscoverySections.tsx",
  "client/src/components/IllustrativeDestinationStrip.tsx",
  "client/src/pages/VisaTravail.tsx",
  "client/src/pages/Services.tsx",
  "client/src/pages/EvisasAdvanced.tsx",
  "client/src/pages/Ressources.tsx",
  "client/src/pages/DestinationsHub.tsx",
  "client/src/pages/Canada.tsx",
];

describe("Série 32 — effets et attentes", () => {
  const css = read("client/src/styles/carnetSerie32.css");

  it("la feuille est chargée par l'application", () => {
    expect(read("client/src/App.tsx")).toContain('import "./styles/carnetSerie32.css";');
  });

  it("photos différées : plaque bleu nuit à graticule pendant le chargement, fondu à l'arrivée, héros jamais masqué", () => {
    const cover = read("client/src/components/PremiumCoverImage.tsx");
    expect(cover).not.toContain("rgba(14,91,159");
    expect(cover).toContain('"photo-plate"');
    expect(cover).toContain('data-develop={priority ? undefined : developed ? "done" : "pending"}');
    // Visible par défaut (HTML pré-rendu ou script absent).
    expect(cover).toContain("useState(true)");
    expect(css).toContain(".photo-plate img[data-develop=\"pending\"] { opacity: 0; }");
    expect(css).toMatch(/\.photo-plate \{[^}]*background-image: var\(--brand-chart-lines\)/);
  });

  it("survol des cartes photo : plus de zoom, la photo se développe et un filet doré se trace", () => {
    for (const file of PHOTO_CARDS) {
      const source = read(file);
      expect(source, file).toContain("photo-develop");
      expect(source, file).not.toMatch(/(group-)?hover:scale-(105|110|\[1\.03\])/);
    }
    expect(css).toMatch(/\.group:hover \.photo-develop[^{]*\{\s*filter: saturate\(1\.12\) contrast\(1\.05\);/);
    expect(css).toContain(".group:hover .photo-rule::after");
    expect(css).not.toMatch(/scale\((1\.0[1-9]|1\.1)/);
  });

  it("barre de lecture : trait bleu nuit et escale dorée, plus de dégradé doré", () => {
    const progress = read("client/src/components/ReadingProgress.tsx");
    expect(progress).not.toContain("from-[#c39231]");
    expect(progress).toContain("reading-progress__line");
    expect(progress).toContain("reading-progress__stop");
    expect(css).toContain(".reading-progress__line { background: #0a2b5c; }");
  });

  it("attentes : l'escale sur trajet pointillé remplace les ronds bleus qui tournent", () => {
    for (const file of [
      "client/src/pages/AdminDocumentVerification.tsx",
      "client/src/pages/DossierConfirmation.tsx",
      "client/src/pages/AdminUserDetails.tsx",
      "client/src/pages/AdminEvaluations.tsx",
      "client/src/pages/SubmitDocuments.tsx",
      "client/src/pages/AdminUsersManagement.tsx",
      "client/src/components/CountrySearchResults.tsx",
    ]) {
      const source = read(file);
      expect(source, file).not.toContain("animate-spin rounded-full");
      expect(source, file).toContain("route-loader");
    }
    const space = read("client/src/pages/EvaluationSpace.tsx");
    expect(space).not.toContain("rounded-2xl bg-blue-100 text-blue-700");
    expect(space).toContain("carnet-wait-lines");
    // Les lignes du carnet ne pulsent pas : seule l'escale avance (attente réelle).
    expect(css).not.toMatch(/carnet-wait[^{]*\{[^}]*animation/);
  });

  it("tableaux admin : registre mat, sans verre dépoli ni décalage de ligne", () => {
    const index = read("client/src/index.css");
    const block = index.slice(index.indexOf(".admin-glass-table {"), index.indexOf(".admin-table-skeleton {"));
    expect(block).not.toContain("backdrop-filter");
    expect(block).not.toContain("translateX");
    expect(block).toContain("box-shadow: inset 3px 0 0 #b8892c;");
  });

  it("rien ne tourne en boucle dans la série 32", () => {
    expect(css).not.toContain("infinite");
  });
});
