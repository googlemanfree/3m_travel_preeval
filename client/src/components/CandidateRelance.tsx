import { useMemo, useState } from "react";
import { Check, MessageCircle } from "lucide-react";
import { buildRelanceMessage, isRelanceAction, normalizeWhatsappNumber, whatsappLink } from "@shared/candidateRelance";
import { NEXT_ACTION_CHIP_LABELS, nextActionFor, type NextActionKey } from "@shared/candidateListMeta";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export type RelanceRow = { id: string; fullName: string; phone: string; destination: string; source?: string; evaluated?: boolean; cvReceived?: boolean; paymentStatus?: string };

const spaceUrl = () => `${window.location.origin}/mon-espace`;
const dateLabel = (iso: string) => new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });

/** Ce qu'on peut envoyer à ce candidat : action, message, lien (null si rien à envoyer ou numéro inutilisable). */
export function relancePlan(row: RelanceRow) {
  const action = nextActionFor(row).key;
  if (!isRelanceAction(action)) return { action, message: null, href: null, reason: "Tâche interne : pas de message au candidat." as string | null };
  if (!normalizeWhatsappNumber(row.phone)) return { action, message: null, href: null, reason: "Numéro de téléphone absent ou inutilisable." as string | null };
  const message = buildRelanceMessage(action, { fullName: row.fullName, destination: row.destination, url: spaceUrl() });
  return { action, message, href: message ? whatsappLink(row.phone, message) : null, reason: null as string | null };
}

export function useRelanceLog(refs: string[]) {
  const query = trpc.adminCandidateManagement.relanceLog.useQuery({ refs }, { enabled: refs.length > 0, staleTime: 15_000 });
  return query;
}

export function useLogRelance() {
  const utils = trpc.useUtils();
  return trpc.adminCandidateManagement.logRelance.useMutation({ onSuccess: () => { void utils.adminCandidateManagement.relanceLog.invalidate(); } });
}

/** Bouton « Relancer » d'une ligne : ouvre WhatsApp avec le message prêt et note la relance. */
export function RelanceButton({ row, lastAt }: { row: RelanceRow; lastAt?: string }) {
  const log = useLogRelance();
  const plan = useMemo(() => relancePlan(row), [row]);
  if (!plan.href) return null;
  return (
    <div className="mt-1 flex flex-wrap items-center gap-2">
      <a
        href={plan.href}
        target="_blank"
        rel="noopener noreferrer"
        data-testid="relance-whatsapp"
        aria-label={`Relancer ${row.fullName} par WhatsApp`}
        title="Ouvrir WhatsApp avec le message prêt à envoyer"
        onClick={() => log.mutate({ refs: [row.id], action: plan.action })}
        className="inline-flex items-center gap-1 rounded-full bg-green-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-green-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-500"
      >
        <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />Relancer
      </a>
      {lastAt && <span className="text-[11px] text-slate-600" data-testid="relance-last">Relancé le {dateLabel(lastAt)}</span>}
    </div>
  );
}

/** Relance par lot : un message prêt par candidat sélectionné, un clic chacun (WhatsApp n'accepte pas d'envois groupés automatiques). */
export function RelanceBatchDialog({ rows, open, onOpenChange, lastByRef }: { rows: RelanceRow[]; open: boolean; onOpenChange: (open: boolean) => void; lastByRef: Record<string, { at: string }> }) {
  const log = useLogRelance();
  const [opened, setOpened] = useState<Set<string>>(new Set());
  const plans = useMemo(() => rows.map((row) => ({ row, plan: relancePlan(row) })), [rows]);
  const ready = plans.filter((entry) => entry.plan.href);
  const skipped = plans.length - ready.length;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto" data-testid="relance-batch">
        <DialogHeader>
          <DialogTitle>Relancer par WhatsApp ({ready.length})</DialogTitle>
          <DialogDescription>Chaque lien ouvre WhatsApp avec le message adapté à l’étape du candidat. Vous gardez la main : rien n’est envoyé sans votre clic sur « Envoyer » dans WhatsApp.</DialogDescription>
        </DialogHeader>
        {skipped > 0 && <p className="rounded-lg bg-slate-50 p-2 text-xs text-slate-700" data-testid="relance-skipped">{skipped} candidat(s) ignoré(s) : tâche interne ou numéro inutilisable.</p>}
        <ul className="space-y-2">
          {ready.map(({ row, plan }) => (
            <li key={row.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 p-2 text-sm" data-testid="relance-batch-row">
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{row.fullName}</p>
                <p className="text-xs text-slate-600">{NEXT_ACTION_CHIP_LABELS[plan.action as NextActionKey]}{lastByRef[row.id] ? ` · déjà relancé le ${dateLabel(lastByRef[row.id].at)}` : ""}</p>
              </div>
              <Button asChild size="sm" className="bg-green-600 text-white hover:bg-green-700">
                <a href={plan.href!} target="_blank" rel="noopener noreferrer" onClick={() => { setOpened((current) => new Set(current).add(row.id)); log.mutate({ refs: [row.id], action: plan.action }); }}>
                  {opened.has(row.id) ? <Check className="mr-1 h-4 w-4" aria-hidden="true" /> : <MessageCircle className="mr-1 h-4 w-4" aria-hidden="true" />}
                  {opened.has(row.id) ? "Ouvert" : "Envoyer"}
                </a>
              </Button>
            </li>
          ))}
        </ul>
        {ready.length === 0 && <p className="text-sm text-slate-700">Aucun des candidats sélectionnés ne peut être relancé.</p>}
      </DialogContent>
    </Dialog>
  );
}
