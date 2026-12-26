import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { BRAND_OWNERSHIP_EN, BRAND_OWNERSHIP_FR } from "../shared/legalIdentity";

const root = resolve(import.meta.dirname, "..");
const read = (path: string) => readFileSync(resolve(root, path), "utf8");

describe("3M TRAVEL AGENCY appartient à 3M GROUP SARL", () => {
  it("fixe la phrase d'appartenance dans la source légale", () => {
    expect(BRAND_OWNERSHIP_FR).toBe("3M TRAVEL AGENCY appartient à 3M GROUP SARL.");
    expect(BRAND_OWNERSHIP_EN).toBe("3M TRAVEL AGENCY belongs to 3M GROUP SARL.");
  });

  it("la réserve à la page Qui sommes-nous, hors accueil, bandeau et pied de page", () => {
    expect(read("client/src/pages/Home.tsx")).not.toContain("BRAND_OWNERSHIP_FR");
    expect(read("client/src/pages/Home.tsx")).not.toContain("GROUP_LEGAL_NAME");
    expect(read("client/src/components/HeroSectionVIP.tsx")).not.toContain('data-testid="hero-ownership"');
    expect(read("client/src/components/Navbar.tsx")).not.toContain('data-testid="navbar-brand-ownership"');
    expect(read("client/src/components/Navbar.tsx")).not.toContain("3M GROUP SARL");
    expect(read("client/src/components/Footer.tsx")).not.toContain('data-testid="footer-ownership"');
    expect(read("client/src/pages/EnHome.tsx")).not.toContain("BRAND_OWNERSHIP_EN");
    expect(read("client/src/pages/About.tsx")).toContain('data-testid="about-ownership"');
    expect(read("client/src/pages/Contact.tsx")).toContain('data-testid="contact-ownership"');
    expect(read("client/src/pages/MentionsLegales.tsx")).toContain('data-testid="mentions-ownership"');
    expect(read("client/src/pages/ConditionsUtilisation.tsx")).toContain('data-testid="conditions-ownership"');
    expect(read("client/src/pages/PolitiqueConfidentialite.tsx")).toContain('data-testid="privacy-ownership"');
    expect(read("client/src/pages/EnContact.tsx")).toContain('data-testid="en-contact-ownership"');
    expect(read("client/src/pages/Accessibility.tsx")).toContain('data-testid="accessibility-ownership"');
    expect(read("client/src/pages/Tarifs.tsx")).toContain('data-testid="tarifs-ownership"');
    expect(read("client/src/pages/Avis.tsx")).toContain('data-testid="avis-ownership"');
    expect(read("client/src/pages/HowItWorks.tsx")).toContain('data-testid="how-it-works-ownership"');
    expect(read("server/publicPrerender.ts")).toContain("BRAND_OWNERSHIP_FR");
    expect(read("server/publicPrerender.ts")).toContain("BRAND_OWNERSHIP_EN");
  });

  it("envoie le contact anglais vers /en/contact", () => {
    const footer = read("client/src/components/Footer.tsx");
    expect(footer).toContain('language === "en" ? "/en/contact" : "/contact"');
    expect(read("client/src/pages/EnHome.tsx")).toContain('href="/en/contact"');
    expect(read("client/src/pages/Accessibility.tsx")).toContain('language === "en" ? "/en/contact" : "/contact"');
    expect(read("client/src/pages/ApplicationMobile.tsx")).toContain('fr ? "/contact" : "/en/contact"');
    expect(read("client/src/pages/EnFaq.tsx")).toContain('href="/en/contact"');
    expect(read("client/src/components/AppDownloadBlock.tsx")).toContain('fr ? "/application" : "/en/application"');
    expect(read("client/src/data/enHomeContent.ts")).toContain('href: "/en/etudes"');
  });

  it("place Se connecter dans le bandeau compact, à côté de Inscription", () => {
    const nav = read("client/src/components/Navbar.tsx");
    expect(nav).toContain('data-testid="navbar-header-login"');
    expect(nav).toContain('href="/login"');
    expect(nav).toContain('account: { fr: "Se connecter", en: "Sign in" }');
    // Les deux libellés ne tiennent pas ensemble sur un téléphone : sans ces seuils, le bouton du menu sort de l'écran.
    expect(nav).toContain('max-[767px]:sr-only">{copy(NAV_COPY.account)}');
    expect(nav).toContain('max-[388px]:sr-only">{copy(NAV_COPY.register)}');
  });
});

describe("carnet de voyage : cartes papier et filet de titre", () => {
  const css = read("client/src/index.css");

  it("habille les cartes d'accueil et pose un filet doré sous les titres de section", () => {
    expect(read("client/src/pages/Home.tsx")).toContain("paper-card");
    expect(css).toContain(".paper-card");
    expect(css).toContain("@keyframes paper-settle");
    expect(css).toContain("@keyframes home-rule-draw");
    expect(css).toContain(".premium-page-shell :is(h1, h2):not(.keep-sans)");
    expect(css).toContain("html.motion-disabled .paper-card");
    expect(css).toMatch(/\.dark \.paper-card \{\s*background-image: none;/);
    expect(css).not.toMatch(/paper-settle[^;]*infinite/);
    expect(css).not.toMatch(/home-rule-draw[^;]*infinite/);
  });

  it("oriente Destinations vers /destinations et Contact vers l'agence", () => {
    const home = read("client/src/pages/Home.tsx");
    expect(home).toContain('href="/destinations"');
    expect(home).toContain("Contacter l’agence");
    expect(home).not.toContain("Services et accompagnement");
  });
});
