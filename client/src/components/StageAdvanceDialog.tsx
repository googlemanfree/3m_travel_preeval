import { useEffect, useState } from "react";
import { Check, X } from "lucide-react";
import { toast } from "sonner";
import { BATCH_ADVANCE_MAX, advanceStageLabel, planStageAdvance, type AdvanceLine } from "@shared/stageAdvancePlan";
import { getAdminSessionToken } from "@/lib/adminSession";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type Outcome = { ok: boolean; message: string };

/** Faire avancer les dossiers sélectionnés : contrôle des prérequis dossier par dossier (mêmes règles que la fiche), puis avancement des seuls dossiers conformes. */
export function StageAdvanceDialog({ refs, labels, open, onOpenChange, onDone }: { refs: string[]; /** Nom et référence affichés de chaque dossier (déjà connus de la liste). */ labels: Record<string, { fullName: string; reference: string }>; open: boolean; onOpenChange: (open: boolean) => void; onDone: () => void }) {
  const utils = trpc.useUtils();
  const update = trpc.admin.updateCandidateStatus.useMutation();
  const [lines, setLines] = useState<AdvanceLine[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [notifyClient, setNotifyClient] = useState(true);
  const [running, setRunning] = useState(false);
  const [outcomes, setOutcomes] = useState<Record<string, Outcome>>({});
  const limited = refs.slice(0, BATCH_ADVANCE_MAX);

  useEffect(() => {
    if (!open) { setLines(null); setOutcomes({}); return; }
    const sessionToken = getAdminSessionToken();
    let cancelled = false;
    setLoading(true);
    (async () => {
      const result: AdvanceLine[] = [];
      for (let i = 0; i < limited.length && !cancelled; i += 3) {
        const chunk = await Promise.all(limited.slice(i, i + 3).map(async (ref) => {
          const info = labels[ref];
          if (!/^(online|agency)_\d+$/.test(ref)) return planStageAdvance(ref, null, undefined, info);
          try { return planStageAdvance(ref, (await utils.admin.getCandidate360.fetch({ sessionToken, candidateId: ref })) as never, undefined, info); }
          catch (error) { return planStageAdvance(ref, null, error instanceof Error ? error.message : "Fiche illisible.", info); }
        }));
        result.push(...chunk);
      }
      if (!cancelled) { setLines(result); setLoading(false); }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, refs.join(",")]);

  const ready = (lines ?? []).filter((line) => line.canAdvance);
  const run = async () => {
    const sessionToken = getAdminSessionToken();
    if (!sessionToken) { toast.error("Session administrateur requise. Reconnectez-vous."); return; }
    if (!window.confirm(`Faire avancer ${ready.length} dossier(s) à l’étape suivante${notifyClient ? " et prévenir les clients" : " sans prévenir les clients"} ?`)) return;
    setRunning(true);
    const next: Record<string, Outcome> = {};
    for (const line of ready) {
      try {
        await update.mutateAsync({ sessionToken, candidateId: line.ref, newStatus: line.to!, notifyClient });
        next[line.ref] = { ok: true, message: `Passé à « ${advanceStageLabel(line.to)} »` };
      } catch (error) {
        next[line.ref] = { ok: false, message: error instanceof Error ? error.message : "Échec" };
      }
      setOutcomes({ ...next });
    }
    setRunning(false);
    onDone();
    void utils.adminCandidateManagement.invalidate();
    toast.success(`${Object.values(next).filter((outcome) => outcome.ok).length}/${ready.length} dossier(s) avancé(s).`);
  };

  const finished = Object.keys(outcomes).length > 0 && !running;
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!running) onOpenChange(next); }}>
      <DialogContent className="max-h-[85vh] max-w-3xl overflow-y-auto" data-testid="stage-advance-dialog">
        <DialogHeader>
          <DialogTitle>Faire avancer {limited.length} dossier(s)</DialogTitle>
          <DialogDescription>Chaque dossier est contrôlé avec les mêmes prérequis que dans sa fiche (paiement, protocole, pièces). Seuls les dossiers conformes avancent ; les autres restent en place avec la raison.</DialogDescription>
        </DialogHeader>
        {refs.length > BATCH_ADVANCE_MAX && <p className="text-xs text-amber-800">Seuls les {BATCH_ADVANCE_MAX} premiers dossiers sélectionnés sont traités.</p>}
        {loading && <p role="status" className="text-sm text-slate-700" data-testid="stage-advance-loading">Contrôle des prérequis…</p>}
        {lines && (
          <ul className="space-y-1" data-testid="stage-advance-lines">
            {lines.map((line) => {
              const outcome = outcomes[line.ref];
              return (
                <li key={line.ref} className={`flex items-start gap-2 rounded-lg border p-2 text-sm ${line.canAdvance ? "border-emerald-200 bg-emerald-50" : "border-slate-200 bg-slate-50"}`} data-testid="stage-advance-line" data-can-advance={line.canAdvance}>
                  {outcome ? (outcome.ok ? <Check className="mt-0.5 h-4 w-4 text-emerald-700" aria-label="Fait" /> : <X className="mt-0.5 h-4 w-4 text-red-700" aria-label="Échec" />) : line.canAdvance ? <Check className="mt-0.5 h-4 w-4 text-emerald-700" aria-label="Conforme" /> : <X className="mt-0.5 h-4 w-4 text-slate-500" aria-label="Bloqué" />}
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{line.fullName} <span className="font-normal text-slate-600">· {line.reference}</span></p>
                    <p className="text-xs text-slate-700">{outcome ? outcome.message : line.reason}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {lines && !finished && (
          <div className="space-y-3">
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={notifyClient} onChange={(event) => setNotifyClient(event.target.checked)} data-testid="stage-advance-notify" />Prévenir les clients du changement d’étape</label>
            <Button type="button" className="bg-blue-700 text-white hover:bg-blue-800" disabled={running || ready.length === 0} onClick={run} data-testid="stage-advance-run">
              {running ? "Avancement en cours…" : `Faire avancer ${ready.length} dossier(s)`}
            </Button>
          </div>
        )}
        {finished && <Button type="button" onClick={() => onOpenChange(false)}>Terminer</Button>}
      </DialogContent>
    </Dialog>
  );
}
