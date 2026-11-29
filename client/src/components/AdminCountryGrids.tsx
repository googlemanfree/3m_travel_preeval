import { useMemo, useState } from "react";
import { CheckCircle2, Plus, RotateCcw, Trash2 } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/components/ui/use-toast";

type Line = { documentType: string; comment: string };

/** Relecture des listes de pièces par pays : le conseiller corrige la liste et la marque « relue le … » (la mention « à confirmer » disparaît pour le candidat). */
export default function AdminCountryGrids({ sessionToken }: { sessionToken: string }) {
  const { toast } = useToast();
  const utils = trpc.useUtils();
  const query = trpc.adminCountryGrids.list.useQuery({ sessionToken }, { enabled: Boolean(sessionToken) });
  const [filter, setFilter] = useState<"all" | "todo">("todo");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [note, setNote] = useState("");

  const entries = query.data?.entries ?? [];
  const visible = useMemo(() => entries.filter((entry) => (filter === "all" || !entry.review) && entry.country.toLowerCase().includes(search.trim().toLowerCase())), [entries, filter, search]);
  const current = entries.find((entry) => entry.key === selected) ?? null;

  const open = (key: string) => {
    const entry = entries.find((item) => item.key === key);
    if (!entry) return;
    setSelected(key);
    setLines(entry.lines.map((line) => ({ ...line })));
    setNote(entry.review?.note ?? "");
  };

  const refresh = async () => { await utils.adminCountryGrids.list.invalidate(); };
  const save = trpc.adminCountryGrids.save.useMutation({
    onSuccess: async () => { toast({ title: "Liste enregistrée et marquée relue" }); await refresh(); },
    onError: (error) => toast({ title: "Enregistrement impossible", description: error.message, variant: "destructive" }),
  });
  const reset = trpc.adminCountryGrids.reset.useMutation({
    onSuccess: async () => { toast({ title: "Liste d'origine rétablie" }); setSelected(null); await refresh(); },
    onError: (error) => toast({ title: "Réinitialisation impossible", description: error.message, variant: "destructive" }),
  });

  const edited = current ? JSON.stringify(lines) !== JSON.stringify(current.lines) : false;
  const validLines = lines.filter((line) => line.documentType.trim() && line.comment.trim());

  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm lg:p-5" data-testid="admin-country-grids" aria-label="Listes de pièces par pays">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 className="text-lg font-bold text-slate-950">Listes de pièces par pays</h3>
          <p className="text-sm text-slate-600">Relisez chaque liste sur la source officielle, corrigez-la si besoin, puis marquez-la « relue » : le candidat voit alors « relu par l’agence le … » au lieu de « à confirmer ».</p>
        </div>
        <div className="flex items-center gap-2 text-sm">
          <span className="text-slate-600">{query.data ? `${query.data.reviewed} / ${query.data.total} relues` : ""}</span>
          <input type="search" aria-label="Rechercher un pays" placeholder="Pays…" value={search} onChange={(event) => setSearch(event.target.value)} className="h-9 w-36 rounded-md border border-slate-300 px-2" />
          <select aria-label="Filtre" value={filter} onChange={(event) => setFilter(event.target.value as "all" | "todo")} className="h-9 rounded-md border border-slate-300 bg-white px-2">
            <option value="todo">À relire</option>
            <option value="all">Toutes</option>
          </select>
        </div>
      </div>

      {query.isLoading ? <p className="text-sm text-slate-500">Chargement…</p> : null}
      {query.error ? <p className="text-sm text-rose-700" role="alert">{query.error.message}</p> : null}

      <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
        <ul className="max-h-[560px] space-y-1 overflow-y-auto" aria-label="Listes">
          {visible.length === 0 ? <li className="rounded-lg border border-dashed border-slate-300 p-3 text-sm text-slate-500">Aucune liste à afficher.</li> : null}
          {visible.map((entry) => (
            <li key={entry.key}>
              <button type="button" onClick={() => open(entry.key)} aria-current={selected === entry.key} className={`flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-sm ${selected === entry.key ? "border-blue-400 bg-blue-50" : "border-slate-200 hover:bg-slate-50"}`}>
                <span><strong>{entry.country}</strong> · {entry.kindLabel}</span>
                {entry.review ? <Badge className="border-emerald-200 bg-emerald-50 text-emerald-800">Relue {new Date(entry.review.reviewedAt).toLocaleDateString("fr-FR")}</Badge> : <Badge className="border-amber-200 bg-amber-50 text-amber-900">À relire</Badge>}
              </button>
            </li>
          ))}
        </ul>

        <div>
          {!current ? <p className="rounded-xl border border-dashed border-slate-300 p-6 text-sm text-slate-500">Choisissez une liste à relire.</p> : (
            <div className="space-y-3">
              <h4 className="font-semibold text-slate-900">{current.country} · {current.kindLabel}{current.customised ? " (modifiée)" : ""}</h4>
              {current.review ? <p className="text-xs text-emerald-800">Relue le {new Date(current.review.reviewedAt).toLocaleDateString("fr-FR")}{current.review.reviewedBy ? ` par ${current.review.reviewedBy}` : ""}{current.review.note ? ` — ${current.review.note}` : ""}</p> : null}
              <ul className="space-y-2">
                {lines.map((line, index) => (
                  <li key={index} className="grid gap-2 rounded-lg border border-slate-200 p-2 sm:grid-cols-[220px_1fr_auto]">
                    <input aria-label={`Pièce ${index + 1}`} value={line.documentType} maxLength={120} onChange={(event) => setLines((all) => all.map((item, i) => (i === index ? { ...item, documentType: event.target.value } : item)))} className="h-9 rounded-md border border-slate-300 px-2 text-sm" />
                    <textarea aria-label={`Description ${index + 1}`} value={line.comment} maxLength={400} rows={2} onChange={(event) => setLines((all) => all.map((item, i) => (i === index ? { ...item, comment: event.target.value } : item)))} className="rounded-md border border-slate-300 px-2 py-1 text-sm" />
                    <button type="button" aria-label={`Retirer la pièce ${index + 1}`} onClick={() => setLines((all) => all.filter((_, i) => i !== index))} className="self-start rounded-md p-2 text-slate-500 hover:text-red-700"><Trash2 className="h-4 w-4" /></button>
                  </li>
                ))}
              </ul>
              <Button type="button" variant="outline" size="sm" onClick={() => setLines((all) => [...all, { documentType: "", comment: "" }])}><Plus className="mr-1 h-4 w-4" />Ajouter une pièce</Button>
              <label className="block text-sm"><span className="text-slate-600">Note de relecture (facultatif, visible des conseillers)</span>
                <input value={note} maxLength={300} onChange={(event) => setNote(event.target.value)} placeholder="Ex. vérifié sur le portail officiel le 29/11" className="mt-1 h-9 w-full rounded-md border border-slate-300 px-2" />
              </label>
              <div className="flex flex-wrap gap-2">
                <Button type="button" className="bg-emerald-700 text-white hover:bg-emerald-800" disabled={save.isPending || validLines.length === 0} onClick={() => save.mutate({ sessionToken, sourceKey: current.sourceKey, kind: current.kind, ...(edited ? { lines: validLines } : {}), note })}>
                  <CheckCircle2 className="mr-1 h-4 w-4" />{edited ? "Enregistrer et marquer relue" : "Marquer relue sans modifier"}
                </Button>
                {current.customised || current.review ? <Button type="button" variant="outline" disabled={reset.isPending} onClick={() => reset.mutate({ sessionToken, sourceKey: current.sourceKey, kind: current.kind })}><RotateCcw className="mr-1 h-4 w-4" />Revenir à la liste d’origine</Button> : null}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
