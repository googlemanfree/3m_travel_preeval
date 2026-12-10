import { useState } from "react";
import { Copy, Link2, Unlink } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";

const day = (value: string | null | undefined) => (value ? new Date(value).toLocaleDateString("fr-FR") : "—");

/**
 * Lien privé de suivi remis à l'établissement (page /universites-partenaires/suivi) : demande, programmes, candidatures déposées
 * (profils anonymisés). Le lien n'est montré qu'une fois ; en créer un nouveau désactive le précédent.
 */
export function AdminUniversityPartnerLink({ sessionToken, requestId, eligible }: { sessionToken: string; requestId: number; eligible: boolean }) {
  const utils = trpc.useUtils();
  const status = trpc.partnerDashboard.adminUniversityLinkStatus.useQuery({ sessionToken, requestId }, { enabled: Boolean(sessionToken), retry: false });
  const [issued, setIssued] = useState<{ link: string; expiresAt: string } | null>(null);
  const refresh = () => void utils.partnerDashboard.adminUniversityLinkStatus.invalidate({ sessionToken, requestId });
  const issue = trpc.partnerDashboard.adminIssueUniversityLink.useMutation({
    onSuccess: (result) => { setIssued(result); refresh(); toast.success("Lien de suivi créé", { description: "Copiez-le maintenant : il ne sera plus affiché." }); },
    onError: (error) => toast.error("Création impossible", { description: error.message }),
  });
  const revoke = trpc.partnerDashboard.adminRevokeUniversityLink.useMutation({
    onSuccess: () => { setIssued(null); refresh(); toast.success("Lien de suivi désactivé"); },
    onError: (error) => toast.error("Désactivation impossible", { description: error.message }),
  });
  const copy = async (text: string) => {
    try { await navigator.clipboard.writeText(text); toast.success("Lien copié"); } catch { toast.error("Copie impossible : sélectionnez le lien à la main."); }
  };
  const state = status.data?.state ?? "none";
  return (
    <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700" data-testid={`admin-university-link-${requestId}`}>
      <p className="flex items-center gap-1 font-bold text-slate-900"><Link2 className="h-4 w-4" aria-hidden="true" />Lien de suivi pour l'établissement</p>
      <p className="mt-0.5">L'établissement y suit sa demande et les candidatures que 3M lui a déposées (prénom + initiale, nationalité, programme, statut). Jamais de téléphone ni d'e-mail de candidat.</p>
      {status.data && state !== "none" && (
        <p className="mt-1">{state === "active" ? `Lien actif, créé le ${day(status.data.createdAt)}, valable jusqu'au ${day(status.data.expiresAt)} · dernière consultation : ${day(status.data.lastUsedAt)}` : state === "expired" ? `Dernier lien expiré le ${day(status.data.expiresAt)}.` : "Dernier lien désactivé."}</p>
      )}
      {issued && (
        <div className="mt-2 flex flex-wrap items-center gap-2 rounded-md border border-emerald-300 bg-emerald-50 p-2">
          <code className="min-w-0 flex-1 break-all text-[11px] text-emerald-950">{issued.link}</code>
          <Button type="button" size="sm" variant="outline" onClick={() => void copy(issued.link)}><Copy className="mr-1 h-3.5 w-3.5" aria-hidden="true" />Copier</Button>
        </div>
      )}
      <div className="mt-2 flex flex-wrap gap-2">
        <Button type="button" size="sm" variant="outline" disabled={!eligible || issue.isPending} onClick={() => issue.mutate({ sessionToken, requestId })} data-testid={`admin-university-link-issue-${requestId}`}>{state === "active" ? "Créer un nouveau lien (remplace l'actuel)" : "Créer le lien de suivi"}</Button>
        {state === "active" && <Button type="button" size="sm" variant="ghost" disabled={revoke.isPending} onClick={() => revoke.mutate({ sessionToken, requestId })}><Unlink className="mr-1 h-3.5 w-3.5" aria-hidden="true" />Désactiver</Button>}
      </div>
      {!eligible && <p className="mt-1 text-slate-500">Disponible quand la demande est « Convention en préparation » ou « Partenaire actif » et reliée à une fiche catalogue.</p>}
    </div>
  );
}
