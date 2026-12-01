import { useState } from "react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { currentQuarter, type Quarter } from "@shared/transparencyReport";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** Rapport de transparence trimestriel : BROUILLON généré depuis la base, chiffres agrégés, sans nom. Rien n'est publié d'ici. */
export default function TransparencyReportPanel() {
  const initial = currentQuarter();
  const [year, setYear] = useState(initial.year);
  const [quarter, setQuarter] = useState<Quarter>(initial.quarter);
  const [on, setOn] = useState(false);
  const query = trpc.adminCandidateManagement.transparencyReport.useQuery({ year, quarter }, { enabled: on, staleTime: 30_000, retry: false });
  const copy = async () => {
    if (!query.data) return;
    try { await navigator.clipboard.writeText(query.data.text); toast.success("Texte copié."); } catch { toast.error("Copie impossible : sélectionnez le texte à la main."); }
  };
  return (
    <div className="space-y-3" data-testid="transparency-panel">
      <p className="rounded-lg border border-amber-300 bg-amber-50 p-2 text-xs font-semibold text-amber-950" data-testid="transparency-draft-banner">Brouillon : ce rapport n'est publié nulle part. Relisez-le, puis décidez vous-même de le publier.</p>
      <div className="flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-xs font-semibold">Année<Input type="number" min={2024} max={2100} className="w-24" value={year} onChange={(event) => { setYear(Number(event.target.value) || year); setOn(false); }} /></label>
        <label className="grid gap-1 text-xs font-semibold">Trimestre
          <select className="h-9 rounded-md border border-slate-300 px-2 text-sm" value={quarter} onChange={(event) => { setQuarter(Number(event.target.value) as Quarter); setOn(false); }} data-testid="transparency-quarter">
            {[1, 2, 3, 4].map((value) => <option key={value} value={value}>T{value}</option>)}
          </select>
        </label>
        <Button type="button" size="sm" onClick={() => setOn(true)} data-testid="transparency-generate">Générer le brouillon</Button>
        <Button type="button" size="sm" variant="outline" disabled={!query.data} onClick={copy} data-testid="transparency-copy">Copier le texte</Button>
      </div>
      {on && query.isLoading && <p role="status" className="text-sm text-slate-700">Calcul…</p>}
      {on && query.error && <p role="alert" className="text-sm text-red-800">{query.error.message}</p>}
      {on && query.data && <pre className="max-h-[45vh] overflow-auto whitespace-pre-wrap rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-900" data-testid="transparency-text">{query.data.text}</pre>}
    </div>
  );
}
