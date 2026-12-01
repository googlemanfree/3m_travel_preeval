/**
 * Registre de relecture des pages publiques. Une page n'affiche une date de « dernière vérification / relecture » QUE si un administrateur
 * l'a marquée relue dans ce registre. Les pages à fort trafic sont à relire en premier.
 */
export const PAGE_REVIEW_PREFIX = "page_review:";

export type PageReview = { path: string; reviewedAt: string; reviewedBy: string; note: string | null };

/** Chemin canonique : sans paramètres, sans ancre, sans « / » final (sauf l'accueil), en minuscules. */
export function normalizeReviewPath(value: string): string {
  const raw = (value || "/").split("#")[0].split("?")[0].trim().toLowerCase();
  const withSlash = raw.startsWith("/") ? raw : `/${raw}`;
  return withSlash.length > 1 ? withSlash.replace(/\/+$/, "") : "/";
}

export const reviewKey = (path: string) => `${PAGE_REVIEW_PREFIX}${normalizeReviewPath(path)}`.slice(0, 100);

/** Ordre de relecture demandé : accueil, Canada, Luxembourg, Belgique, procédures, tarifs, partenaires, puis le reste. */
const PRIORITY_PATTERNS: Array<(path: string) => boolean> = [
  (path) => path === "/",
  (path) => path === "/canada" || path.startsWith("/canada/"),
  (path) => path.includes("luxembourg"),
  (path) => path.includes("belgique") || path.includes("belgium"),
  (path) => path === "/procedures",
  (path) => path === "/tarifs",
  (path) => path === "/partenaires" || path.startsWith("/partenaires/") || path === "/agences-placement" || path === "/employeurs",
];

/** Rang de priorité (0 = d'abord) ; le reste est renvoyé après les pages prioritaires. */
export function reviewPriority(path: string): number {
  const normalized = normalizeReviewPath(path);
  const index = PRIORITY_PATTERNS.findIndex((match) => match(normalized));
  return index === -1 ? PRIORITY_PATTERNS.length : index;
}

export type ReviewRow = { path: string; priority: number; review: PageReview | null };

/** Liste ordonnée : pages prioritaires d'abord, non relues avant relues, puis ordre alphabétique. */
export function buildReviewRows(paths: string[], reviews: PageReview[]): { rows: ReviewRow[]; total: number; reviewed: number } {
  const byPath = new Map(reviews.map((review) => [normalizeReviewPath(review.path), review]));
  const unique = Array.from(new Set(paths.map(normalizeReviewPath)));
  const rows = unique.map((path) => ({ path, priority: reviewPriority(path), review: byPath.get(path) ?? null }));
  rows.sort((a, b) => a.priority - b.priority || Number(Boolean(a.review)) - Number(Boolean(b.review)) || a.path.localeCompare(b.path));
  return { rows, total: rows.length, reviewed: rows.filter((row) => row.review).length };
}

/** Date publique d'une page : seulement si elle est marquée relue ; sinon rien (jamais une date par défaut). */
export function publicReviewDate(path: string, reviews: Record<string, string> | null | undefined): string | null {
  const date = reviews?.[normalizeReviewPath(path)];
  return date && !Number.isNaN(Date.parse(date)) ? date : null;
}
