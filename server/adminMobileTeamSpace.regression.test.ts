import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(resolve(__dirname, "..", path), "utf8");

/**
 * Espace équipe sur téléphone et connexion lente (audit du 15/12/2026, Pixel 5 393 px).
 * Défauts constatés : en-tête admin fixe de 780 px qui recouvrait tout l'écran au défilement, fiche 360° plus large que l'écran
 * avec un pied « Fermer » écrasé sur le contenu, 86 requêtes à l'ouverture du tableau de bord (une erreur « Please login » relançait tout),
 * liste des candidatures en tableau à défilement horizontal, filtres sur trois écrans.
 */
describe("espace équipe sur téléphone", () => {
  const dashboard = read("client/src/pages/AdminDashboard.tsx");
  const manager = read("client/src/pages/CandidatesManager.tsx");
  const css = read("client/src/index.css");

  it("l'en-tête du tableau de bord n'est fixe qu'à partir de la tablette et replie les outils occasionnels", () => {
    expect(dashboard).toContain('data-testid="admin-dashboard-header" className="glass-admin-header relative z-40 bg-gradient-to-r md:sticky md:top-0 md:z-50');
    expect(dashboard).toContain('data-testid="admin-header-tools-toggle"');
    expect(dashboard).toContain('id="admin-header-tools"');
  });

  it("la recherche de destinations du site public est masquée dans l'administration", () => {
    expect(read("client/src/components/Navbar.tsx")).toContain("data-site-mobile-search");
    expect(css).toContain('.premium-header[data-admin-area="true"] [data-site-mobile-search]');
  });

  it("la fiche 360° tient dans l'écran et garde son pied « Fermer »", () => {
    expect(dashboard).toContain('data-testid="candidate360-dialog" className="flex h-[calc(100dvh-1rem)]');
    expect(dashboard).toContain("grid w-full max-w-[1920px] grid-cols-[minmax(0,1fr)]");
    expect(css).toContain('[data-testid="candidate360-dialog"] button:not([role="checkbox"])');
  });

  it("le tableau de bord d'un conseiller ne déclenche plus de reprise de session (listApplications accepte la session d'équipe)", () => {
    const router = read("server/routers/application.ts");
    const proc = router.slice(router.indexOf("listApplications:"), router.indexOf("adminSetOpeningFee"));
    expect(proc).toContain("listApplications: publicProcedure");
    expect(proc).toContain("requireAdminSessionFromCookie(ctx.req.headers.cookie)");
    expect(proc).toContain("requireValidAdminSession(input.sessionToken)");
  });

  it("la liste des candidatures passe en fiches et les filtres se replient sur téléphone", () => {
    expect(manager).toContain('className="admin-stack-table w-full"');
    expect(manager).toContain('data-testid="mobile-filters-toggle"');
    expect(manager).toContain('data-mobile-filters={showMobileFilters ? "open" : "closed"}');
    expect(css).toContain("table.admin-stack-table > thead");
  });

  it("Tableau du jour : deux dossiers par groupe sur téléphone ; cloche ralentie sur connexion lente ; recherche globale vers les dossiers", () => {
    expect(read("client/src/components/DailyWorkboardPanel.tsx")).toContain("const MOBILE_GROUP_PREVIEW = 2;");
    expect(read("client/src/components/AdminNotificationBell.tsx")).toContain("refetchInterval: bellPollingMs()");
    expect(dashboard).toContain('data-testid="global-search-dossiers"');
  });
});
