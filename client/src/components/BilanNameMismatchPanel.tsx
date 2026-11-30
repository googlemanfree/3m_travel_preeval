import { AlertTriangle } from "lucide-react";
import { MessageCircle } from "lucide-react";
import { buildBilanCorrectionMessage, whatsappLink } from "@shared/candidateRelance";
import { openAndEvaluateUrl } from "@/lib/openAndEvaluate";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type Item = { ref: string; fullName: string; dossierNumber: string; phone?: string; foundName: string; strong: boolean };

export function useBilanNameMismatches() {
  const query = trpc.adminCandidateManagement.bilanNameMismatches.useQuery(undefined, { staleTime: 5 * 60_000, retry: false });
  return { items: (query.data?.items ?? []) as Item[], total: query.data?.total ?? 0 };
}

/** Bilans déjà envoyés dont le texte désigne un autre client : à rouvrir, corriger et renvoyer. */
export function BilanNameMismatchDialog({ items, open, onOpenChange }: { items: Item[]; open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] max-w-3xl overflow-y-auto" data-testid="bilan-mismatch-dialog">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><AlertTriangle className="h-5 w-5 text-red-700" aria-hidden="true" />Bilans envoyés au mauvais nom ({items.length})</DialogTitle>
          <DialogDescription>Le texte de ces bilans, déjà envoyés, désigne une autre personne que le candidat du dossier. Ouvrez chaque dossier, rouvrez le bilan (« Annuler une étape » puis « Rouvrir le bilan pour le corriger »), corrigez-le et renvoyez-le. Prévenez le client concerné : il a pu recevoir des informations d’un autre client.</DialogDescription>
        </DialogHeader>
        {items.length === 0 && <p className="text-sm text-slate-700">Aucun bilan envoyé ne désigne un autre nom.</p>}
        <ul className="space-y-2">
          {items.map((item) => {
            const url = openAndEvaluateUrl(item.ref);
            return (
              <li key={item.ref} className={`flex flex-wrap items-center gap-2 rounded-lg border p-2 text-sm ${item.strong ? "border-red-300 bg-red-50" : "border-amber-200 bg-amber-50"}`} data-testid="bilan-mismatch-row" data-strong={item.strong}>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{item.fullName} <span className="font-normal text-slate-600">· {item.dossierNumber}</span></p>
                  <p className="text-xs text-slate-800">{item.strong ? "Le bilan désigne comme client" : "Le bilan mentionne"} « {item.foundName} ».</p>
                </div>
                {url && <Button asChild size="sm" variant="outline" className="bg-white"><a href={url}>Ouvrir et corriger</a></Button>}
                {(() => {
                  const href = whatsappLink(item.phone, buildBilanCorrectionMessage({ fullName: item.fullName }));
                  return href ? <Button asChild size="sm" className="bg-green-600 text-white hover:bg-green-700"><a href={href} target="_blank" rel="noopener noreferrer" data-testid="bilan-correction-whatsapp"><MessageCircle className="mr-1 h-4 w-4" aria-hidden="true" />Prévenir le client</a></Button> : null;
                })()}
              </li>
            );
          })}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
