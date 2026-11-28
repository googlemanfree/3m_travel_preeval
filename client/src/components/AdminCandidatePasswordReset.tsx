import { useState } from "react";
import { Check, Copy, KeyRound } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { trpc } from "@/lib/trpc";

type Props = { sessionToken: string; candidateAccountId: number; fullName: string; email: string; phone?: string | null };

const LOGIN_URL = "https://www.3mtravelagency.com/login";

/** Réinitialisation du mot de passe d'un candidat : mot de passe provisoire généré (ou choisi), affiché une seule fois, changement exigé à sa connexion. */
export default function AdminCandidatePasswordReset({ sessionToken, candidateAccountId, fullName, email, phone }: Props) {
  const [open, setOpen] = useState(false);
  const [custom, setCustom] = useState("");
  const [useCustom, setUseCustom] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const [result, setResult] = useState<{ password: string; generated: boolean; expiresAt: string; emailVerified: boolean } | null>(null);

  const mutation = trpc.adminCandidateManagement.resetCandidatePassword.useMutation({
    onSuccess: (data) => {
      setResult({ password: data.password, generated: data.generated, expiresAt: data.expiresAt, emailVerified: data.emailVerified });
      toast.success("Mot de passe réinitialisé", { description: "Notez-le maintenant : il ne sera plus affiché." });
    },
    onError: (error) => toast.error("Réinitialisation impossible", { description: error.message }),
  });

  const message = result
    ? `Bonjour ${fullName}, votre accès 3M TRAVEL AGENCY a été réinitialisé.\nConnexion : ${LOGIN_URL}\nE-mail : ${email}\nMot de passe provisoire : ${result.password}\nÀ la première connexion, vous choisirez votre propre mot de passe. Ce mot de passe provisoire est valable 7 jours.`
    : "";

  const copy = async (what: string, value: string) => {
    try { await navigator.clipboard.writeText(value); setCopied(what); window.setTimeout(() => setCopied(null), 2000); } catch { toast.error("Copie impossible : sélectionnez le texte à la main."); }
  };
  const close = () => { setOpen(false); setResult(null); setCustom(""); setUseCustom(false); };
  const whatsappPhone = (phone ?? "").replace(/\D/g, "");

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm" data-testid="admin-candidate-password-reset" aria-label="Accès au compte du candidat">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="rounded-xl bg-slate-900 p-2.5 text-white"><KeyRound className="h-5 w-5" aria-hidden="true" /></div>
          <div>
            <h4 className="font-semibold text-slate-950">Accès au compte du candidat</h4>
            <p className="text-sm text-slate-600">Le candidat a perdu son mot de passe ? Donnez-lui un mot de passe provisoire : il en choisira un nouveau à sa première connexion.</p>
          </div>
        </div>
        {!open && <Button type="button" variant="outline" onClick={() => setOpen(true)} data-testid="password-reset-open">Réinitialiser le mot de passe</Button>}
      </div>

      {open && !result && (
        <div className="mt-4 space-y-3 rounded-xl border border-amber-200 bg-amber-50/60 p-3">
          <p className="text-sm text-slate-800">L'ancien mot de passe de <strong>{fullName}</strong> ({email}) cessera de fonctionner. Un mot de passe provisoire, valable 7 jours, sera créé et affiché une seule fois.</p>
          <label className="flex items-start gap-2 text-sm text-slate-700">
            <input type="checkbox" className="mt-1" checked={useCustom} onChange={(event) => setUseCustom(event.target.checked)} />
            <span>Choisir moi-même le mot de passe provisoire <span className="text-slate-500">(sinon un mot de passe aléatoire est généré, plus sûr qu'un mot de passe identique pour tous)</span></span>
          </label>
          {useCustom && (
            <div>
              <Label htmlFor="password-reset-custom">Mot de passe provisoire</Label>
              <Input id="password-reset-custom" className="mt-1 bg-white" value={custom} onChange={(event) => setCustom(event.target.value)} maxLength={128} autoComplete="off" placeholder="8 caractères minimum, une majuscule, un chiffre" />
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <Button type="button" className="bg-slate-900 text-white hover:bg-slate-800" disabled={mutation.isPending || (useCustom && custom.trim().length < 8)}
              onClick={() => mutation.mutate({ sessionToken, candidateId: candidateAccountId, customPassword: useCustom ? custom.trim() : undefined })}>
              {mutation.isPending ? "Réinitialisation…" : "Confirmer la réinitialisation"}
            </Button>
            <Button type="button" variant="ghost" onClick={close}>Annuler</Button>
          </div>
        </div>
      )}

      {open && result && (
        <div className="mt-4 space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/60 p-3" data-testid="password-reset-result">
          <div className="flex flex-wrap items-center gap-2">
            <Badge className="border-emerald-300 bg-white text-emerald-800">{result.generated ? "Mot de passe généré" : "Mot de passe choisi"}</Badge>
            <span className="text-xs text-slate-600">Valable jusqu'au {new Date(result.expiresAt).toLocaleDateString("fr-FR", { dateStyle: "long" })} · affiché une seule fois</span>
          </div>
          <div className="flex items-center gap-2">
            <code className="rounded-lg border border-emerald-200 bg-white px-3 py-2 text-lg font-bold tracking-wider text-slate-950" data-testid="password-reset-value">{result.password}</code>
            <Button type="button" size="sm" variant="outline" onClick={() => void copy("password", result.password)}>{copied === "password" ? <Check className="mr-1 h-4 w-4" /> : <Copy className="mr-1 h-4 w-4" />}Copier</Button>
          </div>
          {!result.emailVerified && <p className="text-xs text-amber-800">Attention : l'adresse e-mail de ce compte n'est pas encore confirmée ; le candidat devra d'abord l'activer pour se connecter.</p>}
          <p className="text-xs text-slate-600">Transmettez-le par téléphone ou WhatsApp, pas par e-mail. L'opération est inscrite au journal de sécurité (sans le mot de passe).</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="outline" onClick={() => void copy("message", message)}>{copied === "message" ? <Check className="mr-1 h-4 w-4" /> : <Copy className="mr-1 h-4 w-4" />}Copier le message prêt à envoyer</Button>
            {whatsappPhone.length >= 8 && (
              <a className="inline-flex items-center rounded-md border border-emerald-300 bg-white px-3 py-1.5 text-sm font-medium text-emerald-800 hover:bg-emerald-50" target="_blank" rel="noopener noreferrer" href={`https://wa.me/${whatsappPhone}?text=${encodeURIComponent(message)}`}>Ouvrir WhatsApp</a>
            )}
            <Button type="button" size="sm" variant="ghost" onClick={close}>Terminer</Button>
          </div>
        </div>
      )}
    </section>
  );
}
