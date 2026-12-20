/**
 * Navigation interne de l'administration depuis la cloche (et tout lien « /admin?open=… » ou « /admin?tab=… »).
 *
 * Le tableau de bord lit ?open= et ?tab= une seule fois, au montage. Si l'on est déjà sur /admin, changer l'adresse
 * ne remonte pas la page : on prévient donc le tableau de bord par un événement, qu'il applique tout de suite
 * (fiche 360° ouverte ou section affichée), sans recharger la page — utile sur une connexion lente.
 */

export const ADMIN_NAVIGATE_EVENT = "3m-admin-navigate";

export type AdminNavigateDetail = { open: string | null; tab: string | null };

export function parseAdminHref(href: string): { pathname: string; detail: AdminNavigateDetail } {
  const url = new URL(href, "https://local.invalid");
  return { pathname: url.pathname, detail: { open: url.searchParams.get("open"), tab: url.searchParams.get("tab") } };
}

export function openAdminLink(href: string, navigate: (to: string) => void): void {
  if (!href.startsWith("/admin")) return;
  const { pathname, detail } = parseAdminHref(href);
  if (typeof window !== "undefined" && pathname === "/admin" && window.location.pathname === "/admin") {
    window.dispatchEvent(new CustomEvent<AdminNavigateDetail>(ADMIN_NAVIGATE_EVENT, { detail }));
    return;
  }
  navigate(href);
}
