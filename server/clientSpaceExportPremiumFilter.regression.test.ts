import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const readProjectFile = (relativePath: string) =>
  fs.readFileSync(path.resolve(process.cwd(), relativePath), "utf8");

describe("export espace client et filtre premium admin", () => {
  it("expose un export PDF récapitulatif côté espace client", () => {
    const source = readProjectFile("client/src/components/ClientSpaceNavigation.tsx");
    expect(source).toContain("exportClientDataPdf");
    expect(source).toContain('fetch("/logo-3m.webp")');
    expect(source).toContain('pdf.addImage(logoData, "PNG"');
    expect(source).toContain('pdf.setFillColor(10, 43, 96)');
    expect(source).toContain("Synthèse des données disponibles");
    expect(source).toContain('await import("jspdf")');
    expect(source).toContain("Exporter mes données PDF");
    expect(source).toContain("recapitulatif-espace-client-");
  });

  it("conserve un chargement animé et accessible dans le tableau de bord client", () => {
    const source = readProjectFile("client/src/pages/EvaluationSpace.tsx");
    expect(source).toContain('aria-busy="true"');
    // Série 32 : l'escale sur trajet pointillé (route-loader, rôle progressbar) remplace le rond bleu et les lignes qui pulsent.
    expect(source).toContain('className="route-loader route-loader--on-light');
    expect(source).toContain('role="progressbar" aria-label="Chargement de votre espace"');
    expect(source).toContain("Récupération sécurisée de vos dossiers");
  });

  it("relie le raccourci premium au statut d’activation réel", () => {
    const source = readProjectFile("client/src/pages/AdminDashboard.tsx");
    expect(source).toContain('activationFilter === "active"');
    // Ce filtre porte sur l'e-mail confirmé du compte, pas sur un dossier ouvert (un dossier exige le paiement des frais d'ouverture).
    expect(source).toContain("E-mail confirmé");
    expect(source).toContain('activationStatus: activationFilter !== "ALL" ? activationFilter : undefined');
  });
});
