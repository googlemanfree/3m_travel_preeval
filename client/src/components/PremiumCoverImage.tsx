import { useEffect, useRef, useState } from "react";
import type { VisualSources } from "@/data/premiumVisuals";
import { DEFAULT_PHOTO_SIZES, photoSrcSet } from "@/lib/responsivePhoto";

type PremiumCoverImageProps = {
  visual: VisualSources;
  className?: string;
  imgClassName?: string;
  /** Priorité de chargement pour les héros au-dessus de la ligne de flottaison. */
  priority?: boolean;
  /** Largeur d'affichage réelle de la photo, pour que le navigateur choisisse la bonne version (défaut : pleine largeur). */
  sizes?: string;
};

/**
 * Plaque bleu nuit à graticule (série 32) : visible pendant le chargement sur réseau lent et si la photo échoue,
 * à la place de l'ancien dégradé bleu vif + halo orange.
 */
const PHOTO_PLATE = "photo-plate";

const isHostedLocalPhoto = (path: string | undefined) =>
  Boolean(path && /^\/(photos-pays|photos-canada)\//.test(path));

/**
 * Affiche d’abord le fallback local (fiable hors manus-storage).
 * Ne bascule vers manus que si aucune photo locale fiable n’est disponible —
 * certains endpoints manus renvoient un placeholder bleu en HTTP 200.
 */
export function PremiumCoverImage({
  visual,
  className = "",
  imgClassName = "h-full w-full object-cover",
  priority = false,
  sizes = DEFAULT_PHOTO_SIZES,
}: PremiumCoverImageProps) {
  const reliable = visual.localFallback || visual.desktop;
  const preferred = visual.desktop;
  const [src, setSrc] = useState(reliable);
  const [failed, setFailed] = useState(false);
  // Photos différées : elles « se développent » sur la plaque une fois chargées. Le héros (priority) s'affiche tel quel.
  // Visible par défaut (HTML pré-rendu, script absent) ; masquée seulement après montage si elle n'est pas encore chargée.
  const [developed, setDeveloped] = useState(true);
  const imgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    if (priority) return;
    const img = imgRef.current;
    // Déjà en cache : pas de fondu à attendre.
    setDeveloped(Boolean(img && img.complete && img.naturalWidth > 0));
  }, [src, priority]);

  useEffect(() => {
    const nextReliable = visual.localFallback || visual.desktop;
    setFailed(false);
    setSrc(nextReliable);

    if (!visual.desktop || visual.desktop === nextReliable) return;
    // Ne jamais remplacer une photo Wikimedia locale par manus-storage.
    if (isHostedLocalPhoto(nextReliable) && !isHostedLocalPhoto(visual.desktop)) return;

    let cancelled = false;
    const probe = new Image();
    probe.decoding = "async";
    probe.onload = () => {
      if (!cancelled) setSrc(visual.desktop);
    };
    probe.onerror = () => {
      /* garder le fallback local */
    };
    probe.src = visual.desktop;

    return () => {
      cancelled = true;
      probe.onload = null;
      probe.onerror = null;
    };
  }, [visual.desktop, visual.localFallback, visual.mobile]);

  if (failed) {
    return (
      <div
        className={`${PHOTO_PLATE} ${className}`}
        aria-hidden="true"
        data-testid="premium-cover-fallback"
      >
        <span className="photo-plate__fallback">3M · photo indisponible</span>
      </div>
    );
  }

  const showMobileSource = Boolean(
    visual.mobile && visual.mobile !== preferred && src === preferred,
  );

  return (
    <div className={`overflow-hidden ${PHOTO_PLATE} ${className}`}>
      <picture>
        {showMobileSource ? <source media="(max-width: 767px)" srcSet={visual.mobile} /> : null}
        <img
          ref={imgRef}
          src={src}
          srcSet={photoSrcSet(src)}
          sizes={photoSrcSet(src) ? sizes : undefined}
          alt={visual.alt}
          loading={priority ? "eager" : "lazy"}
          decoding="async"
          fetchPriority={priority ? "high" : "auto"}
          className={imgClassName}
          data-develop={priority ? undefined : developed ? "done" : "pending"}
          onLoad={() => setDeveloped(true)}
          onError={() => {
            if (visual.localFallback && src !== visual.localFallback) {
              setSrc(visual.localFallback);
              return;
            }
            if (src !== reliable && reliable) {
              setSrc(reliable);
              return;
            }
            setFailed(true);
          }}
        />
      </picture>
    </div>
  );
}
