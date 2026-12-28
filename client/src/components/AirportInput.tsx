import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { normalizeAirportText, popularAirports, resolveAirportText, searchAirports, type AirportSuggestion } from "@shared/airports";

/** Un code de trois lettres absent du référentiel reste cherchable : le fournisseur connaît tous les aéroports. */
const unlistedCode = (text: string): string | null => (/^[A-Za-z]{3}$/.test(text.trim()) ? text.trim().toUpperCase() : null);

/**
 * Champ « ville, pays ou code IATA » : suggestions instantanées (référentiel embarqué, aucun appel réseau), clavier et tactile.
 * Une saisie laissée incomplète n'est jamais remplacée en silence : le champ le signale (`onPendingChange`) et la page
 * n'envoie pas de recherche sur l'ancien aéroport.
 *
 * `freeText` (demande de devis) : un conseiller lit la demande, une ville hors liste est donc transmise telle quelle.
 */
export function AirportInput({
  label, value, onChange, onPendingChange, onText, placeholder, icon, name, required, freeText = false,
}: {
  label: string;
  value: string;
  onChange: (iata: string) => void;
  onPendingChange?: (pending: boolean) => void;
  /** Texte affiché dans le champ, à chaque frappe. */
  onText?: (text: string) => void;
  placeholder: string;
  icon?: ReactNode;
  name?: string;
  required?: boolean;
  freeText?: boolean;
}) {
  const [query, setQuery] = useState(value);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [unresolved, setUnresolved] = useState(false);
  const listId = useId();
  const listRef = useRef<HTMLUListElement>(null);

  const setPending = (pending: boolean) => {
    setUnresolved(pending);
    onPendingChange?.(pending);
  };

  // Suit une valeur modifiée ailleurs (parcours fréquent, inversion) sans écraser la saisie en cours.
  useEffect(() => {
    setQuery(value);
    setPending(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const untouched = query === value || normalizeAirportText(query).length === 0;
  const results: AirportSuggestion[] = !open ? [] : untouched ? popularAirports() : searchAirports(query);
  const fallbackCode = open && !untouched && results.length === 0 ? unlistedCode(query) : null;
  const optionCount = results.length + (fallbackCode ? 1 : 0);

  useEffect(() => {
    if (open) listRef.current?.children[active]?.scrollIntoView?.({ block: "nearest" });
  }, [active, open]);

  const choose = (iata: string) => {
    setOpen(false);
    setPending(false);
    // Même aéroport qu'avant : la valeur ne change pas, le libellé doit quand même revenir.
    setQuery(value);
    onChange(iata);
  };

  const leave = () => {
    setOpen(false);
    if (query === value) return;
    if (!query.trim()) {
      setQuery(value);
      onText?.(value);
      setPending(false);
      return;
    }
    const code = resolveAirportText(query);
    if (code) choose(code);
    else if (!freeText) setPending(true);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) setOpen(true);
      else if (optionCount > 0) setActive((current) => (current + (event.key === "ArrowDown" ? 1 : -1) + optionCount) % optionCount);
    } else if (event.key === "Enter" && open && !untouched && optionCount > 0) {
      event.preventDefault();
      choose(results[active]?.iata ?? fallbackCode!);
    } else if (event.key === "Escape") {
      setOpen(false);
    }
  };

  const optionClass = (index: number) => `flex min-h-11 cursor-pointer items-center gap-3 px-4 py-2.5 ${index === active ? "bg-blue-50" : ""}`;
  const codeClass = "w-12 shrink-0 rounded bg-blue-100 px-1 py-0.5 text-center text-xs font-bold text-[#0a2b5c]";

  return (
    <div className="relative">
      <label className="block text-xs font-semibold text-[#0a2b5c] mb-1 uppercase tracking-wide">{label}</label>
      <div className="relative">
        {icon && <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[#0a2b5c]">{icon}</span>}
        <input
          type="text"
          name={name}
          required={required}
          role="combobox"
          aria-label={label}
          aria-autocomplete="list"
          aria-expanded={open && optionCount > 0}
          aria-controls={listId}
          aria-activedescendant={open && optionCount > 0 ? `${listId}-${active}` : undefined}
          aria-invalid={unresolved || undefined}
          aria-describedby={unresolved ? `${listId}-error` : undefined}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          value={query}
          onChange={(event) => { setQuery(event.target.value); onText?.(event.target.value); setActive(0); setPending(false); setOpen(true); }}
          onFocus={(event) => { event.target.select(); setActive(0); setOpen(true); }}
          onClick={() => setOpen(true)}
          onBlur={leave}
          onKeyDown={onKeyDown}
          placeholder={placeholder}
          maxLength={200}
          className={`w-full pl-10 pr-4 py-3 border-2 rounded-xl focus:border-[#0a2b5c] focus:outline-none text-base sm:text-sm font-medium bg-white transition-colors ${unresolved ? "border-red-600" : "border-gray-200"}`}
        />
      </div>
      {unresolved && <p id={`${listId}-error`} role="alert" className="mt-1 text-xs font-semibold text-red-700">Choisissez une ville ou un aéroport dans la liste.</p>}
      {open && (optionCount > 0 || !untouched) && (
        // preventDefault : un appui sur la liste (défilement compris) ne fait pas quitter le champ.
        <div onMouseDown={(event) => event.preventDefault()} className="absolute z-50 top-full mt-1 w-full overflow-hidden rounded-xl border border-gray-200 bg-white shadow-xl">
          {untouched && <p className="px-4 pt-3 pb-1 text-xs font-semibold text-gray-600">Villes souvent demandées</p>}
          <ul ref={listRef} id={listId} role="listbox" aria-label={label} className="max-h-72 overflow-y-auto overscroll-contain">
            {results.map((airport, index) => (
              <li key={airport.iata} id={`${listId}-${index}`} role="option" aria-selected={index === active} onMouseEnter={() => setActive(index)} onClick={() => choose(airport.iata)} className={optionClass(index)}>
                <span className={codeClass}>{airport.iata}</span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-gray-800">{airport.city}, {airport.country} ({airport.countryCode})</span>
                  <span className="block text-xs text-gray-600">{airport.nearbyFor ? `Aéroport conseillé pour ${airport.nearbyFor}` : airport.name}</span>
                </span>
              </li>
            ))}
            {fallbackCode && (
              <li id={`${listId}-0`} role="option" aria-selected onClick={() => choose(fallbackCode)} className={optionClass(0)}>
                <span className={codeClass}>{fallbackCode}</span>
                <span className="text-sm font-semibold text-gray-800">Chercher avec ce code IATA</span>
              </li>
            )}
          </ul>
          {optionCount === 0 && <p className="px-4 py-3 text-sm text-gray-700">{normalizeAirportText(query).length < 2 ? "Tapez au moins deux lettres." : freeText ? "Lieu absent de la liste : votre saisie sera transmise telle quelle au conseiller." : "Aucun aéroport trouvé. Essayez la grande ville la plus proche ou un code IATA."}</p>}
        </div>
      )}
    </div>
  );
}
