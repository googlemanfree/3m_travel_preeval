import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import dictionaryJson from "../client/src/i18n/frToEn.json";
import { translateString } from "../client/src/i18n/domTranslator";

const dictionary = new Map(Object.entries(dictionaryJson as Record<string, string>));
const read = (path: string) => readFileSync(path, "utf8");

describe("version anglaise : titres et textes des pages vols, contact, FAQ, inscription, procédures", () => {
  // Mesuré en production le 2026-12-08 : ces titres restaient en français quand l'anglais était choisi.
  const EXPECTED: Array<[string, string]> = [
    ["Billets d’avion internationaux", "International flight tickets"],
    ["Rechercher les vols", "Search flights"],
    ["Nous contacter", "Contact us"],
    ["Choisissez votre bureau", "Choose your office"],
    ["Toutes vos questions avant de commencer", "All your questions before you start"],
    ["Quels documents préparer en premier ?", "Which documents should I prepare first?"],
    ["Votre Espace Candidat", "Your Candidate Space"],
    ["Confirmer le mot de passe *", "Confirm password *"],
    ["Procédures internationales —", "International procedures —"],
    ["107 fiches sur 58 destinations", "107 guides across 58 destinations"],
    ["Connexion active", "Signed in"],
    ["Thème : Clair", "Theme: Light"],
  ];
  it.each(EXPECTED)("« %s » est traduit", (french, english) => {
    expect(translateString(french, dictionary)).toBe(english);
  });

  it("les phrases-modèles par pays sont traduites (évaluation par pays, cartes de corridors)", () => {
    expect(translateString("Préparer une évaluation Travail pour Allemagne", dictionary)).toBe("Prepare a Work assessment for Germany");
    expect(translateString("Préparer une évaluation Études pour Canada", dictionary)).toBe("Prepare a Studies assessment for Canada");
    expect(translateString("Préparer une évaluation Visiteur / tourisme pour Albanie", dictionary)).toBe("Prepare a Visitor / tourism assessment for Albania");
    expect(translateString("3M TRAVEL AGENCY — Luxembourg", dictionary)).toBe("3M TRAVEL AGENCY — Luxembourg");
    expect(translateString("Rechercher un vol Douala vers Montréal", dictionary)).toBe("Search a flight from Douala to Montreal");
  });

  it("le consentement du portrait (formulaire d'inscription) est traduit en entier", () => {
    const french = Object.keys(dictionaryJson).find((key) => key.startsWith("J’accepte que mon portrait soit collecté"));
    expect(french).toBeTruthy();
    expect(translateString(french!, dictionary)).toMatch(/^I agree to my portrait being collected/);
  });
});

describe("section « Destinations d'accompagnement » : repliée sur téléphone", () => {
  const section = read("client/src/components/DestinationsShowcaseSection.tsx");
  it("n'affiche d'abord que quatre cartes par groupe et garde la liste complète repliée", () => {
    expect(section).toContain("const MOBILE_TILES_PER_GROUP = 4;");
    expect(section).toContain("collapsedOnMobile={!expanded && index >= MOBILE_TILES_PER_GROUP}");
    expect(section).toContain('"hidden sm:flex"');
    expect(section).toMatch(/max-sm:hidden/);
  });
  it("le bouton « Voir toutes les destinations » est réservé au téléphone, accessible et ouvre aussi la liste lors d'une recherche", () => {
    expect(section).toContain('data-testid="destinations-toggle"');
    expect(section).toContain("aria-expanded={expanded}");
    expect(section).toContain('aria-controls="world-destinations-list"');
    expect(section).toMatch(/className="mt-6 text-center sm:hidden"/);
    expect(section).toMatch(/expanded \|\| normalizedQuery \? "" : "max-sm:hidden"/);
  });
  it("garde toutes les cartes et tous les pays dans la page (liens présents pour les moteurs de recherche et sur écran large)", () => {
    expect(section).toContain("group.items.map((item, index)");
    expect(section).toContain("items.map((entry)");
  });
});

describe("formulaire de réservation de vol : téléphone", () => {
  it("le champ téléphone ouvre le clavier numérique et propose la saisie automatique", () => {
    const booking = read("client/src/components/ThreeMBookingExperience.tsx");
    expect(booking).toMatch(/<Input id="booking-phone" type="tel" inputMode="tel" autoComplete="tel"/);
  });
});
