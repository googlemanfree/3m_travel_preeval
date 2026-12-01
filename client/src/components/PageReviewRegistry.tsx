import { useMemo, useState } from "react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const PRIORITY_LABEL = ["Accueil", "Canada", "Luxembourg", "Belgique", "Procédures", "Tarifs", "Partenaires"];

/** Registre de relecture : une page n'affiche une date publique que si elle est marquée relue ici. Ordre : pages à fort trafic d'abord. */
export default function PageReviewRegistry({ sessionToken }: { sessionToken: string }) {
  const utils = trpc.useUtils();
  const query = trpc.pageReview.list.useQuery({ sessionToken }, { enabled: Boolean(sessionToken), retry: false, staleTime: 30_000 });
  const [search, setSearch] = useState("");
  const [onlyPending, setOnlyPending] = useState(true);
  const refresh = () => { void utils.pageReview.list.invalidate(); void utils.pageReview.publicDates.invalidate(); };
  const mark = trpc.pageReview.mark.useMutation({ onSuccess: () => { toast.success("Page marquée relue : sa date devient publique."); refresh(); }, onError: (error) => toast.error(error.message) });
  const unmark = trpc.pageReview.unmark.useMutation({ onSuccess: () => { toast.success("Marque retirée : la date publique disparaît."); refresh(); }, onError: (error) => toast.error(error.message) });
  const rows = useMemo(() => (query.data?.rows ?? []).filter((row) => (!onlyPending || !row.review) && row.path.includes(search.trim().toLowerCase())), [query.data, onlyPending, search]);
  if (query.isLoading) return <p role="status" className="text-sm text-slate-700">Chargement…</p>;
  if (query.error) return <p role="alert" className="text-sm text-red-800">Impossible de charger le registre : {query.error.message}</p>;
  const data = query.data!;
  return (
    <div className="space-y-3" data-testid="page-review-registry">
      <p className="text-sm font-semibold text-slate-900" data-testid="page-review-count">{data.reviewed} page(s) relue(s) sur {data.total}.</p>
      <p className="text-xs text-slate-600">Relisez la page en entier (texte, chiffres, liens, sources) avant de la marquer. Seules les pages marquées affichent une date de relecture au public. Ordre : {PRIORITY_LABEL.join(", ")}, puis le reste.</p>
      <div className="flex flex-wrap items-center gap-3">
        <Input aria-label="Chercher une page" placeholder="Chercher (ex. /canada)" value={search} onChange={(event) => setSearch(event.target.value)} className="w-64" />
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={onlyPending} onChange={(event) => setOnlyPending(event.target.checked)} data-testid="page-review-only-pending" />Seulement les pages non relues</label>
      </div>
      <ul className="max-h-[50vh] divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
        {rows.slice(0, 300).map((row) => (
          <li key={row.path} className="flex flex-wrap items-center justify-between gap-2 p-2 text-sm" data-testid="page-review-row">
            <span><a href={row.path} target="_blank" rel="noopener noreferrer" className="font-mono text-blue-800 underline-offset-2 hover:underline">{row.path}</a>{row.priority < PRIORITY_LABEL.length && <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">Priorité {row.priority + 1}</span>}</span>
            {row.review ? (
              <span className="flex items-center gap-2 text-xs text-emerald-800">Relue le {new Date(row.review.reviewedAt).toLocaleDateString("fr-FR")} par {row.review.reviewedBy || "—"}<Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-xs" disabled={unmark.isPending} onClick={() => unmark.mutate({ sessionToken, path: row.path })}>Retirer</Button></span>
            ) : (
              <Button type="button" size="sm" variant="outline" className="h-7 text-xs" disabled={mark.isPending} data-testid="page-review-mark" onClick={() => mark.mutate({ sessionToken, path: row.path })}>Marquer relue</Button>
            )}
          </li>
        ))}
        {rows.length === 0 && <li className="p-3 text-sm text-slate-600">Aucune page à afficher avec ces filtres.</li>}
      </ul>
    </div>
  );
}
