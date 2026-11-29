import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");

describe("vitesse : l'espace admin et l'espace candidat ne téléchargent plus le papier à en-tête (~265 Ko) ni jsPDF à l'ouverture", () => {
  it("brandHtml.ts (constantes, mise en page, e-mails) ne dépend d'aucune image", () => {
    expect(read("shared/brandHtml.ts")).not.toMatch(/brandLetterheadAssets/);
    expect(read("shared/brandLetterhead.ts")).toMatch(/export \* from "\.\/brandHtml"/);
    expect(read("shared/brandLetterhead.ts")).toMatch(/brandLetterheadAssets/);
  });

  it("les modules d'affichage (bilan, impressions) importent la version légère", () => {
    for (const file of ["shared/bilanContent.ts", "shared/printSections.ts"]) {
      expect(read(file), file).toMatch(/from "\.\/brandHtml"/);
      expect(read(file), file).not.toMatch(/from "\.\/brandLetterhead"/);
    }
  });

  it("les générateurs PDF ne se chargent qu'au clic (fiche candidat, historique des évaluations)", () => {
    expect(read("client/src/components/CandidateDocumentsCrm.tsx")).toMatch(/await import\("@\/lib\/documentBilanPdf"\)/);
    expect(read("client/src/components/CandidateDocumentsCrm.tsx")).not.toMatch(/^import .*documentBilanPdf/m);
    expect(read("client/src/components/EvaluationHistoryPanel.tsx")).toMatch(/import\("@\/lib\/orientationSummaryPdf"\)/);
    expect(read("client/src/components/EvaluationHistoryPanel.tsx")).not.toMatch(/^import \{ downloadOrientationSummaryPdf/m);
  });

  it("l'administration charge ses onglets à la demande, chacun dans un repli de chargement", () => {
    const dashboard = read("client/src/pages/AdminDashboard.tsx");
    const lazyTabs = (dashboard.match(/^const Admin\w+ = lazyWithTimeout\(|^const UnifiedRequestInbox = lazyWithTimeout\(/gm) ?? []).length;
    expect(lazyTabs).toBeGreaterThanOrEqual(25);
    const opens = (dashboard.match(/<TabsContent\b/g) ?? []).length;
    const wraps = (dashboard.match(/<Suspense fallback=\{<AdminTabFallback \/>\}>/g) ?? []).length;
    expect(wraps).toBe(opens);
    expect(dashboard).toMatch(/data-testid="admin-tab-chargement"/);
    // Après une mise en ligne, un onglet dont le fichier a changé se recharge proprement (jamais d'écran blanc).
    expect(dashboard).not.toMatch(/= lazy\(/);
    expect(dashboard).toMatch(/import \{ lazyWithTimeout \} from "@\/lib\/lazyWithTimeout"/);
  });
});
