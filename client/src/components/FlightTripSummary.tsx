import { useState } from "react";
import { BaggageRows, FlightItinerary } from "@/components/FlightItinerary";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { cabinLabelFr, describeFlightLeg, formatFlightDateFr } from "@shared/flightLegDisplay";
import { mergeBaggage, type ItineraryLeg } from "@shared/flightItinerary";

type SummaryProps = { flight: ItineraryLeg | undefined; returnFlight: ItineraryLeg | null; total: string; passengers: string | null };

const totalLabel = (roundTrip: boolean) => `Tarif relevé${roundTrip ? " aller-retour" : ""} (à confirmer)`;

/** Un vol du récapitulatif : trajet, jour et heures, compagnie et numéro, escales et durée (aller et retour avec le même niveau de détail). */
function RecapLeg({ title, leg, testId }: { title: string; leg: ItineraryLeg; testId: string }) {
  const text = describeFlightLeg(leg);
  return (
    <div className="border-b border-dashed border-slate-300 pb-4" data-testid={testId}>
      <p className="text-xs font-bold uppercase tracking-wide text-[#8a5a12]">{title}</p>
      <div className="leg-route my-1" aria-hidden="true">
        {Array.from({ length: Math.min(3, Math.max(0, leg.stops ?? 0)) }, (_, index) => <span key={index} className="leg-route__stop" />)}
      </div>
      <p className="mt-0.5 font-semibold text-slate-900">{text.route}</p>
      <p className="text-slate-800">{text.when}</p>
      <p className="text-xs text-slate-600">{text.carrier}</p>
      <p className="text-xs text-slate-600">{text.details}</p>
      {(leg.segments?.length ?? 0) > 0 && (
        <details className="leg-details">
          <summary>{(leg.segments?.length ?? 0) > 1 ? "Voir les escales et l’attente" : "Voir le détail du vol"}</summary>
          <FlightItinerary leg={leg} />
        </details>
      )}
    </div>
  );
}

/** Tout ce qu'il faut savoir avant de demander la réservation : vols, voyageurs, bagages, puis le total. */
export function FlightTripDetails({ flight, returnFlight, total, passengers }: SummaryProps) {
  return (
    <div className="space-y-4 text-sm text-slate-600">
      {flight ? (
        <>
          <RecapLeg title="Vol aller" leg={flight} testId="checkout-outbound-leg" />
          {returnFlight && <RecapLeg title="Vol retour" leg={returnFlight} testId="checkout-return-leg" />}
        </>
      ) : (
        <div className="flex justify-between gap-3"><span>Vol</span><span className="font-semibold text-slate-900">Non sélectionné</span></div>
      )}
      <div className="flex justify-between gap-3"><span>Classe</span><span className="font-semibold text-slate-900">{flight ? cabinLabelFr(flight.cabinClass) : "À confirmer"}</span></div>
      {passengers && <div className="flex justify-between gap-3" data-testid="checkout-passengers"><span>Voyageurs</span><span className="text-right font-semibold text-slate-900">{passengers}</span></div>}
      {flight && <BaggageRows baggage={mergeBaggage(flight.baggage, returnFlight?.baggage, Boolean(returnFlight))} testId="checkout-baggage" />}
      <div className="trip-total">
        <span>{totalLabel(Boolean(returnFlight))}</span>
        <strong>{total}</strong>
      </div>
    </div>
  );
}

/** Téléphone : trajet, dates et total restent en bas de l'écran pendant la saisie ; un appui ouvre le détail complet. */
export function FlightTripBar(props: SummaryProps & { flight: ItineraryLeg }) {
  const [open, setOpen] = useState(false);
  const { flight, returnFlight, total } = props;
  const dates = [flight.departureDate, returnFlight?.departureDate].filter(Boolean).map((date) => formatFlightDateFr(date).replace(/ \d{4}$/, ""));
  return (
    <>
      <div className="trip-bar md:hidden" data-testid="booking-trip-bar" role="region" aria-label="Votre voyage">
        <div className="min-w-0 flex-1">
          <p className="trip-bar__route">{flight.originCity || flight.origin} <span className="font-sans">→</span> {flight.destinationCity || flight.destination}</p>
          <p className="trip-bar__dates">{dates.join(" · ")}</p>
          <p className="trip-bar__total">{total} <span>à confirmer</span></p>
        </div>
        <button type="button" onClick={() => setOpen(true)} className="trip-bar__button" aria-haspopup="dialog">Voir le voyage</button>
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[85vh] overflow-y-auto border-[#e0d4ba] bg-[#fffdf8] sm:max-w-lg dark:border-slate-700 dark:bg-[#0d1b2e]">
          <DialogTitle className="carnet-title pr-8 text-xl text-slate-900 dark:text-slate-50">Votre voyage</DialogTitle>
          <DialogDescription className="text-sm text-slate-700 dark:text-slate-300">Le tarif et les places sont revalidés par un conseiller avant tout paiement.</DialogDescription>
          <FlightTripDetails {...props} />
        </DialogContent>
      </Dialog>
    </>
  );
}
