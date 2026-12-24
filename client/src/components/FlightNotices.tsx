import "@/styles/carnetSerie38.css";
import { FLIGHT_LEG_LABELS, FLIGHT_UPDATE_LABELS, FLIGHT_UPDATE_TONES, flightUpdateLine, type FlightUpdate } from "@shared/flightUpdates";

const publishedLabel = (iso: string) => new Date(iso).toLocaleString("fr-FR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });

/** Informations de vol relevées par l'agence, la plus récente d'abord, toujours datées. Rien n'est affiché sans information publiée. */
export default function FlightNotices({ updates, className = "" }: { updates: FlightUpdate[] | undefined; className?: string }) {
  if (!updates || updates.length === 0) return null;
  return (
    <ul className={`grid gap-2 ${className}`} aria-label="Informations de vol" data-testid="flight-notices">
      {updates.map((update) => {
        const line = flightUpdateLine(update);
        return (
          <li key={update.id} className="flight-notice" data-tone={FLIGHT_UPDATE_TONES[update.kind]}>
            <p className="flight-notice__title">{FLIGHT_LEG_LABELS[update.leg]} : {FLIGHT_UPDATE_LABELS[update.kind].toLowerCase()}</p>
            {line && <p className="first-letter:uppercase">{line}</p>}
            {update.note && <p className="whitespace-pre-line">{update.note}</p>}
            <p className="flight-notice__meta">Relevé par l’agence le {publishedLabel(update.publishedAt)}. Revérifiez auprès de la compagnie avant de partir.</p>
          </li>
        );
      })}
    </ul>
  );
}
