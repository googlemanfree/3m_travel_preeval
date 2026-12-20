import { getDestinationGallerySheet } from "@/data/destinationGallery";
import { PremiumCoverImage } from "@/components/PremiumCoverImage";
import { CountryPhotoGallery } from "@/components/CountryPhotoGallery";

type DestinationVisualSheetProps = {
  slugOrId: string;
  countryName: string;
  /** Affiche la galerie créditée sous le hero (photos-pays). */
  showGallery?: boolean;
  className?: string;
};

/**
 * Fiche visuelle unique : même hero + galerie partout (hub, procédures, études).
 */
export function DestinationVisualSheet({
  slugOrId,
  countryName,
  showGallery = true,
  className = "",
}: DestinationVisualSheetProps) {
  const sheet = getDestinationGallerySheet(slugOrId);
  if (!sheet) return null;

  // Avec au moins deux photos créditées, l'en-tête et la photo principale forment une mosaïque (une seule rangée,
  // ~290 px sur ordinateur) au lieu de deux grandes photos empilées qui repoussaient le contenu de la fiche.
  const mosaic = showGallery && sheet.gallery.length >= 2;
  const hero = (
    <PremiumCoverImage
      visual={sheet.hero}
      className={mosaic ? "h-full w-full" : "aspect-[21/9] sm:aspect-[2.4/1]"}
      imgClassName="h-full w-full object-cover"
    />
  );

  return (
    <div className={className} data-testid="destination-visual-sheet" data-slug={sheet.slug}>
      {mosaic ? (
        <CountryPhotoGallery photos={sheet.gallery} country={countryName} lead={hero} />
      ) : (
        <>
          <div className="overflow-hidden rounded-2xl border border-slate-200 shadow-sm">{hero}</div>
          {showGallery && sheet.gallery.length >= 1 && (
            <CountryPhotoGallery photos={sheet.gallery} country={countryName} />
          )}
        </>
      )}
    </div>
  );
}
