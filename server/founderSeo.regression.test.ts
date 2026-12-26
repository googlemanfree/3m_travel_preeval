import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  COMPANY_FOUNDER,
  COMPANY_PROFILE,
  GROUP_LEGAL_NAME,
} from "../client/src/lib/companyContacts";

const root = resolve(import.meta.dirname, "..");
const read = (path: string) => readFileSync(resolve(root, path), "utf8");

describe("SEO fondateur — Aureol DONFACK / 3M GROUP SARL", () => {
  it("centralise le fondateur et le nom de groupe dans companyContacts", () => {
    expect(GROUP_LEGAL_NAME).toBe("3M GROUP SARL");
    expect(COMPANY_PROFILE.groupLegalName).toBe("3M GROUP SARL");
    expect(COMPANY_PROFILE.legalName).toBe("3M GROUP SARL");
    expect(COMPANY_FOUNDER.name).toBe("Aureol DONFACK");
    expect(COMPANY_FOUNDER.organization).toBe("3M GROUP SARL");
    expect(COMPANY_FOUNDER.aboutPath).toBe("/about");
  });

  it("la page About conserve le SEO fondateur côté SPA (titre, photo, JSON-LD)", () => {
    const about = read("client/src/pages/About.tsx");
    expect(about).toContain("COMPANY_FOUNDER");
    expect(about).toContain("GROUP_LEGAL_NAME");
    expect(about).toContain("fondateur et PDG de {GROUP_LEGAL_NAME}");
    expect(about).toContain("about-founder-identity-line");
    expect(about).toContain("{GROUP_LEGAL_NAME} — {FOUNDER.jobTitle} {FOUNDER.name}");
    expect(about).toContain("setPageSeo");
    expect(about).toContain("FOUNDER.imageHd");
    expect(about).toContain('"@type": "Person"');
    expect(about).toContain("about#aureol-donfack");
    expect(about).toContain("legalName: GROUP_LEGAL_NAME");
  });

  it("le footer n’affiche plus le fondateur (réservé à About)", () => {
    const footer = read("client/src/components/Footer.tsx");
    expect(footer).not.toContain("COMPANY_FOUNDER");
    expect(footer).not.toContain("GROUP_LEGAL_NAME");
    expect(footer).not.toContain("Fondateur & PDG");
    expect(footer).toContain('href="/about"');
    expect(footer).toContain("Qui sommes-nous");
  });

  it("l’accueil et le contact exposent Aureol DONFACK en texte crawlable", () => {
    const home = read("client/src/pages/Home.tsx");
    const contact = read("client/src/pages/Contact.tsx");
    expect(home).toContain("COMPANY_FOUNDER");
    expect(home).toContain("/about#aureol-donfack");
    // La dénomination du groupe est réservée à « Qui sommes-nous », Contact et aux pages juridiques.
    expect(home).toContain("fondateur et PDG");
    expect(contact).toContain("contact-founder-identity");
    expect(contact).toContain("COMPANY_FOUNDER");
    expect(contact).toContain("GROUP_LEGAL_NAME");
    expect(contact).toContain("/about#aureol-donfack");
  });

  it("sitemap et llms.txt priorisent /about et nomment le fondateur", () => {
    const sitemap = read("client/public/sitemap.xml");
    const llms = read("client/public/llms.txt");
    expect(sitemap).toContain("https://www.3mtravelagency.com/about");
    expect(sitemap).toContain("<priority>0.9</priority>");
    expect(llms).toContain("Aureol DONFACK");
    expect(llms).toContain("3M GROUP SARL");
    expect(llms).toContain("/about#aureol-donfack");
  });
});
