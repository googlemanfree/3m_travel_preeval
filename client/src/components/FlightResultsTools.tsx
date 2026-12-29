import React, { useState } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { Slider } from "@/components/ui/slider";
import { DEPARTURE_SLOTS, STOP_LABELS, type DepartureSlot } from "@/data/flightFilters";
import { formatFlightDateFr } from "@shared/flightLegDisplay";
import "@/styles/carnetSerie42.css";

const fcfa = (amount: number) => `${Math.round(amount).toLocaleString("fr-FR")} FCFA`;

export type AirlineOption = { code: string; name: string; logo: string; lowest: number | null; count: number };

/** Logo de compagnie dans une liste ; retiré s'il ne charge pas (jamais de carré vide). */
function SmallLogo({ src }: { src: string }) {
  const [failed, setFailed] = useState(false);
  return src && !failed ? <img src={src} alt="" className="h-5 w-5 object-contain" loading="lazy" onError={() => setFailed(true)} /> : null;
}

type PanelProps = {
  /** Distingue les deux exemplaires du panneau (colonne et feuille sur téléphone) : deux groupes de boutons radio séparés. */
  scope: string;
  alliance: string;
  onAlliance: (value: string) => void;
  maxStops: number | null;
  onMaxStops: (value: number | null) => void;
  slots: DepartureSlot[];
  onSlots: (value: DepartureSlot[]) => void;
  hours: { min: number; max: number } | null;
  maxHours: number | null;
  onMaxHours: (value: number | null) => void;
  airlines: AirlineOption[];
  selectedAirlines: string[];
  onAirlines: (value: string[]) => void;
  price: { min: number; max: number; value: number };
  onPrice: (value: number) => void;
};

const toggle = <T,>(list: T[], value: T): T[] => (list.includes(value) ? list.filter((item) => item !== value) : [...list, value]);

/** Filtres des résultats : la même liste dans la colonne (ordinateur) et dans la feuille qui s'ouvre sur téléphone. */
export function FlightFiltersPanel({ scope, alliance, onAlliance, maxStops, onMaxStops, slots, onSlots, hours, maxHours, onMaxHours, airlines, selectedAirlines, onAirlines, price, onPrice }: PanelProps) {
  const priceTop = price.min + Math.ceil((price.max - price.min) / 10000) * 10000;
  return (
    <div className="flight-filters">
      <fieldset>
        <legend>Escales</legend>
        {[{ label: "Tous", value: null }, ...[0, 1, 2].map((value) => ({ label: STOP_LABELS[value], value }))].map((option) => (
          <label key={String(option.value)} className="flight-filters__row">
            <input type="radio" name={`stops-${scope}`} checked={maxStops === option.value} onChange={() => onMaxStops(option.value)} />
            <span>{option.label}</span>
          </label>
        ))}
      </fieldset>

      <fieldset>
        <legend>Heure de départ</legend>
        <div className="grid grid-cols-2 gap-2">
          {DEPARTURE_SLOTS.map((slot) => (
            <button key={slot.id} type="button" aria-pressed={slots.includes(slot.id)} onClick={() => onSlots(toggle(slots, slot.id))} className="desk-choice min-h-12 px-2 text-left text-sm" data-testid={`slot-${slot.id}`}>
              <strong className="block">{slot.label}</strong><span className="text-xs">{slot.hours}</span>
            </button>
          ))}
        </div>
      </fieldset>

      {hours && (
        <fieldset data-testid="duration-filter">
          <legend>Durée du voyage</legend>
          <Slider aria-label="Durée maximale du voyage, en heures" min={hours.min} max={hours.max} step={1} value={[maxHours ?? hours.max]} onValueChange={([value]) => onMaxHours(value >= hours.max ? null : value)} className="my-3" />
          <p className="text-sm font-bold">{maxHours === null ? "Toutes les durées" : <><span>Au plus</span> {maxHours} h</>}</p>
        </fieldset>
      )}

      {airlines.length > 0 && (
        <fieldset>
          <legend>Compagnies</legend>
          {airlines.map((airline) => (
            <label key={airline.code} className="flight-filters__row">
              <input type="checkbox" checked={selectedAirlines.includes(airline.code)} onChange={() => onAirlines(toggle(selectedAirlines, airline.code))} />
              <SmallLogo src={airline.logo} />
              <span className="min-w-0 flex-1">{airline.name}</span>
              {airline.lowest !== null && <span className="flight-filters__price">{fcfa(airline.lowest)}</span>}
            </label>
          ))}
          <p className="mt-1 text-xs">Tarif relevé le plus bas de chaque compagnie.</p>
        </fieldset>
      )}

      <fieldset>
        <legend>Budget max</legend>
        <Slider aria-label="Budget maximum" min={price.min} max={Math.max(priceTop, price.min + 10000)} step={10000} value={[price.value]} onValueChange={([value]) => onPrice(value)} className="my-3" />
        <p className="text-sm font-bold tabular-nums">≤ {fcfa(Math.min(price.value, price.max))}</p>
      </fieldset>

      <fieldset>
        <legend>Alliance aérienne</legend>
        <select aria-label="Alliance aérienne" value={alliance} onChange={(event) => onAlliance(event.target.value)} className="flight-filters__select">
          <option value="ALL">Toutes les alliances</option>
          <option value="SkyTeam">SkyTeam (Air France, Kenya...)</option>
          <option value="Star Alliance">Star Alliance (Ethiopian, Lufthansa...)</option>
          <option value="Oneworld">Oneworld (Qatar, RAM...)</option>
          <option value="Autre">Autres compagnies</option>
        </select>
      </fieldset>
    </div>
  );
}

export type FilterChip = { id: string; label: string; onRemove: () => void };

/** Filtres en cours, chacun retirable d'un geste : on voit toujours pourquoi un vol n'apparaît pas. */
export function ActiveFilterChips({ chips, onReset }: { chips: FilterChip[]; onReset: () => void }) {
  if (chips.length === 0) return null;
  return (
    <div className="mb-4 flex flex-wrap items-center gap-2" data-testid="active-filters" role="group" aria-label="Filtres en cours">
      {chips.map((chip) => (
        <button key={chip.id} type="button" onClick={chip.onRemove} className="filter-chip" data-testid="filter-chip">
          <span className="sr-only">Retirer le filtre</span><span>{chip.label}</span><X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      ))}
      <button type="button" onClick={onReset} className="min-h-11 px-2 text-sm font-semibold underline underline-offset-4">Tout effacer</button>
    </div>
  );
}

/** Un jour plus tôt ou plus tard, sans remonter au formulaire. Chaque appui lance une vraie recherche : rien n'est relevé d'avance. */
export function DayStepper({ date, previous, next, onPick }: { date: string; previous: string | null; next: string; onPick: (date: string) => void }) {
  return (
    <nav className="day-stepper" aria-label="Changer le jour de départ" data-testid="day-stepper">
      <button type="button" disabled={!previous} onClick={() => previous && onPick(previous)} data-testid="day-previous"><ChevronLeft className="h-4 w-4 shrink-0" aria-hidden="true" /><span><span className="day-stepper__hint">Jour précédent</span>{previous && <span className="day-stepper__date">{formatFlightDateFr(previous)}</span>}</span></button>
      <p aria-current="date"><span className="day-stepper__hint">Départ</span><strong>{formatFlightDateFr(date)}</strong></p>
      <button type="button" onClick={() => onPick(next)} data-testid="day-next"><span><span className="day-stepper__hint">Jour suivant</span><span className="day-stepper__date">{formatFlightDateFr(next)}</span></span><ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" /></button>
    </nav>
  );
}
