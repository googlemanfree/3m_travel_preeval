import { useState } from "react";
import { Check, Copy, Link2, MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { buildTrackingMessage } from "@shared/dossierTracking";
import { whatsappLink } from "@shared/candidateRelance";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";

/** Lien privé « Où en est mon dossier ? » à remettre au client (WhatsApp ou copie) ; un nouveau lien remplace l'ancien, et on peut le révoquer. */
export default function TrackingLinkButton({ sessionToken, candidateId, fullName, phone }: { sessionToken: string; candidateId: string; fullName: string; phone?: string | null }) {
  const issue = trpc.dossierTracking.issue.useMutation({ onError: (error) => toast.error(error.message) });
  const revoke = trpc.dossierTracking.revoke.useMutation({ onError: (error) => toast.error(error.message) });
  const [link, setLink] = useState<{ url: string; expiresAt: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const generate = async () => {
    const result = await issue.mutateAsync({ sessionToken, candidateId });
    setLink({ url: `${window.location.origin}${result.path}`, expiresAt: result.expiresAt });
  };
  const copy = async () => {
    if (!link) return;
    try { await navigator.clipboard.writeText(link.url); setCopied(true); window.setTimeout(() => setCopied(false), 2000); } catch { toast.error("Copie impossible : sélectionnez le lien à la main."); }
  };
  const wa = link ? whatsappLink(phone, buildTrackingMessage({ fullName, url: link.url })) : null;

  return (
    <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm" data-testid="tracking-link-box">
      <div className="flex flex-wrap items-center gap-2">
        <Link2 className="h-4 w-4 text-blue-700" aria-hidden="true" />
        <span className="font-semibold text-slate-900">Lien de suivi pour le client</span>
        <span className="text-xs text-slate-600">« Où en est mon dossier ? », sans mot de passe, lecture seule.</span>
      </div>
      {!link ? (
        <Button type="button" size="sm" variant="outline" className="bg-white" disabled={issue.isPending} onClick={() => void generate()} data-testid="tracking-link-generate">
          {issue.isPending ? "Création…" : "Générer le lien"}
        </Button>
      ) : (
        <div className="space-y-2">
          <p className="break-all rounded bg-white p-2 font-mono text-xs" data-testid="tracking-link-url">{link.url}</p>
          <p className="text-xs text-slate-600">Valable jusqu’au {new Date(link.expiresAt).toLocaleDateString("fr-FR")}. Un nouveau lien remplace celui-ci.</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="outline" className="bg-white" onClick={() => void copy()}>{copied ? <Check className="mr-1 h-4 w-4" /> : <Copy className="mr-1 h-4 w-4" />}Copier le lien</Button>
            {wa && <Button asChild size="sm" className="bg-green-600 text-white hover:bg-green-700"><a href={wa} target="_blank" rel="noopener noreferrer"><MessageCircle className="mr-1 h-4 w-4" aria-hidden="true" />Envoyer par WhatsApp</a></Button>}
            <Button type="button" size="sm" variant="ghost" className="text-rose-800" disabled={revoke.isPending} onClick={async () => { if (!window.confirm("Révoquer ce lien ? Le client ne pourra plus l'ouvrir.")) return; await revoke.mutateAsync({ sessionToken, candidateId }); setLink(null); toast.success("Lien révoqué."); }}>Révoquer</Button>
          </div>
        </div>
      )}
    </div>
  );
}
