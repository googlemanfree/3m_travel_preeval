import { useState } from "react";
import { Copy, FlaskConical } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";

type Created = { email: string; fullName: string; temporaryPassword: string; dossierNumber: string; candidateRef: string };

/**
 * Comptes de test : un compte candidat « Test » et un dossier d'agence payé pour essayer la signature, les paiements et le second protocole.
 * Aucune donnée réelle, aucun e-mail envoyé, exclus des compteurs, archivables d'un clic (jamais supprimés).
 */
export default function TestAccountsPanel() {
  const utils = trpc.useUtils();
  const list = trpc.adminCandidateManagement.testAccounts.useQuery(undefined, { retry: false, staleTime: 15_000 });
  const [created, setCreated] = useState<Created | null>(null);
  const create = trpc.adminCandidateManagement.createTestAccount.useMutation({
    onSuccess: (result) => { setCreated(result as Created); toast.success("Compte de test créé"); void utils.adminCandidateManagement.testAccounts.invalidate(); },
    onError: (error) => toast.error("Compte de test non créé", { description: error.message }),
  });
  const archive = trpc.adminCandidateManagement.archiveTestAccounts.useMutation({
    onSuccess: (result) => { setCreated(null); toast.success(`${result.accounts} compte(s) de test archivé(s)`, { description: `${result.dossiers} dossier(s) archivé(s). Rien n'est supprimé.` }); void utils.adminCandidateManagement.testAccounts.invalidate(); },
    onError: (error) => toast.error("Archivage impossible", { description: error.message }),
  });
  const copy = async (text: string, label: string) => {
    try { await navigator.clipboard.writeText(text); toast.success(`${label} copié`); } catch { toast.error("Copie impossible : sélectionnez le texte à la main."); }
  };
  const accounts = (list.data?.accounts ?? []) as Array<{ id: number; email: string; fullName: string; dossierNumber: string | null }>;

  return (
    <div className="space-y-4" data-testid="test-accounts-panel">
      <p className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-800">
        Crée un <strong>compte candidat « Test »</strong> (e-mail vérifié) et un <strong>dossier d'agence payé</strong>, avec le Protocole N°01 non signé : vous pouvez essayer la signature, les paiements et le second protocole depuis l'espace client. Aucune donnée réelle, aucun e-mail envoyé, exclus des compteurs.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" className="h-11 gap-2" disabled={create.isPending} data-testid="test-account-create" onClick={() => create.mutate()}><FlaskConical className="h-4 w-4" aria-hidden="true" />Créer un compte et un dossier de test</Button>
        <Button type="button" variant="outline" className="h-11" disabled={archive.isPending || accounts.length === 0} data-testid="test-account-archive" onClick={() => { if (window.confirm(`Archiver les ${accounts.length} compte(s) de test et leurs dossiers ? Rien n'est supprimé, seulement masqué.`)) archive.mutate(); }}>Archiver les comptes de test</Button>
      </div>
      {created && (
        <div className="space-y-2 rounded-xl border-2 border-emerald-300 bg-emerald-50 p-4 text-sm" role="status" data-testid="test-account-created">
          <p className="font-bold text-emerald-950">Compte de test créé : notez le mot de passe maintenant, il ne sera plus affiché.</p>
          <dl className="grid gap-1 sm:grid-cols-[10rem_1fr]">
            <dt className="font-semibold">Adresse e-mail</dt><dd className="break-all font-mono" data-testid="test-account-email">{created.email}</dd>
            <dt className="font-semibold">Mot de passe provisoire</dt><dd className="font-mono text-base font-bold" data-testid="test-account-password">{created.temporaryPassword}</dd>
            <dt className="font-semibold">Dossier</dt><dd>{created.dossierNumber} · <a className="font-semibold underline" href={`/admin?open=${created.candidateRef}`}>Ouvrir dans l'espace admin</a></dd>
            <dt className="font-semibold">Espace candidat</dt><dd><a className="font-semibold underline" href="/login" target="_blank" rel="noopener noreferrer">Se connecter à l'espace client</a></dd>
          </dl>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="outline" className="gap-1 bg-white" onClick={() => void copy(created.email, "Adresse")}><Copy className="h-3.5 w-3.5" aria-hidden="true" />Copier l'adresse</Button>
            <Button type="button" size="sm" variant="outline" className="gap-1 bg-white" onClick={() => void copy(created.temporaryPassword, "Mot de passe")}><Copy className="h-3.5 w-3.5" aria-hidden="true" />Copier le mot de passe</Button>
          </div>
        </div>
      )}
      <section aria-label="Comptes de test existants">
        <h4 className="text-sm font-bold text-slate-950">Comptes de test existants ({accounts.length})</h4>
        {accounts.length === 0 ? <p className="mt-1 text-sm text-slate-600">Aucun compte de test actif.</p> : (
          <ul className="mt-1 divide-y divide-slate-100 rounded-lg border border-slate-200" data-testid="test-accounts-list">
            {accounts.map((account) => <li key={account.id} className="flex flex-wrap items-center justify-between gap-2 p-2 text-sm"><span><strong>{account.fullName}</strong> · <span className="font-mono text-xs">{account.email}</span></span><span className="text-xs text-slate-600">{account.dossierNumber ?? "—"}</span></li>)}
          </ul>
        )}
      </section>
    </div>
  );
}
