import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(resolve(__dirname, "..", path), "utf8");

describe("Série 33 — éléments communs au style carnet", () => {
  const css = read("client/src/styles/carnetSerie33.css");

  it("la feuille est chargée par l'application, après la série 32", () => {
    const app = read("client/src/App.tsx");
    expect(app).toContain('import "./styles/carnetSerie33.css";');
    expect(app.indexOf("carnetSerie33.css")).toBeGreaterThan(app.indexOf("carnetSerie32.css"));
  });

  it("barre de navigation : trait bleu nuit et escale dorée, plus de dégradé cyan ni de halo", () => {
    const bar = read("client/src/components/NavigationProgress.tsx");
    expect(bar).not.toMatch(/from-blue-500|via-cyan-400|shadow-\[0_0_10px/);
    expect(bar).toContain('className="nav-route__line"');
    expect(css).toMatch(/\.nav-route__line \{[^}]*background: #0a2b5c/);
    expect(css).toMatch(/\.nav-route__line::after \{[^}]*background: #d5a84b/);
  });

  it("bouton E-Visa : tampon papier lisible, sans zoom, soulèvement ni rotation d'icône", () => {
    const navbar = read("client/src/components/Navbar.tsx");
    const evisa = navbar.slice(navbar.indexOf('href="/evisas"'), navbar.indexOf("E-Visa\n", navbar.indexOf('href="/evisas"')));
    expect(evisa).toContain("evisa-stamp");
    expect(evisa).not.toMatch(/hover:scale|hover:-translate-y|group-hover:rotate|text-white|from-\[#b98525\]/);
    expect(css).toMatch(/\.evisa-stamp \{[^}]*color: #0a2b5c/);
  });

  it("notifications : fiche papier à filet coloré, sans aplats vifs ni flou", () => {
    const sonner = read("client/src/components/ui/sonner.tsx");
    expect(sonner).not.toContain("richColors");
    expect(sonner).not.toContain("backdrop-blur");
    expect(sonner).toContain("carnet-toast");
    expect(sonner).toContain('"--normal-bg": "var(--toast-paper, var(--popover))"');
    for (const type of ["success", "error", "warning", "info"]) {
      expect(css).toContain(`[data-sonner-toast][data-type="${type}"] { box-shadow: inset 3px 0 0`);
    }
  });

  it("fenêtres : feuille opaque qui monte en fondu, plus de zoom ni de flou", () => {
    for (const file of ["client/src/components/ui/dialog.tsx", "client/src/components/ui/alert-dialog.tsx"]) {
      const source = read(file);
      expect(source).not.toMatch(/zoom-in-95|zoom-out-95|backdrop-blur/);
      expect(source).toContain("carnet-sheet");
      expect(source).toContain("data-[state=open]:slide-in-from-bottom-2");
      expect(source).toContain("motion-reduce:data-[state=open]:animate-none");
    }
  });

  it("accès membres et vérification admin : bleu nuit et escale, plus de bleu vif ni de barre en boucle", () => {
    const auth = read("client/src/components/AuthGuard.tsx");
    expect(auth).not.toMatch(/#2563EB|#1E3A8A|bg-blue-50|bg-blue-500|rounded-full animate-spin/);
    const admin = read("client/src/components/AdminGuard.tsx");
    expect(admin).not.toMatch(/repeat: Infinity|from-blue-600 via-sky-500|#e8f1ff/);
    expect(admin).toContain("route-loader route-loader--on-light");
  });

  it("plus de zoom au survol sur les boutons de partage, l'assistant et les icônes de services ; CTA employeur en bleu nuit", () => {
    expect(read("client/src/components/SocialShareButtons.tsx")).not.toMatch(/hover:scale| active:scale/);
    expect(read("client/src/components/AiCopilotWidgetEnhanced.tsx")).not.toContain("hover:scale-110");
    expect(read("client/src/components/ServicesSection.tsx")).not.toContain("group-hover:scale-110");
    // Bloc employeurs déplacé de l'accueil vers la page Partenaires (PR 415).
    const partners = read("client/src/pages/PartnersHub.tsx");
    const cta = partners.slice(partners.indexOf('data-testid="home-employer-need-cta"'), partners.indexOf('data-testid="home-employer-need-cta"') + 400);
    expect(cta).toContain("bg-[#0a2b5c]");
    expect(cta).not.toContain("bg-amber-500");
  });
});
