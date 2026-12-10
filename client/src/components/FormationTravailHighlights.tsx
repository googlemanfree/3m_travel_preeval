import { AlertTriangle, Briefcase, FileCheck2, Globe2, GraduationCap } from "lucide-react";
import type { Destination20 } from "@/data/destinations20";

/**
 * Contenu propre de l’ancienne fiche « formation & travail qualifié » (/procedures/<pays>),
 * repris dans la fiche procédure travail qui la remplace (shared/procedurePageRedirects.ts).
 * Même source que le pré-rendu serveur (server/publicPrerender.ts).
 */
export function FormationTravailHighlights({ destination }: { destination: Destination20 }) {
  return (
    <section className="rounded-3xl border border-slate-200 bg-white p-8 shadow-sm" aria-labelledby="formation-travail-title" data-testid="formation-travail-highlights">
      <h2 id="formation-travail-title" className="flex items-center gap-2 text-2xl font-bold text-slate-900">
        <GraduationCap className="h-6 w-6 text-blue-700" aria-hidden="true" /> Formation et travail qualifié — {destination.name}
      </h2>
      <p className="mt-3 text-sm leading-7 text-slate-700">{destination.dispositif}</p>
      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <div className="flex gap-3 rounded-xl bg-blue-50 p-4">
          <Briefcase className="mt-0.5 h-5 w-5 shrink-0 text-blue-700" aria-hidden="true" />
          <div>
            <p className="text-xs font-black uppercase tracking-wide text-blue-700">Secteurs porteurs</p>
            <p className="mt-1 text-sm leading-6 text-slate-700">{destination.secteurs.join(", ")}</p>
          </div>
        </div>
        <div className="flex gap-3 rounded-xl bg-blue-50 p-4">
          <FileCheck2 className="mt-0.5 h-5 w-5 shrink-0 text-blue-700" aria-hidden="true" />
          <div>
            <p className="text-xs font-black uppercase tracking-wide text-blue-700">Visa / dispositif</p>
            <p className="mt-1 text-sm leading-6 text-slate-700">{destination.visa}</p>
          </div>
        </div>
        {destination.langue && (
          <div className="flex gap-3 rounded-xl bg-blue-50 p-4 sm:col-span-2">
            <Globe2 className="mt-0.5 h-5 w-5 shrink-0 text-blue-700" aria-hidden="true" />
            <div>
              <p className="text-xs font-black uppercase tracking-wide text-blue-700">Langue</p>
              <p className="mt-1 text-sm leading-6 text-slate-700">{destination.langue}</p>
            </div>
          </div>
        )}
      </div>
      {destination.etapesCles && (
        <div className="mt-6">
          <h3 className="text-lg font-black text-slate-950">Étapes clés</h3>
          <p className="mt-2 text-sm leading-7 text-slate-600">{destination.etapesCles}</p>
        </div>
      )}
      {destination.pointFort && (
        <div className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
          <p className="text-sm leading-6 text-emerald-900"><strong>Point fort — </strong>{destination.pointFort}</p>
        </div>
      )}
      {destination.pointVigilance && (
        <div className="mt-4 flex gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" aria-hidden="true" />
          <p className="text-sm leading-6 text-amber-900"><strong>Point de vigilance — </strong>{destination.pointVigilance}</p>
        </div>
      )}
    </section>
  );
}
