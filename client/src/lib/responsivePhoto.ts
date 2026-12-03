/**
 * Versions réduites des photos hébergées (/photos-pays, /photos-canada).
 * Les fichiers `-480.webp` et `-800.webp` sont produits par scripts/make-photo-variants.py ;
 * le JPEG d'origine (1100 ou 1200 px) reste la version pour grand écran.
 */
const LOCAL_PHOTO = /^(\/photos-(?:pays|canada)\/[^?#]+)\.jpg$/i;

/** Largeur déclarée pour le JPEG d'origine (les photos font 1100 ou 1200 px). */
const ORIGINAL_WIDTH = 1100;

/** Taille d'affichage par défaut : pleine largeur (cas des bandeaux). Les grilles précisent leur propre valeur pour économiser davantage. */
export const DEFAULT_PHOTO_SIZES = "100vw";

/** `srcset` d'une photo hébergée, ou `undefined` pour toute autre image (aucun changement dans ce cas). */
export function photoSrcSet(src: string | undefined | null): string | undefined {
  if (!src) return undefined;
  const match = LOCAL_PHOTO.exec(src);
  if (!match) return undefined;
  const base = match[1];
  return `${base}-480.webp 480w, ${base}-800.webp 800w, ${src} ${ORIGINAL_WIDTH}w`;
}
