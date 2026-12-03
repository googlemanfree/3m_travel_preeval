import { OFFICIAL_SITE_ORIGIN } from "./canonicalDomain";
import { getIndexablePublicPaths } from "./publicPrerender";
import { SITE_UPDATES } from "../client/src/data/siteUpdates";
import { CRS_SOURCE } from "../shared/crsScore";

const xmlEscape = (value: string) => value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[char] ?? char);

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Date de dernière modification (`lastmod`), uniquement quand elle est connue et réelle :
 *  - une page citée dans « Quoi de neuf » (src/data/siteUpdates.ts) prend la date de sa dernière mise à jour publiée ;
 *  - « Quoi de neuf » prend la date de la mise à jour la plus récente ;
 *  - la calculatrice CRS prend aussi la date de la dernière relecture du barème sur canada.ca.
 * Aucune autre page n'a de date : une date approximative (par exemple celle de la mise en ligne) serait fausse pour la plupart des pages,
 * et les moteurs de recherche ignorent les `lastmod` qui ne suivent pas de vrais changements.
 */
export function sitemapLastmodByPath(): Map<string, string> {
  const dates = new Map<string, string>();
  const keep = (path: string, day: string) => {
    if (!ISO_DAY.test(day)) return;
    const current = dates.get(path);
    if (!current || day > current) dates.set(path, day);
  };
  let newest = "";
  for (const update of SITE_UPDATES) {
    const day = update.publishedAt.slice(0, 10);
    if (!ISO_DAY.test(day)) continue;
    keep(update.pagePath.split("#")[0], day);
    if (day > newest) newest = day;
  }
  if (newest) keep("/quoi-de-neuf", newest);
  keep("/canada/crs", CRS_SOURCE.verifiedAt);
  return dates;
}

export function renderSitemapXml() {
  const lastmod = sitemapLastmodByPath();
  const urls = getIndexablePublicPaths()
    .map((pagePath) => {
      const day = lastmod.get(pagePath);
      return `  <url><loc>${xmlEscape(`${OFFICIAL_SITE_ORIGIN}${pagePath}`)}</loc>${day ? `<lastmod>${day}</lastmod>` : ""}</url>`;
    })
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

export function renderRobotsTxt() {
  return [
    "User-agent: *",
    "Allow: /",
    "Disallow: /admin",
    "Disallow: /login",
    "Disallow: /panier",
    "Disallow: /mon-espace",
    "Disallow: /mon-dossier",
    "Disallow: /document-upload",
    // /flights est volontairement indexable (voir PUBLIC_PAGES) : la demande de réservation, elle, reste sous /flight-booking/.
    "Disallow: /mes-vols-favoris",
    "Disallow: /flight-booking/",
    "Disallow: /api/",
    `Sitemap: ${OFFICIAL_SITE_ORIGIN}/sitemap.xml`,
    "",
  ].join("\n");
}
