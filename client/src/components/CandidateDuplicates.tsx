import { useEffect, useState } from "react";
import { Copy } from "lucide-react";
import { toast } from "sonner";
import type { DuplicateGroup } from "@shared/candidateDuplicates";
import { duplicateIndex } from "@shared/candidateDuplicates";
import { getAdminSessionToken } from "@/lib/adminSession";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export function useDuplicateGroups() {
  const query = trpc.adminCandidateManagement.duplicateGroups.useQuery(undefined, { staleTime: 60_000, retry: false });
  const groups = (query.data?.groups ?? []) as unknown as DuplicateGroup[];
  return { groups, total: query.data?.total ?? 0, index: duplicateIndex(groups), isLoading: query.isLoading };
}

const KIND_LABEL: Record<string, string> = { meme_dossier: "Même dossier saisi plusieurs fois", meme_personne: "Même personne, plusieurs e-mails" };

/** Étiquette « Doublon probable » d'une ligne : ouvre le groupe concerné. */
export function DuplicateBadge({ onOpen }: { onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} data-testid="duplicate-badge" title="Un autre dossier ressemble à celui-ci : vérifier et archiver le doublon" className="ml-1 mt-1 inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-900 hover:bg-rose-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500">
      <Copy className="h-3 w-3" aria-hidden="true" />Doublon probable
    </button>
  );
}

export function DuplicatesDialog({ groups, open, onOpenChange, focusKey }: { groups: DuplicateGroup[]; open: boolean; onOpenChange: (open: boolean) => void; focusKey: string | null }) {
  const utils = trpc.useUtils();
  const archive = trpc.admin.archiveDuplicateRecord.useMutation();
  const [keep, setKeep] = useState<Record<string, string>>({});
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const shown = focusKey ? groups.filter((group) => group.key === focusKey) : groups;
  useEffect(() => { if (!open) setKeep({}); }, [open]);

  const archiveOthers = async (group: DuplicateGroup) => {
    const keepId = keep[group.key] ?? group.suggestedKeepId;
    const keeper = group.members.find((member) => member.id === keepId);
    const targets = group.members.filter((member) => member.id !== keepId && !(member.source === "compte") && member.paymentStatus !== "paye");
    if (!keeper || targets.length === 0) return;
    const names = targets.map((member) => member.applicationNumber ?? member.id).join(", ");
    if (!window.confirm(`Conserver « ${keeper.applicationNumber ?? keeper.id } » et placer ${targets.length} doublon(s) dans la corbeille réversible ?\n${names}`)) return;
    const sessionToken = getAdminSessionToken();
    if (!sessionToken) { toast.error("Session administrateur requise. Reconnectez-vous."); return; }
    setBusyKey(group.key);
    let done = 0;
    try {
      for (const target of targets) {
        await archive.mutateAsync({ sessionToken, candidateId: target.id, reason: `Doublon de ${keeper.applicationNumber ?? keeper.id} — archivé depuis la liste des candidatures`, confirmation: "CORBEILLE" });
        done += 1;
      }
      toast.success(`${done} doublon(s) placé(s) dans la corbeille réversible.`);
    } catch (error) {
      toast.error(`${done} archivé(s), puis : ${error instanceof Error ? error.message : "échec"}`);
    } finally {
      setBusyKey(null);
      void utils.adminCandidateManagement.invalidate();
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] max-w-3xl overflow-y-auto" data-testid="duplicates-dialog">
        <DialogHeader>
          <DialogTitle>Doublons probables ({shown.length})</DialogTitle>
          <DialogDescription>Choisissez le dossier à conserver ; les autres vont dans la corbeille réversible (rien n’est supprimé, vous pouvez les restaurer). Un dossier payé n’est jamais archivé d’ici.</DialogDescription>
        </DialogHeader>
        {shown.length === 0 && <p className="text-sm text-slate-700">Aucun doublon probable détecté.</p>}
        {shown.map((group) => {
          const keepId = keep[group.key] ?? group.suggestedKeepId;
          const archivable = group.members.filter((member) => member.id !== keepId && member.source !== "compte" && member.paymentStatus !== "paye");
          return (
            <section key={group.key} className="space-y-2 rounded-xl border border-slate-200 p-3" data-testid="duplicate-group" aria-label={KIND_LABEL[group.kind]}>
              <p className="text-sm font-bold text-slate-900">{KIND_LABEL[group.kind]}</p>
              <p className="text-xs text-slate-600">{group.reason}</p>
              <ul className="space-y-1">
                {group.members.map((member) => (
                  <li key={member.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 p-2 text-sm">
                    <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
                      <input type="radio" name={`keep-${group.key}`} checked={keepId === member.id} onChange={() => setKeep((current) => ({ ...current, [group.key]: member.id }))} data-testid="duplicate-keep" />
                      <span className="min-w-0">
                        <span className="block truncate font-semibold">{member.fullName} · {member.applicationNumber ?? member.id}</span>
                        <span className="block truncate text-xs text-slate-600">{member.email} · {new Date(member.createdAt).toLocaleDateString("fr-FR")} · {member.paymentStatus === "paye" ? "payé" : member.paymentStatus === "en_attente" ? "paiement en attente" : "non payé"} · {member.documentsCount ?? 0} pièce(s)</span>
                      </span>
                    </label>
                    {keepId === member.id ? <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-900">À conserver</span> : member.source !== "compte" && member.paymentStatus !== "paye" ? <span className="text-xs text-rose-800">À archiver</span> : <span className="text-xs text-slate-600" title={member.source === "compte" ? "Un compte client ne s’archive pas d’ici." : "Dossier payé : jamais archivé d’ici."}>Reste en place</span>}
                  </li>
                ))}
              </ul>
              <Button type="button" size="sm" variant="outline" className="border-rose-300 text-rose-900 hover:bg-rose-50" disabled={archivable.length === 0 || busyKey === group.key} onClick={() => archiveOthers(group)} data-testid="duplicate-archive">
                {busyKey === group.key ? "Archivage…" : `Archiver ${archivable.length} doublon(s)`}
              </Button>
            </section>
          );
        })}
      </DialogContent>
    </Dialog>
  );
}
