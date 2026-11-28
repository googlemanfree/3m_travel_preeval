import { useState } from "react";
import { MailWarning } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { trpc } from "@/lib/trpc";

type Props = { sessionToken: string; candidateAccountId: number; email: string; onDone?: () => void };

/** Compte dont l'e-mail n'est pas confirmé : renvoyer le lien, corriger l'adresse, ou confirmer après vérification de l'identité. */
export default function AdminAccountEmailAssist({ sessionToken, candidateAccountId, email, onDone }: Props) {
  const [mode, setMode] = useState<"correct" | "confirm" | null>(null);
  const [newEmail, setNewEmail] = useState("");
  const [reason, setReason] = useState("");
  const mutation = trpc.adminCandidateManagement.accountEmailAssist.useMutation({
    onSuccess: (result) => { toast[result.success && ("emailSent" in result ? result.emailSent : true) ? "success" : "warning"](result.message); setMode(null); setNewEmail(""); setReason(""); onDone?.(); },
    onError: (error) => toast.error(error.message),
  });
  const send = (action: "resend" | "correct" | "confirm") => mutation.mutate({ sessionToken, candidateId: candidateAccountId, action, newEmail: action === "correct" ? newEmail : undefined, reason: action === "confirm" ? reason : undefined });

  return (
    <div className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-3" data-testid="admin-account-email-assist" role="region" aria-label="Aide à l'activation du compte">
      <p className="flex items-center gap-2 text-sm font-semibold text-amber-950"><MailWarning className="h-4 w-4" aria-hidden="true" />E-mail non confirmé : {email}</p>
      <p className="mt-1 text-xs text-amber-900">Le candidat ne reçoit peut-être pas le message (spams, adresse mal saisie, messagerie qui refuse l'envoi). Choisissez la solution :</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button type="button" size="sm" variant="outline" disabled={mutation.isPending} onClick={() => send("resend")} data-testid="email-assist-resend">Renvoyer le lien</Button>
        <Button type="button" size="sm" variant="outline" onClick={() => setMode(mode === "correct" ? null : "correct")} data-testid="email-assist-correct-open">Corriger l'adresse</Button>
        <Button type="button" size="sm" variant="outline" onClick={() => setMode(mode === "confirm" ? null : "confirm")} data-testid="email-assist-confirm-open">Confirmer manuellement</Button>
      </div>
      {mode === "correct" && (
        <div className="mt-2 flex flex-wrap gap-2">
          <Input type="email" value={newEmail} onChange={(event) => setNewEmail(event.target.value)} placeholder="Bonne adresse e-mail du candidat" className="min-w-0 flex-1 bg-white" maxLength={320} aria-label="Nouvelle adresse e-mail" />
          <Button type="button" size="sm" disabled={mutation.isPending || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail.trim())} onClick={() => send("correct")}>Corriger et envoyer le lien</Button>
        </div>
      )}
      {mode === "confirm" && (
        <div className="mt-2 space-y-2">
          <p className="text-xs text-amber-900">Remplace la preuve par e-mail : à n'utiliser qu'après avoir vérifié l'identité (appel, WhatsApp depuis le numéro enregistré, pièce d'identité…). Cette action est journalisée avec votre motif.</p>
          <Input value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Comment l'identité a été vérifiée (10 caractères minimum)" maxLength={300} className="bg-white" aria-label="Motif de la confirmation" data-testid="email-assist-reason" />
          <Button type="button" size="sm" className="bg-amber-700 text-white hover:bg-amber-800" disabled={mutation.isPending || reason.trim().length < 10} onClick={() => send("confirm")} data-testid="email-assist-confirm">Confirmer l'e-mail et activer le compte</Button>
        </div>
      )}
    </div>
  );
}
