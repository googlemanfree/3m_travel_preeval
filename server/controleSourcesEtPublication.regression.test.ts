import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
// @ts-expect-error script .mjs sans types
import { collect, parseFrenchOrIsoDate } from "../scripts/check-official-links.mjs";

const read = (p: string) => readFileSync(join(__dirname, "..", p), "utf8");

describe("contrôle des sources officielles (scripts/check-official-links.mjs)", () => {
  it("lit les dates françaises et ISO, et rejette le reste", () => {
    expect(parseFrenchOrIsoDate("14 octobre 2026")?.toISOString().slice(0, 10)).toBe("2026-10-14");
    expect(parseFrenchOrIsoDate("1er décembre 2026")?.toISOString().slice(0, 10)).toBe("2026-12-01");
    expect(parseFrenchOrIsoDate("2026-11-18")?.toISOString().slice(0, 10)).toBe("2026-11-18");
    expect(parseFrenchOrIsoDate("bientôt")).toBeNull();
  });

  it("collecte les sources officielles sans les modèles de liens ni les réseaux sociaux", () => {
    const { urls, dates } = collect();
    expect(urls.size).toBeGreaterThan(300);
    expect(dates.length).toBeGreaterThan(100);
    for (const url of urls.keys() as Iterable<string>) {
      expect(url, url).not.toMatch(/[${}]/);
      expect(url, url).not.toMatch(/wa\.me|facebook\.com/);
    }
  });

  it("est en lecture seule : ni écriture de fichier, ni modification de date", () => {
    const src = read("scripts/check-official-links.mjs");
    expect(src).not.toMatch(/writeFile|appendFile|unlink|rmSync/);
    expect(src).toContain("aucune date n'est modifiée");
    expect(src).toMatch(/res\.status >= 400\) continue/); // un échec HEAD est toujours reconfirmé par GET
  });

  it("les liens reconnus morts (404 confirmé par GET) ne sont plus cités", () => {
    const all = ["client/src/data/institutionalProcedureSources.ts", "client/src/data/officialConsularPortals.ts", "shared/officialSourceCatalog.ts", "shared/candidateJourneyCatalog.ts"].map(read).join("\n");
    for (const dead of ["oif.gov.hu/factsheets/", "sem.admin.ch/sem/fr/home/overview-arbeit", "sem.admin.ch/sem/en/home/overview-arbeit", "sem.admin.ch/sem/fr/home/themen/einreise", "vistoperitalia.esteri.it/home/en", "interieur.gouv.ga/9-actualites/700-", "fonction-publique.gouv.ga/149-services-aux-usagers"]) {
      expect(all, dead).not.toContain(dead);
    }
    // Ces deux pages du ministère turc répondent bien : elles ne doivent pas être remplacées.
    expect(all).toContain("mfa.gov.tr/visa-information-for-foreigners.en.mfa");
  });
});

describe("contrôle après publication étendu (scripts/post-publish-check.mjs)", () => {
  const src = read("scripts/post-publish-check.mjs");
  it("contourne le cache du CDN pour lire la version en ligne", () => {
    expect(src).toContain("/build-commit.json?v=${Date.now()}");
  });
  it("vérifie plan du site, photos réduites, zones tactiles, en-têtes de sécurité et JSON-LD", () => {
    for (const label of ["Plan du site", "Photos réduites (480 px)", "Zones tactiles de 24 px", "En-têtes de sécurité", "aucune donnée structurée (JSON-LD)"]) expect(src).toContain(label);
  });
  it("n'exige nosniff que sur le site publié (Cloudflare l'ajoute ; l'instance de test n'en a pas)", () => {
    expect(src).toContain("isPublishedSite &&");
  });
  it("reste en lecture seule (GET/HEAD uniquement)", () => {
    expect(src).not.toMatch(/method:\s*"(POST|PUT|PATCH|DELETE)"/);
  });
});
