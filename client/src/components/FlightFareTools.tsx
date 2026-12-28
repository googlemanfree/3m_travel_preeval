import { AnimatePresence, motion } from "framer-motion";
import { FileText, X } from "lucide-react";
import { fareHighlights, type FareCandidate, type FareView } from "@/data/flightFares";
import { MAX_QUOTED_FLIGHTS, formatXaf } from "@/data/flightQuote";
import { EASE_OUT, MOTION_DURATION } from "@/lib/motionTokens";
import "@/styles/carnetSerie40.css";

export const FARE_VIEW_LABELS: Record<FareView, string> = { cheapest: "Tarif le plus bas", fastest: "Trajet le plus court", direct: "Direct le moins cher" };

/** Repères tirés des vols relevés : un appui classe la liste en conséquence. */
export function FareHighlights({ flights, active, onView }: { flights: Array<FareCandidate & { duration: string; airline: { name: string } }>; active: FareView | null; onView: (view: FareView) => void }) {
  const highlights = fareHighlights(flights);
  if (highlights.length === 0) return null;
  return (
    <div className="fare-marks" role="group" aria-label="Repères de prix" data-testid="fare-highlights">
      {highlights.map(({ view, flight }) => (
        <button key={view} type="button" aria-pressed={active === view} onClick={() => onView(view)} data-testid={`fare-highlight-${view}`} className="desk-choice fare-mark">
          <span className="fare-mark__label">{FARE_VIEW_LABELS[view]}</span>
          <span className="fare-mark__price">{formatXaf(flight.totalPrice)}</span>
          <span className="fare-mark__detail"><span>{flight.duration}</span> · <span>{flight.airline.name}</span></span>
        </button>
      ))}
    </div>
  );
}

/** Rappel des vols choisis pour le devis (ordinateur ; sur téléphone, la barre du bas porte le même bouton). */
export function QuoteTray({ count, onQuote, onClear }: { count: number; onQuote: () => void; onClear: () => void }) {
  return (
    <AnimatePresence>
      {count > 0 && (
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 10 }} transition={{ duration: MOTION_DURATION.step, ease: EASE_OUT }} className="quote-tray" role="region" aria-label="Vols choisis pour le devis" data-testid="quote-tray">
          <p aria-live="polite"><strong>{count} vol{count > 1 ? "s" : ""} sur {MAX_QUOTED_FLIGHTS}</strong> <span>pour votre devis</span></p>
          <div className="flex items-center gap-2">
            <button type="button" onClick={onQuote} className="quote-tray__go"><FileText className="h-4 w-4" aria-hidden="true" /> {count > 1 ? "Comparer et demander un devis" : "Demander un devis"}</button>
            <button type="button" onClick={onClear} aria-label="Vider la sélection" className="quote-tray__clear"><X className="h-4 w-4" aria-hidden="true" /></button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
