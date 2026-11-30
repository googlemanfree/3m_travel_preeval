import React, { useState } from "react";
import { MapPin } from "lucide-react";

/**
 * Carte intégrée chargée À LA DEMANDE : tant que le visiteur ne clique pas, aucun script de carte n'est téléchargé
 * (la carte intégrée pèse plus de 500 Ko et dépose des cookies tiers). Le lien « Ouvrir l'itinéraire » reste disponible à côté.
 */
export default function DeferredMapFrame({ src, title, height = 300, address }: { src: string; title: string; height?: number; address?: string }) {
  const [shown, setShown] = useState(false);
  if (shown) {
    return <iframe src={src} title={title} width="100%" height={height} style={{ border: 0 }} allowFullScreen={true} loading="lazy" referrerPolicy="no-referrer-when-downgrade" />;
  }
  return (
    <div className="flex flex-col items-center justify-center gap-3 bg-slate-100 px-4 text-center" style={{ height }} data-testid="deferred-map">
      <MapPin className="h-8 w-8 text-blue-700" aria-hidden="true" />
      {address && <p className="max-w-sm text-sm text-slate-700">{address}</p>}
      <button type="button" onClick={() => setShown(true)} className="inline-flex min-h-11 items-center rounded-lg bg-blue-700 px-4 py-2 text-sm font-bold text-white hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400" data-testid="deferred-map-show">
        Afficher la carte interactive
      </button>
      <p className="text-xs text-slate-600">La carte vient de Google Maps : elle n’est chargée que si vous l’affichez.</p>
    </div>
  );
}
