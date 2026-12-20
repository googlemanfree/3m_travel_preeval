import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { LEGACY_PUBLIC_REDIRECTS } from "./legacyPublicRedirects";
import { PUBLIC_PAGES, getIndexablePublicPaths, composePublicPrerender } from "./publicPrerender";
import { EN_COMMERCIAL_PAGES_VALIDATED } from "../shared/enCommercialPages";
import { EN_FEE_EXAMPLES } from "../client/src/data/enCommercialContent";
import { TARIFS_FEE_EXAMPLES } from "../client/src/data/pageEnrichment";
import { STATIC_IMAGE_CACHE_CONTROL } from "./_core/staticCache";

const lire = (fichier: string) => readFileSync(join(process.cwd(), fichier), "utf-8");

describe("Cache des images, logos et polices", () => {
  it("conservés 7 jours avec renouvellement discret ; les fichiers /assets/ restent immuables", () => {
    expect(STATIC_IMAGE_CACHE_CONTROL).toBe("public, max-age=604800, stale-while-revalidate=86400");
    const source = lire("server/_core/vite.ts");
    expect(source).toContain("jpe?g|png|webp|avif|gif|svg|ico|woff2?");
    expect(source).toContain("STATIC_IMAGE_CACHE_CONTROL");
    expect(source).toContain('"public, max-age=31536000, immutable"');
    // Jamais pour les pages, scripts ou fichiers de version.
    expect(source).not.toMatch(/\\\.\((?:[^)]*\b)(html|js|json)\b/);
  });
});

describe("Adresses courantes redirigées au lieu d'un 404", () => {
  const attendues: Record<string, string> = {
    "/evaluation-gratuite": "/#evaluation-multi",
    "/candidature": "/#evaluation-multi",
    "/tarif": "/tarifs",
    "/prix": "/tarifs",
    "/a-propos": "/about",
    "/apropos": "/about",
    "/qui-sommes-nous": "/about",
    "/nous-contacter": "/contact",
    "/contact-us": "/contact",
    "/rendez-vous": "/consultation",
    "/prendre-rendez-vous": "/consultation",
    "/inscription": "/register",
    "/connexion": "/login",
  };
  it("chaque alias a sa redirection permanente vers la bonne page", () => {
    for (const [alias, cible] of Object.entries(attendues)) {
      expect((LEGACY_PUBLIC_REDIRECTS as Record<string, string>)[alias], alias).toBe(cible);
    }
  });
});

describe("Accueil mobile : avis et services", () => {
  it("3 avis d'abord sur téléphone, 6 sur écran large", () => {
    const avis = lire("client/src/components/ApprovedReviewsSection.tsx");
    expect(avis).toContain("max-width: 767px");
    expect(avis).toContain("? 3 : REVIEWS_PAGE_SIZE");
    expect(avis).toContain("useState(initialVisibleReviews)");
  });
  it("les photos des 4 pôles sont masquées sur téléphone et le détail des services est replié", () => {
    const services = lire("client/src/components/ServicesOverviewSection.tsx");
    expect(services).toContain('className="hidden aspect-[16/10] sm:block"');
    expect(services).toContain('<MobileFold anchorId="services-overview-detail"');
  });
});

describe("Pages anglaises tarifs / contact / procédures : validées le 2026-12-11", () => {
  it("l'interrupteur est à true : pages indexables, dans le plan du site, avec hreflang vers la page française", () => {
    expect(EN_COMMERCIAL_PAGES_VALIDATED).toBe(true);
    const pairs: Record<string, string> = { "/en/pricing": "/tarifs", "/en/contact": "/contact", "/en/procedures": "/procedures" };
    for (const [chemin, francais] of Object.entries(pairs)) {
      expect(PUBLIC_PAGES[chemin]?.noindex, chemin).toBe(false);
      expect(getIndexablePublicPaths()).toContain(chemin);
      const rendu = composePublicPrerender('<!doctype html><html><head><title>t</title></head><body><div id="root"><!--prerender-app--></div></body></html>', chemin);
      expect(rendu.status).toBe(200);
      expect(rendu.html).toContain(`hreflang="fr" href="https://www.3mtravelagency.com${francais}"`);
    }
  });
  it("les montants anglais viennent des mêmes données que la page française", () => {
    expect(EN_FEE_EXAMPLES.map((e) => e.range)).toEqual(TARIFS_FEE_EXAMPLES.map((e) => e.range));
    for (const exemple of EN_FEE_EXAMPLES) expect(exemple.detail.length, exemple.label).toBeGreaterThan(10);
  });
  it("la page anglaise de contact lit les numéros dans la configuration centrale", () => {
    const contact = lire("client/src/pages/EnContact.tsx");
    expect(contact).toContain("COMPANY_PROFILE.offices");
    expect(contact).not.toMatch(/\+237|\+1 672|69[48] ?(104|292)/);
  });
});

describe("Contrôle après publication", () => {
  it("le script est en lecture seule (GET/HEAD uniquement) et vérifie les points clés", () => {
    const script = lire("scripts/post-publish-check.mjs");
    expect(script).not.toMatch(/method:\s*"(POST|PUT|PATCH|DELETE)"/);
    for (const mot of ["build-commit.json", "max-age", "Redirection", "LEGACY", "--expect-hash"]) expect(script).toContain(mot);
  });
});
