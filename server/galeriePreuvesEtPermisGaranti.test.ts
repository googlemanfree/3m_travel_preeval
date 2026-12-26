import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { PROOF_PHOTO_ARCHIVE, PROOF_PHOTOS, isPublishableProof, publishableProofs, type ProofPhoto } from "../client/src/data/proofPhotos";

const read = (path: string) => readFileSync(resolve(__dirname, "..", path), "utf8");
const base: ProofPhoto = { src: "/proof-photos/proof-visa-france-1.jpg", alt: "alt", caption: "Visa étudiant France délivré à Yaoundé, dossier clôturé", category: "visas" };
const ok = (extra: Partial<ProofPhoto> = {}): ProofPhoto => ({ ...base, obtainedOn: "2026-09-15", consent: { proofRef: "CONSENT-2026-014", date: "2026-09-16" }, ...extra });
const today = new Date("2026-12-01T00:00:00Z");

describe("galerie « Visas et dossiers obtenus » : seulement des cas datés avec consentement prouvé", () => {
  it("un cas sans date, sans consentement, avec une date invalide ou future, ou une légende creuse n'est pas publié", () => {
    expect(isPublishableProof(ok(), today)).toBe(true);
    expect(isPublishableProof(base, today)).toBe(false);
    expect(isPublishableProof(ok({ obtainedOn: undefined }), today)).toBe(false);
    expect(isPublishableProof(ok({ obtainedOn: "15/09/2026" }), today)).toBe(false);
    expect(isPublishableProof(ok({ obtainedOn: "2027-03-01" }), today)).toBe(false);
    expect(isPublishableProof(ok({ consent: undefined }), today)).toBe(false);
    expect(isPublishableProof(ok({ consent: { proofRef: " ", date: "2026-09-16" } }), today)).toBe(false);
    expect(isPublishableProof(ok({ consent: { proofRef: "X-1", date: "n'importe quoi" } }), today)).toBe(false);
    expect(isPublishableProof(ok({ caption: "Visa Chine" }), today)).toBe(false);
  });
  it("supprime les doublons (même fichier, ou même légende dans la même catégorie)", () => {
    const list = publishableProofs([ok(), ok(), ok({ src: "/proof-photos/proof-visa-france-2.jpg", caption: "  VISA étudiant France délivré à Yaoundé, dossier clôturé " }), ok({ src: "/proof-photos/proof-visa-france-3.jpg", caption: "Visa Schengen Espagne, dossier visite familiale, mars 2026" })], today);
    expect(list.map((photo) => photo.src)).toEqual(["/proof-photos/proof-visa-france-1.jpg", "/proof-photos/proof-visa-france-3.jpg"]);
  });
  it("seuls les cas datés avec consentement prouvé sont affichés (lettres IRCC du 2026-12-11, lots visas du 2026-12-20 et du 2026-12-25), rien n'est supprimé", () => {
    expect(PROOF_PHOTO_ARCHIVE.length).toBeGreaterThanOrEqual(19 + 31);
    expect(PROOF_PHOTOS.every((photo) => photo.src.startsWith("/proof-photos/lettre-passeport-ircc-") || photo.src.startsWith("/proof-photos/visa-"))).toBe(true);
    expect(PROOF_PHOTOS.every((photo) => photo.consent && ["2026-12-11", "2026-12-20", "2026-12-25"].includes(photo.consent.date))).toBe(true);
    expect(PROOF_PHOTOS).toHaveLength(6 + 31 + 14);
    // Les anciens extraits « proof-*.jpg » restent en archive, non publiés.
    expect(PROOF_PHOTOS.some((photo) => photo.src.startsWith("/proof-photos/proof-"))).toBe(false);
    for (const photo of PROOF_PHOTOS) expect(photo.altEn && photo.captionEn, photo.src).toBeTruthy();
    expect(new Set(PROOF_PHOTO_ARCHIVE.map((photo) => photo.src)).size).toBe(PROOF_PHOTO_ARCHIVE.length);
  });
  it("les écrans n'affichent ni bandeau ni galerie vide ni pont de preuves quand il n'y a aucun cas publiable", () => {
    expect(read("client/src/components/HomeLiveStrips.tsx")).toMatch(/bands\.includes\("proofs"\) && proofItems\.length > 0/);
    expect(read("client/src/components/ProofGallerySection.tsx")).toMatch(/PROOF_PHOTOS\.length === 0/);
    expect(read("client/src/components/ProofGallerySection.tsx")).toMatch(/accord écrit et daté du client/);
    expect(read("client/src/components/FlightDiscoverySections.tsx")).toMatch(/if \(samples\.length === 0\) return null/);
  });
});

describe("mention « Permis Garanti » retirée en attendant l'avis du juriste", () => {
  it("n'apparaît plus dans les tarifs, les fiches de procédure ni l'accueil", () => {
    for (const file of ["shared/procedureData.ts", "client/src/pages/Home.tsx", "client/src/pages/Tarifs.tsx"]) expect(read(file), file).not.toMatch(/permis garanti/i);
  });
  it("les lignes de budget gardent leur contenu sans la promesse", () => {
    const data = read("shared/procedureData.ts");
    expect(data).toMatch(/Budget à partir de 2 600 000 FCFA HORS BILLET D'AVION\s+•\s+Variable selon profil/);
    expect(data).not.toMatch(/Variable selon profil\s*•\s*$/m);
  });
});
