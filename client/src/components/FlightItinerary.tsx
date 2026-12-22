import "@/styles/carnetSerie38.css";
import { Luggage, Moon, Plane } from "lucide-react";
import { LAYOVER_ALERT_LABELS, baggageLines, itinerarySteps, type FlightBaggage, type ItineraryLeg } from "@shared/flightItinerary";

/** Vol par vol, avec l'attente à chaque escale. Rien n'est affiché quand la source n'a pas donné le détail des étapes. */
export function FlightItinerary({ leg, testId }: { leg: ItineraryLeg; testId?: string }) {
  const steps = itinerarySteps(leg);
  if (steps.length === 0) return null;
  return (
    <ol className="leg-steps" data-testid={testId}>
      {steps.map((step, index) => step.type === "flight" ? (
        <li key={index} className="leg-steps__flight" data-testid="flight-segment">
          <span className="leg-steps__mark" aria-hidden="true"><Plane className="h-3 w-3" /></span>
          <p className="leg-steps__date">{step.date}</p>
          <p><strong>{step.departure}</strong> {step.from}</p>
          <p><strong>{step.arrival}</strong> {step.to}{step.arrivalDate ? <span className="leg-steps__next-day"> arrivée le {step.arrivalDate}</span> : null}</p>
          <p className="leg-steps__notes">{[step.carrier, ...step.notes].join(" · ")}</p>
        </li>
      ) : (
        <li key={index} className="leg-steps__layover" data-alert={step.alert ?? undefined} data-testid="flight-layover">
          <span className="leg-steps__mark" aria-hidden="true">{step.alert === "overnight" ? <Moon className="h-3 w-3" /> : null}</span>
          <p>Escale à {step.place} : <strong>{step.duration}</strong> d’attente</p>
          {step.alert && <p className="leg-steps__notes">{LAYOVER_ALERT_LABELS[step.alert]}</p>}
        </li>
      ))}
    </ol>
  );
}

/** Bagage cabine et bagage en soute, toujours sur deux lignes : « à confirmer » quand la source ne dit rien. */
export function BaggageRows({ baggage, testId }: { baggage: FlightBaggage | null | undefined; testId?: string }) {
  const lines = baggageLines(baggage);
  return (
    <div data-testid={testId}>
      <dl className="bag-rows">
        {lines.map((line) => (
          <div key={line.key} data-known={line.known}>
            <dt><Luggage className="h-4 w-4" aria-hidden="true" />{line.label}</dt>
            <dd>{line.value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-1 text-xs text-slate-600">{lines.some((line) => line.known) ? "Annoncé avec le tarif relevé ; poids et conditions confirmés par un conseiller." : "La source du tarif ne le précise pas : un conseiller vous le confirme avant tout paiement."}</p>
    </div>
  );
}
