import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = resolve(import.meta.dirname, "..");
const read = (path: string) => readFileSync(resolve(root, path), "utf8");
const css = read("client/src/index.css");

/**
 * Mouvement du site (décembre 2026, suite de la PR 373) : une seule courbe, des durées courtes, rien qui tourne ou
 * palpite en boucle hors d'une attente réelle, et des chargements aux couleurs de la marque (trajet pointillé).
 */
describe("langage de mouvement commun", () => {
  it("les jetons partagés existent et restent courts", () => {
    const tokens = read("client/src/lib/motionTokens.ts");
    expect(tokens).toContain("export const EASE_OUT = [0.23, 1, 0.32, 1]");
    expect(tokens).toMatch(/tap: 0\.16,\s*enter: 0\.32,\s*step: 0\.24/);
    expect(tokens).toContain("export const stepSlide");
    // Pas d'agrandissement à l'entrée ni de ressort.
    expect(tokens).not.toMatch(/scale: 0\.|type: "spring"/);
  });

  it("le formulaire d'évaluation glisse dans le sens où l'on avance ou revient", () => {
    const form = read("client/src/components/SimpleMultiProjectForm.tsx");
    expect(form).toContain("variants={stepSlide}");
    expect(form).toContain("custom={stepDirection}");
    expect(form).toContain('data-step-direction={stepDirection > 0 ? "forward" : "back"}');
  });

  it("les titres d'arrivée (LCP) ne partent jamais de l'invisible", () => {
    const hero = read("client/src/components/HeroSectionVIP.tsx");
    expect(hero).toMatch(/const titleRise = \{\s*hidden: \{ opacity: 1,/);
    expect(hero).toContain("variants={titleRise}");
    const procedures = read("client/src/pages/ProceduresAdvanced.tsx");
    expect(procedures).toContain("<motion.div initial={{ y: 10 }} animate={{ y: 0 }}");
    expect(procedures).not.toMatch(/data-testid="procedure-card"\s*\n\s*layout/);
  });

  it("les chargements visibles par tous sont sobres et à la marque", () => {
    const session = read("client/src/components/SessionLoader.tsx");
    expect(session).not.toContain("framer-motion");
    expect(session).not.toContain("Math.random");
    expect(session).toContain("route-loader");
    const fallback = read("client/src/components/PageLoadingFallback.tsx");
    expect(fallback).toContain("bg-3m-chart");
    expect(fallback).not.toMatch(/blur-3xl|radial-gradient/);
    expect(css).toContain(".route-loader::after");
    expect(css).toContain("html.motion-disabled .route-loader::after");
  });

  it("plus de boucles décoratives sur les pages vues par les candidats", () => {
    const files = [
      "client/src/components/SmartFlightAssistant.tsx",
      "client/src/components/FloatingActionMenu.tsx",
      "client/src/components/ChatModal.tsx",
      "client/src/components/SessionLoader.tsx",
      "client/src/components/SocialShareButtons.tsx",
      "client/src/components/ClientSpaceNavigation.tsx",
      "client/src/pages/VerifyEmailLink.tsx",
      "client/src/pages/VerifyEmailSent.tsx",
      "client/src/pages/Community.tsx",
      "client/src/pages/Register.tsx",
      "client/src/pages/Flights.tsx",
      "client/src/pages/PaymentSuccess.tsx",
      "client/src/pages/PaymentAgencyConfirmation.tsx",
      "client/src/pages/OpenDossier.tsx",
    ];
    for (const file of files) {
      const source = read(file);
      expect(source, file).not.toContain("repeat: Infinity");
      expect(source, file).not.toMatch(/animate-ping|animate-bounce/);
      expect(source, file).not.toMatch(/whileHover=\{[^}]*scale: 1\.(0[4-9]|[1-9])/);
    }
    expect(css).not.toContain("flights-hero-ken");
    expect(css).toMatch(/\.attention-ring-twice \{\s*animation: attention-ring [^;]* 2 both;/);
  });

  it("« réduire les animations » arrête aussi les clignotements Tailwind", () => {
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*\.animate-pulse,\s*\.animate-bounce,\s*\.animate-ping \{ animation: none !important; \}/);
  });
});
