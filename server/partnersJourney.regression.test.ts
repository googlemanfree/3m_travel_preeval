import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import * as journey from "../client/src/data/partnersJourney";
import { frenchEquivalentOfEnglishPath } from "../client/src/contexts/LanguageContext";
import { composePublicPrerender, getIndexablePublicPaths } from "./publicPrerender";

const root = resolve(import.meta.dirname, "..");
const read = (path: string) => readFileSync(resolve(root, path), "utf8").replace(/\r\n/g, "\n");

const NUMBERS = /\d+\s?(%|€|\$|FCFA|F CFA|h\b|heures?|hours?|jours?|days?|semaines?|weeks?|mois|months?)/i;
const PROMISES = /garanti(?!r)|guarantee|100\s?%|sans risque|risk-free|assur[ée]s? de réussir|à coup sûr/i;

function texts(): string[] {
  const out: string[] = [];
  const visit = (value: unknown) => {
    if (typeof value === "string") out.push(value);
    else if (Array.isArray(value)) value.forEach(visit);
    else if (value && typeof value === "object") Object.values(value as Record<string, unknown>).forEach(visit);
  };
  Object.values(journey).forEach(visit);
  return out;
}

describe("parcours Employeurs et agences partenaires — contenu", () => {
  it("aucun chiffre assorti d'une unité, aucune promesse, aucun client cité", () => {
    for (const text of texts()) {
      expect(text, text).not.toMatch(NUMBERS);
      expect(text, text).not.toMatch(PROMISES);
    }
  });

  it("FR et EN ont la même structure", () => {
    expect(journey.PARTNERS_PROCESS.fr.steps).toHaveLength(journey.PARTNERS_PROCESS.en.steps.length);
    expect(journey.PARTNERS_WHY.fr.items).toHaveLength(journey.PARTNERS_WHY.en.items.length);
    expect(journey.PARTNERS_GUARANTEES.fr.items).toHaveLength(journey.PARTNERS_GUARANTEES.en.items.length);
    expect(journey.PARTNERS_MODEL.fr.items).toHaveLength(journey.PARTNERS_MODEL.en.items.length);
  });

  it("énonce le rapprochement CV / justificatifs et le modèle décidé (accès gratuit, 3M rémunéré au placement)", () => {
    expect(journey.PARTNERS_PROCESS.fr.steps.map((s) => s.title)).toContain("Rapprochement CV / documents");
    expect(journey.PARTNERS_PROCESS.fr.steps[2].text).toContain("incohérence");
    const model = journey.PARTNERS_MODEL.fr.items.join(" ");
    expect(model).toContain("CVthèque gratuits");
    expect(model).toContain("uniquement lorsqu’un candidat est retenu");
    expect(model).not.toMatch(/abonnement mensuel|tarif|€|FCFA/);
  });

  it("la demande de partenariat renvoie vers l'inscription B2B existante, sans nouveau formulaire", () => {
    const hub = read("client/src/pages/PartnersHub.tsx");
    const sections = read("client/src/components/PartnersJourneySections.tsx");
    expect(hub).toContain('data-testid="partners-hero-request"');
    expect(hub).toContain("href={PARTNER_ROUTES.register}");
    expect(hub).toContain("href={CORRIDOR_ROUTES.agenciesRegister}");
    expect(hub).toContain("<PartnersJourneySections");
    expect(sections).toContain("PARTNER_ROUTES.register");
    expect(sections).not.toContain("useMutation");
    // Le hub n'invite plus d'abord à créer un espace candidat : l'entrée candidat est un lien secondaire.
    expect(hub).not.toContain("Créer mon espace candidat");
    expect(hub).toContain('data-testid="partners-hero-candidate"');
  });
});

describe("parcours partenaires — accueil, navigation et anglais", () => {
  it("l'accueil offre une deuxième entrée nette vers les partenaires dès le hero", () => {
    const hero = read("client/src/components/HeroSectionVIP.tsx");
    expect(hero).toContain('data-testid="hero-partner-entry"');
    expect(hero).toContain("CORRIDOR_ROUTES.partnersHub");
    expect(read("client/src/components/Navbar.tsx")).toContain('label: { fr: "Employeurs & agences", en: "Employers & agencies" }');
    expect(read("client/src/pages/EnHome.tsx")).toContain('href="/en/partners"');
  });

  it("/en/partners est routée, indexable, reliée par hreflang et renvoie vers /partenaires au passage en français", () => {
    expect(read("client/src/App.tsx")).toContain('<Route path={"/en/partners"} component={PartnersHub} />');
    expect(frenchEquivalentOfEnglishPath("/en/partners")).toBe("/partenaires");
    expect(frenchEquivalentOfEnglishPath("/en/hire-african-talent")).toBe("/recruter-des-talents-africains");
    expect(getIndexablePublicPaths()).toEqual(expect.arrayContaining(["/partenaires", "/en/partners"]));
    const template = "<!doctype html><html lang=\"fr\"><head><title>x</title></head><body><div id=\"root\"></div></body></html>";
    const fr = composePublicPrerender(template, "/partenaires").html;
    const en = composePublicPrerender(template, "/en/partners").html;
    expect(fr).toContain('hreflang="en" href="https://www.3mtravelagency.com/en/partners"');
    expect(en).toContain('hreflang="fr" href="https://www.3mtravelagency.com/partenaires"');
    expect(en).toContain('hreflang="x-default" href="https://www.3mtravelagency.com/partenaires"');
    expect(en).toContain("Employer and agency partners");
  });
});
