/**
 * Photos, logos et polices sans empreinte dans le nom : conservés 7 jours, puis renouvelés discrètement en arrière-plan.
 * Le HTML des pages, lui, reste revalidé à chaque visite (voir vite.ts).
 */
export const STATIC_IMAGE_CACHE_CONTROL = "public, max-age=604800, stale-while-revalidate=86400";
