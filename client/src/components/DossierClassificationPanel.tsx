import { useState } from "react";
import { ChevronDown, ChevronRight, Globe2 } from "lucide-react";
import { countryKeyOf, type DossierClassification, type ProcedureFilter } from "@shared/dossierClassification";

type Props = {
  classification: DossierClassification | undefined;
  loading?: boolean;
  destinationFilter: string;
  procedureFilter: ProcedureFilter;
  /** Choix d'un pays (et éventuellement d'un type de procédure) : la liste se filtre dessus. */
  onPick: (destination: string, procedure: ProcedureFilter) => void;
  onClear: () => void;
};

/**
 * Classement des dossiers par pays puis par type de procédure (résidence permanente, travail, études, visiteur…).
 * Les effectifs suivent la recherche et les autres filtres, mais pas le choix du pays ni de la procédure :
 * on peut passer d'un groupe à l'autre sans revenir en arrière.
 */
export function DossierClassificationPanel({ classification, loading, destinationFilter, procedureFilter, onPick, onClear }: Props) {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const selectedCountry = destinationFilter === "tous" ? null : countryKeyOf(destinationFilter);
  const hasSelection = selectedCountry !== null || procedureFilter !== "all";

  return (
    <section className="mt-4 rounded-xl border border-slate-200 bg-white p-4" data-testid="classement-pays-procedure" aria-label="Classement par pays et type de procédure">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-bold text-[#0B2A52]">
          <Globe2 className="h-4 w-4" aria-hidden="true" />Dossiers par pays et type de procédure
          {classification && <span className="font-semibold text-slate-500">· {classification.total} dossier(s)</span>}
        </h3>
        {hasSelection && (
          <button type="button" onClick={onClear} className="text-xs font-semibold text-[#0B2A52] underline underline-offset-2" data-testid="classement-tout-voir">
            Voir tous les pays et procédures
          </button>
        )}
      </div>

      {classification && classification.procedureTotals.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2" data-testid="classement-totaux-procedure">
          {classification.procedureTotals.map((item) => {
            const active = procedureFilter === item.kind && selectedCountry === null;
            return (
              <button key={item.kind} type="button" aria-pressed={active} title={item.label}
                onClick={() => onPick("tous", active ? "all" : item.kind)}
                className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-semibold ${active ? "border-[#0B2A52] bg-[#0B2A52] text-white" : "border-slate-300 bg-slate-50 text-slate-800 hover:bg-slate-100"}`}>
                {item.shortLabel} <span className={active ? "text-white/80" : "text-slate-500"}>{item.count}</span>
              </button>
            );
          })}
        </div>
      )}

      {loading && !classification && <p className="mt-3 text-sm text-slate-500">Classement en cours…</p>}
      {classification && classification.countries.length === 0 && <p className="mt-3 text-sm text-slate-500">Aucun dossier pour ces filtres.</p>}

      {classification && classification.countries.length > 0 && (
        <ul className="mt-3 grid gap-2 md:grid-cols-2 xl:grid-cols-3">
          {classification.countries.map((country) => {
            const isOpen = !collapsed[country.key];
            const countryActive = selectedCountry === country.key;
            return (
              <li key={country.key} className={`rounded-lg border p-3 ${countryActive ? "border-[#0B2A52] bg-blue-50/50" : "border-slate-200"}`} data-testid="classement-pays">
                <div className="flex items-center justify-between gap-2">
                  <button type="button" onClick={() => setCollapsed((current) => ({ ...current, [country.key]: isOpen }))} aria-expanded={isOpen} className="flex min-w-0 items-center gap-1 text-left text-sm font-bold text-slate-900">
                    {isOpen ? <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" /> : <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />}
                    <span className="truncate">{country.label}</span>
                  </button>
                  <button type="button" onClick={() => onPick(countryActive && procedureFilter === "all" ? "tous" : country.label, "all")} className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-800 hover:bg-slate-200" title={`Afficher les ${country.total} dossier(s) ${country.label}`}>
                    {country.total} dossier(s)
                  </button>
                </div>
                {isOpen && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {country.procedures.map((item) => {
                      const active = countryActive && procedureFilter === item.kind;
                      return (
                        <button key={item.kind} type="button" aria-pressed={active} title={`${country.label} · ${item.label}`} data-testid="classement-procedure"
                          onClick={() => onPick(active ? "tous" : country.label, active ? "all" : item.kind)}
                          className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${active ? "border-[#0B2A52] bg-[#0B2A52] text-white" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}>
                          {item.shortLabel} · {item.count}
                        </button>
                      );
                    })}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
