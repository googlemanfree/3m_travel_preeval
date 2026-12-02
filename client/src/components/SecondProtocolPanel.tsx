import { useState } from "react";
import { Loader2, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type State = {
  supported: boolean;
  reason?: string;
  step?: "blocked" | "can_activate" | "awaiting_signature" | "signed";
  missing?: string[];
  readyAt?: string | null;
  employer?: string | null;
  position?: string | null;
  signedAt?: string | null;
};

const when = (value?: string | null) => (value ? new Date(value).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" }) : "—");

/**
 * Second protocole d'accord (N°02) : proposé après le Protocole N°01 signé et le paiement confirmé, pour un employeur et un poste précis.
 * Le candidat le signe ensuite dans son espace. Rien ne part sans le clic et la confirmation de l'équipe.
 */
export default function SecondProtocolPanel({ sessionToken, candidateId }: { sessionToken: string; candidateId: string }) {
  const utils = trpc.useUtils();
  const query = trpc.adminCandidateManagement.secondProtocolState.useQuery({ sessionToken, candidateId }, { retry: false, refetchOnWindowFocus: false });
  const [employer, setEmployer] = useState("");
  const [position, setPosition] = useState("");
  const [notify, setNotify] = useState(true);
  const activate = trpc.adminCandidateManagement.activateSecondAgreementProtocol.useMutation({
    onSuccess: (result) => {
      toast.success("Second protocole proposé", { description: result.dualOpportunityHandoff ?? `Le candidat peut signer le Protocole N°02 pour ${result.dossierNumber} dans son espace.` });
      setEmployer(""); setPosition("");
      void utils.adminCandidateManagement.secondProtocolState.invalidate();
    },
    onError: (error) => toast.error("Second protocole non proposé", { description: error.message }),
  });

  if (query.isLoading) return <p role="status" className="text-sm text-slate-600">Chargement du second protocole…</p>;
  if (query.error || !query.data) return <p role="alert" className="text-sm text-rose-800">Second protocole indisponible : {query.error?.message}</p>;
  const state = query.data as unknown as State;
  const canSubmit = state.supported && state.step === "can_activate" && employer.trim().length >= 2 && position.trim().length >= 2 && !activate.isPending;
  const submit = () => {
    if (!window.confirm(`Proposer le second protocole d'accord (N°02) à ce candidat, pour « ${position.trim()} » chez « ${employer.trim()} » ?${notify ? "\n\nUn e-mail l'informe que la sélection est confirmée." : "\n\nAucun e-mail ne sera envoyé."}`)) return;
    activate.mutate({ sessionToken, candidateId: candidateId as `online_${number}`, employerName: employer.trim(), positionTitle: position.trim(), notifyClient: notify });
  };

  return (
    <section className="space-y-3 rounded-xl border border-indigo-200 bg-indigo-50/60 p-4" aria-label="Second protocole d'accord" data-testid="second-protocol-panel">
      <div className="flex items-center gap-2">
        <ShieldCheck className="h-5 w-5 text-indigo-800" aria-hidden="true" />
        <h4 className="text-base font-bold text-slate-950">Second protocole d'accord (N°02)</h4>
      </div>
      {!state.supported && <p className="rounded-lg border border-slate-300 bg-white p-3 text-sm text-slate-800" data-testid="second-protocol-unsupported">{state.reason}</p>}
      {state.supported && state.step === "signed" && (
        <p role="status" className="rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-sm font-semibold text-emerald-950" data-testid="second-protocol-signed">✔ Protocole N°02 signé le {when(state.signedAt)} — {state.employer} · {state.position}.</p>
      )}
      {state.supported && state.step === "awaiting_signature" && (
        <p role="status" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950" data-testid="second-protocol-waiting">Protocole N°02 proposé le {when(state.readyAt)} — {state.employer} · {state.position}. En attente de la signature du candidat dans son espace.</p>
      )}
      {state.supported && state.step === "blocked" && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950" data-testid="second-protocol-blocked">
          <p className="font-semibold">Le second protocole ne peut pas encore être proposé :</p>
          <ul className="mt-1 list-disc pl-5">{(state.missing ?? []).map((item) => <li key={item}>{item}</li>)}</ul>
        </div>
      )}
      {state.supported && state.step === "can_activate" && (
        <div className="space-y-3" data-testid="second-protocol-form">
          <p className="text-sm text-slate-800">Proposez un second protocole d'accord quand le candidat est retenu par un employeur ou un partenaire. Il le signe ensuite dans son espace client.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div><Label htmlFor="second-protocol-employer">Employeur ou partenaire</Label><Input id="second-protocol-employer" className="h-11" data-testid="second-protocol-employer" maxLength={255} value={employer} onChange={(event) => setEmployer(event.target.value)} /></div>
            <div><Label htmlFor="second-protocol-position">Poste ou projet</Label><Input id="second-protocol-position" className="h-11" data-testid="second-protocol-position" maxLength={255} value={position} onChange={(event) => setPosition(event.target.value)} /></div>
          </div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={notify} onChange={(event) => setNotify(event.target.checked)} data-testid="second-protocol-notify" />Informer le candidat par e-mail que sa sélection est confirmée</label>
          <Button type="button" className="h-11 gap-2" disabled={!canSubmit} data-testid="second-protocol-submit" onClick={submit}>
            {activate.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <ShieldCheck className="h-4 w-4" aria-hidden="true" />}Ajouter le second protocole d'accord
          </Button>
        </div>
      )}
    </section>
  );
}
