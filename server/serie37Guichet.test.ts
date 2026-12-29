import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CinetPaySheet, type OnlinePaymentStatus } from "../client/src/components/CinetPaySheet";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const page = (name: string) => read(`client/src/pages/${name}.tsx`);
const component = (name: string) => read(`client/src/components/${name}.tsx`);
const css = read("client/src/styles/carnetSerie37.css");

const sheet = (status: OnlinePaymentStatus) => renderToStaticMarkup(createElement(CinetPaySheet, {
  title: "Paiement du vol", referenceLabel: "Réservation", reference: "FB-1", amount: "512 000 XAF", lines: [], status, errorMessage: null,
  successMessage: "Paiement confirmé.", payLabel: "Payer avec CinetPay", onPay: () => {}, onVerifyAgain: () => {},
}));

describe("Effets série 37 : le guichet au style carnet", () => {
  it("paiement accepté mais non confirmé : on propose de revérifier, jamais de payer une seconde fois", () => {
    const html = sheet("unconfirmed");
    expect(html).toContain("Ne payez pas une seconde fois");
    expect(html).toContain("Vérifier à nouveau");
    expect(html).not.toContain("Réessayer le paiement");
    expect(html).not.toContain("Paiement confirmé.");
    expect(sheet("failed")).toContain("Réessayer le paiement");
    expect(sheet("success")).not.toContain("<button");
  });

  it("dossier et vol : seule la réponse du serveur affiche « confirmé », et les autres moyens disparaissent après un paiement accepté", () => {
    for (const name of ["CinetPayPayment", "CinetPayFlightPayment"]) {
      const source = page(name);
      expect(source, name).toContain("<CinetPaySheet");
      expect(source.match(/["']success["'] : ["']unconfirmed["']/g), name).toHaveLength(1);
      expect(source, name).not.toMatch(/setStatus\(["']success["']\)/);
      expect(source, name).toMatch(/!\[["']verifying["'], (?:["']resume["'], )?["']unconfirmed["'], ["']success["']\]\.includes\(status\)/);
    }
  });

  it("réservation de vol : escales, et une vraie fenêtre au-dessus de la page (le pied de page couvrait le bouton Confirmer)", () => {
    const source = page("FlightBookingCheckout");
    expect(source).toContain("<StepEscales steps={BOOKING_STEPS}");
    expect(source).toContain("<DialogContent");
    expect(source).not.toMatch(/fixed inset-0|backdrop-blur|from-blue-700|🎁|GDS/);
  });

  it("évaluation, e-Visa et activation : progression en trajet, ni émojis ni cercle qui tourne à l'ouverture", () => {
    expect(page("Evaluation")).toContain('className="progress-route"');
    expect(component("FormProgressBar")).toContain("<StepEscales");
    expect(page("EvisaRequestForm")).not.toMatch(/💾|📄|📥|📂|⏱️|📋|☁️/);
    const verify = page("VerifyEmailLink");
    expect(verify).not.toMatch(/🎉|animate-spin|bg-red-700/);
    expect(verify).toContain("route-loader");
    expect(verify).toContain("redirect-route");
  });

  it("avis : une seule attente animée, et des filtres qui ne changent pas de couleur selon le pays", () => {
    const source = component("ApprovedReviewsSection");
    expect(source).toContain("route-loader route-loader--on-light");
    expect(source).not.toMatch(/<Skeleton|bg-red-600|⭐|#173d84/);
  });

  it("onglets et bandeaux : plus de dégradés bleus", () => {
    expect(component("FlightDiscoverySections")).toContain('className="service-tab"');
    expect(page("EmployerPortal")).toContain('className="desk-tab"');
    expect(page("EmployerPortal")).not.toMatch(/radial-gradient|#1463ff/);
    expect(component("ThreeMBookingExperience")).not.toMatch(/bg-gradient|shadow-2xl/);
  });

  it("aucun mouvement en boucle, et le tracé respecte les deux réglages de réduction", () => {
    expect(css).not.toContain("infinite");
    expect(css).toMatch(/@media \(prefers-reduced-motion: no-preference\) \{\s*\.redirect-route::after/);
    expect(css).toContain("html.motion-disabled .redirect-route::after { animation: none; }");
  });
});
