import { COMPLETENESS_TONE_CLASSES, completenessTitle, type DossierCompleteness } from "@shared/dossierCompleteness";
import { trpc } from "@/lib/trpc";

/** Complétude des dossiers de la page affichée (une seule requête pour la page, refs de dossiers uniquement). */
export function useListCompleteness(refs: string[]) {
  const dossierRefs = refs.filter((ref) => /^(online|agency|account)_\d+$/.test(ref));
  return trpc.adminCandidateManagement.listCompleteness.useQuery({ refs: dossierRefs }, { enabled: dossierRefs.length > 0, staleTime: 60_000, retry: false, refetchOnWindowFocus: false });
}

/** Barre « Pièces 5/9 » sous le statut : part des pièces de la checklist pays + procédure déjà déposées. */
export function CompletenessBadge({ value, loading }: { value: DossierCompleteness | null | undefined; loading?: boolean }) {
  if (value === undefined) return loading ? <span className="mt-1 block text-[11px] text-slate-400">Complétude…</span> : null;
  if (value === null) return <span className="mt-1 block text-[11px] text-slate-400" data-testid="completeness-none" title="Pas de checklist de pièces pour ce dossier">Complétude : —</span>;
  const tone = COMPLETENESS_TONE_CLASSES[value.tone];
  return (
    <span className="mt-1.5 block w-32" data-testid="completeness" data-percent={value.percent} title={completenessTitle(value)}>
      <span className={`flex items-center justify-between text-[11px] font-semibold ${tone.text}`}>
        <span>Pièces {value.done}/{value.total}</span>
        <span>{value.percent} %</span>
      </span>
      <span className="mt-0.5 block h-1.5 w-full overflow-hidden rounded-full bg-slate-200" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={value.percent} aria-label={`Complétude du dossier : ${value.percent} %`}>
        <span className={`block h-full ${tone.bar}`} style={{ width: `${Math.min(100, Math.max(0, value.percent))}%` }} />
      </span>
      {value.toReplace.length > 0 && <span className="mt-0.5 block text-[11px] font-semibold text-rose-700">{value.toReplace.length} à remplacer</span>}
    </span>
  );
}
