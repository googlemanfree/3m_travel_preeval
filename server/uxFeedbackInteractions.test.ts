import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const progressSource = readFileSync(resolve(process.cwd(), "client/src/components/NavigationProgress.tsx"), "utf8");
const toasterSource = readFileSync(resolve(process.cwd(), "client/src/components/ui/sonner.tsx"), "utf8");
const emailSource = readFileSync(resolve(process.cwd(), "client/src/components/AdminEmailDeliveryManagement.tsx"), "utf8");
const guideSource = readFileSync(resolve(process.cwd(), "client/src/pages/ProcedureResourceGuide.tsx"), "utf8");
const stylesSource = readFileSync(resolve(process.cwd(), "client/src/index.css"), "utf8");

describe("retours d’interface", () => {
  it("prévoit une fermeture de secours pour l’indicateur de navigation", () => {
    expect(progressSource).toContain("fallbackTimeout");
    // Le texte annoncé peut être précisé (annonce de page), mais « Navigation en cours » reste le repli lu par les lecteurs d’écran.
    expect(progressSource).toContain('aria-valuetext={announcement || "Navigation en cours"}');
  });

  it("configure des notifications lisibles et fermables", () => {
    expect(toasterSource).toContain('position="top-right"');
    // Série 33 : fiche papier à filet coloré (carnetSerie33.css) au lieu des aplats vifs richColors.
    expect(toasterSource).toContain("carnet-toast");
    expect(toasterSource).toContain("closeButton");
    expect(toasterSource).toContain("duration={4200}");
    expect(toasterSource).toContain("w-[calc(100vw-2rem)]");
    expect(toasterSource).not.toContain("richColors");
  });

  it("affiche et permet d’effacer la recherche instantanée des journaux e-mail", () => {
    expect(emailSource).toContain("Rechercher instantanément dans les journaux e-mail");
    expect(emailSource).toContain('onClick={() => setSearch("")}');
    expect(emailSource).toContain('aria-live="polite"');
  });

  it("confirme la copie du lien et expose l’état de partage en cours", () => {
    expect(guideSource).toContain("navigator.clipboard.writeText(shareUrl)");
    expect(guideSource).toContain('toast.success("Lien du guide copié"');
    expect(guideSource).toContain("aria-busy={isSharing}");
    expect(guideSource).toContain("Partage en cours…");
  });

  it("prévoit un retour hover global sans gêner le tactile ni le mouvement réduit", () => {
    expect(stylesSource).toContain("@media (hover: hover) and (pointer: fine)");
    expect(stylesSource).toContain(".app-content a[href]:hover");
    expect(stylesSource).toContain(".app-content button:not(:disabled):active");
    expect(stylesSource).toContain(".app-content a[href]");
  });
});
