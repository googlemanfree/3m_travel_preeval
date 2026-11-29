import { useState } from "react";
import { Check, Copy, KeyRound, MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { buildAccessReminderMessage, whatsappLink } from "@shared/candidateRelance";
import { getAdminSessionToken } from "@/lib/adminSession";
import { trpc } from "@/lib/trpc";
import { buildCredentialsMessage } from "@/components/AdminClientHandover";
import { useLogRelance } from "@/components/CandidateRelance";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type Item = { candidateId: number; ref: string; fullName: string; email: string; phone: string; openedAt: string; expiresAt: string; expired: boolean; daysSinceOpened: number; connectedWithoutChoosing: boolean };

export function useUnusedAccesses() {
  const query = trpc.adminCandidateManagement.unusedAccesses.useQuery(undefined, { staleTime: 60_000, retry: false });
  return { items: (query.data?.items ?? []) as Item[], total: query.data?.total ?? 0 };
}

const spaceUrl = () => `${window.location.origin}/login`;

export function UnusedAccessesDialog({ items, open, onOpenChange }: { items: Item[]; open: boolean; onOpenChange: (open: boolean) => void }) {
  const utils = trpc.useUtils();
  const log = useLogRelance();
  const reset = trpc.adminCandidateManagement.resetCandidatePassword.useMutation();
  const [fresh, setFresh] = useState<{ ref: string; message: string; href: string | null; password: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const issueNew = async (item: Item) => {
    const sessionToken = getAdminSessionToken();
    if (!sessionToken) { toast.error("Session administrateur requise. Reconnectez-vous."); return; }
    if (!window.confirm(`Générer un nouveau mot de passe provisoire pour ${item.fullName} ? L’ancien cessera de fonctionner.`)) return;
    try {
      const result = await reset.mutateAsync({ sessionToken, candidateId: item.candidateId });
      const message = buildCredentialsMessage({ fullName: item.fullName, loginEmail: result.email, password: result.password, url: spaceUrl(), expiresAt: result.expiresAt });
      setFresh({ ref: item.ref, message, href: whatsappLink(item.phone, message), password: result.password });
      void utils.adminCandidateManagement.unusedAccesses.invalidate();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Réinitialisation impossible.");
    }
  };

  const copy = async (text: string) => {
    try { await navigator.clipboard.writeText(text); setCopied(true); window.setTimeout(() => setCopied(false), 2000); } catch { toast.error("Copie impossible : sélectionnez le texte à la main."); }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) setFresh(null); onOpenChange(next); }}>
      <DialogContent className="max-h-[85vh] max-w-3xl overflow-y-auto" data-testid="unused-accesses-dialog">
        <DialogHeader>
          <DialogTitle>Accès ouverts mais jamais finalisés ({items.length})</DialogTitle>
          <DialogDescription>Ces clients ont reçu un mot de passe provisoire de l’agence et n’ont pas encore choisi le leur. Le rappel ne contient jamais de mot de passe ; s’il est perdu ou expiré, générez-en un nouveau (affiché une seule fois).</DialogDescription>
        </DialogHeader>
        {fresh && (
          <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3" data-testid="unused-fresh-password">
            <p className="flex items-center gap-2 text-sm font-bold text-amber-950"><KeyRound className="h-4 w-4" aria-hidden="true" />Nouveau mot de passe provisoire : <span className="font-mono">{fresh.password}</span></p>
            <p className="text-xs text-amber-900">Affiché une seule fois. Envoyez-le maintenant.</p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant="outline" onClick={() => copy(fresh.message)}>{copied ? <Check className="mr-1 h-4 w-4" /> : <Copy className="mr-1 h-4 w-4" />}Copier le message</Button>
              {fresh.href && <Button asChild size="sm" className="bg-green-600 text-white hover:bg-green-700"><a href={fresh.href} target="_blank" rel="noopener noreferrer"><MessageCircle className="mr-1 h-4 w-4" />Envoyer par WhatsApp</a></Button>}
            </div>
          </div>
        )}
        {items.length === 0 && <p className="text-sm text-slate-700">Tous les accès ouverts par l’agence ont été finalisés.</p>}
        <ul className="space-y-2">
          {items.map((item) => {
            const reminder = buildAccessReminderMessage({ fullName: item.fullName, loginEmail: item.email, url: spaceUrl(), expired: item.expired });
            const href = whatsappLink(item.phone, reminder);
            return (
              <li key={item.ref} className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 p-2 text-sm" data-testid="unused-access-row">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{item.fullName}</p>
                  <p className="truncate text-xs text-slate-600">
                    {item.email} · ouvert il y a {item.daysSinceOpened} j
                    {item.expired ? " · mot de passe provisoire expiré" : ""}
                    {item.connectedWithoutChoosing ? " · s’est connecté sans choisir son mot de passe" : " · jamais connecté"}
                  </p>
                </div>
                {href ? (
                  <Button asChild size="sm" className="bg-green-600 text-white hover:bg-green-700">
                    <a href={href} target="_blank" rel="noopener noreferrer" data-testid="unused-remind" onClick={() => log.mutate({ refs: [item.ref], action: "access_unused" })}><MessageCircle className="mr-1 h-4 w-4" aria-hidden="true" />Rappeler</a>
                  </Button>
                ) : <span className="text-xs text-slate-500">Pas de numéro utilisable</span>}
                <Button type="button" size="sm" variant="outline" disabled={reset.isPending} onClick={() => issueNew(item)} data-testid="unused-new-password"><KeyRound className="mr-1 h-4 w-4" aria-hidden="true" />Nouveau mot de passe</Button>
              </li>
            );
          })}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
