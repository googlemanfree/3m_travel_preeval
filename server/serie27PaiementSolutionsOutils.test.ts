import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { paymentChoiceTarget } from "../client/src/pages/PaymentMethodSelection";

const read = (path: string) => readFileSync(resolve(__dirname, "..", path), "utf8");

describe("Série 27 — paiement en agence honnête", () => {
  const agency = read("client/src/pages/PaymentAgencyConfirmation.tsx");

  it("ne prétend plus qu'un paiement est confirmé ni qu'un e-mail est parti", () => {
    expect(agency).not.toMatch(/Paiement en Agence Confirmé/i);
    expect(agency).not.toMatch(/email de confirmation a été envoyé/i);
    expect(agency).not.toMatch(/validation admin/i);
    expect(agency).toContain("En attente de votre versement");
    expect(agency).toContain("Rien n’est encore réglé");
  });

  it("affiche le vrai bureau (Yaoundé, depuis les coordonnées centrales) et non Douala", () => {
    expect(agency).not.toMatch(/Douala, Cameroun/);
    expect(agency).toContain("COMPANY_CONTACTS.yaounde");
    expect(agency).toContain("openingHours");
  });

  it("parle des frais d'ouverture, pas des « frais d'évaluation primaire »", () => {
    expect(agency).not.toMatch(/évaluation primaire/i);
    expect(agency).toContain("Frais d’ouverture de dossier");
  });
});

describe("Série 27 — choix du mode de paiement", () => {
  const selection = read("client/src/pages/PaymentMethodSelection.tsx");

  it("reconnaît la session candidat (AuthGuard) au lieu de la session OAuth interne", () => {
    for (const page of [selection, read("client/src/pages/PaymentAgencyConfirmation.tsx")]) {
      expect(page).toContain("<AuthGuard");
      expect(page).toContain("useCandidateAuth");
      expect(page).not.toContain("@/_core/hooks/useAuth");
    }
  });

  it("le choix « agence » ouvre la page agence en gardant dossier et montant", () => {
    expect(paymentChoiceTarget("agency", "?dossier=3M-2026-00012&montant=65000")).toBe(
      "/payment/agency-confirmation?dossier=3M-2026-00012&montant=65000",
    );
    expect(paymentChoiceTarget("agency", "")).toBe("/payment/agency-confirmation");
    expect(paymentChoiceTarget("online", "?dossier=3M-2026-00012")).toBe("/payment/3M-2026-00012?payment=online");
    expect(paymentChoiceTarget("online", "")).toBe("/paiement?payment=online");
  });

  it("n'annonce plus une activation « immédiate » : seulement après confirmation de la passerelle", () => {
    expect(selection).not.toMatch(/immédiatement activé|Paiement instantané/);
    expect(selection).toContain("dès que la passerelle confirme le paiement");
  });

  it("une seule action par option : plus de carte entière cliquable ni de zoom au survol", () => {
    expect(selection).not.toContain("whileHover");
    expect(selection).not.toMatch(/<motion\.div[^>]*onClick/);
    expect(selection).toContain("route-ticket");
    expect(selection).not.toMatch(/bg-blue-|from-blue-/);
  });
});

describe("Série 27 — 3M Solutions et outils", () => {
  it("3M Solutions : bandeau et panneau de demande en bleu nuit de la marque, méthode en escales", () => {
    const page = read("client/src/pages/Community.tsx");
    expect(page).not.toMatch(/from-blue-950 via-blue-800 to-sky-700/);
    expect(page).not.toMatch(/rgba\(37,99,235/);
    expect(page).toContain('className="bg-3m-chart');
    expect(page).toContain("solutions-request-panel");
    expect(page).toContain("solutions-method");
    expect(page).not.toMatch(/(bg|text|border)-(blue|sky)-\d/);
  });

  it("calculatrice CRS : « Calculer » et l'appel à l'évaluation suivent la règle orange = évaluer", () => {
    const crs = read("client/src/components/CrsOfficialCalculator.tsx");
    expect(crs).toMatch(/bg-orange-700[^"]*" data-testid="crs-calculate"/);
    expect(crs).toMatch(/bg-orange-700[^"]*" data-testid="crs-evaluation-cta"/);
  });

  it("comparateur : boutons d'exploration en bleu nuit, plus de bleu vif", () => {
    const page = read("client/src/pages/CountryComparisonPage.tsx");
    expect(page).not.toMatch(/bg-blue-(700|800)/);
    expect(page).toContain("bg-[#0a2b5c]");
  });

  it("la feuille de style série 27 n'ajoute ni animation ni image", () => {
    const css = read("client/src/styles/carnetSerie27.css");
    expect(css).not.toMatch(/@keyframes|animation:|url\(/);
  });
});
