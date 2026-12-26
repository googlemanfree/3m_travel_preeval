import { useState } from "react";
import { Check, Loader2, Send } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { PROCESSING_LIMITS, PROCESSING_STEPS, processingStepIndex } from "@shared/dossierProcessing";

type Props = { dossierLabel: string; received: number; total: number; missing: string[]; onOpenDocuments: () => void };

const day = (value: string | Date) => new Date(value).toLocaleDateString("fr-FR", { day: "numeric", month: "long", timeZone: "Africa/Douala" });

/** Le candidat remet son dossier à l'équipe quand il l'estime prêt, puis suit le contrôle jusqu'au résultat. */
export default function DossierProcessingCard({ dossierLabel, received, total, missing, onOpenDocuments }: Props) {
  const query = trpc.dossierProcessing.mine.useQuery(undefined, { retry: false, refetchOnWindowFocus: false });
  const [writing, setWriting] = useState(false);
  const [message, setMessage] = useState("");
  const done = (title: string) => () => { toast.success(title); setMessage(""); setWriting(false); void query.refetch(); };
  const fail = (error: { message: string }) => { toast.error("Envoi impossible", { description: error.message }); void query.refetch(); };
  const submit = trpc.dossierProcessing.submit.useMutation({ onSuccess: done("Votre dossier est envoyé à l'équipe"), onError: fail });
  const reply = trpc.dossierProcessing.reply.useMutation({ onSuccess: done("Votre réponse est envoyée"), onError: fail });
  if (query.isLoading || query.isError) return null;

  const current = query.data;
  const open = current && current.status !== "completed" ? current : null;
  const busy = submit.isPending || reply.isPending;
  const step = current ? processingStepIndex(current.status) : -1;

  return (
    <section className="rounded-2xl border border-[#0a2b5c]/20 bg-white p-5 shadow-sm" aria-labelledby="dossier-processing-title" data-testid="dossier-processing">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h2 id="dossier-processing-title" className="text-lg font-black text-slate-950">Traitement de mon dossier</h2>
        {current ? <span className={`rounded-full px-3 py-1 text-xs font-bold ${current.status === "needs_info" ? "bg-amber-100 text-amber-950" : current.status === "completed" ? "bg-emerald-100 text-emerald-900" : "bg-blue-100 text-blue-950"}`} data-testid="dossier-processing-status">{current.statusLabel}</span> : null}
      </div>

      {current ? (
        <>
          <p className="mt-1 text-sm text-slate-600">{current.dossierLabel}, envoyé le {day(current.createdAt)}</p>
          <ol className="mt-4 grid grid-cols-3 gap-2" aria-label="Avancement du traitement">
            {PROCESSING_STEPS.map((label, index) => {
              const passed = index < step || current.status === "completed";
              const active = index === step && !passed;
              return (
                <li key={label} aria-current={active ? "step" : undefined} className={`border-t-4 pt-2 text-xs font-semibold sm:text-sm ${passed ? "border-emerald-600 text-emerald-900" : active ? "border-[#0a2b5c] text-slate-950" : "border-slate-200 text-slate-500"}`}>
                  {passed ? <Check className="mr-1 inline h-4 w-4" aria-hidden="true" /> : null}{label}
                </li>
              );
            })}
          </ol>
          {current.teamNote ? <div className={`mt-4 rounded-lg p-3 text-sm ${current.status === "needs_info" ? "bg-amber-50 text-amber-950" : "bg-slate-50 text-slate-800"}`}><p className="font-bold">Message de votre conseiller</p><p className="mt-1 whitespace-pre-wrap">{current.teamNote}</p></div>
            : current.status === "submitted" ? <p className="mt-4 text-sm text-slate-700">Un conseiller va prendre votre dossier en charge. Vous serez prévenu ici et par e-mail à chaque étape.</p> : null}
        </>
      ) : (
        <p className="mt-1 max-w-2xl text-sm leading-6 text-slate-700">Quand vos pièces sont prêtes, envoyez votre dossier à l'équipe. Un conseiller le contrôle, vous dit ce qui manque et vous donne la suite.</p>
      )}

      {open?.status === "needs_info" ? (
        <div className="mt-4 space-y-2">
          <Label htmlFor="processing-reply">Votre réponse</Label>
          <Textarea id="processing-reply" rows={3} value={message} onChange={(event) => setMessage(event.target.value)} maxLength={PROCESSING_LIMITS.message} placeholder="Exemple : j'ai déposé le relevé bancaire de décembre dans Documents." />
          <div className="flex flex-wrap gap-2">
            <Button type="button" className="min-h-11 bg-[#0a2b5c] text-white hover:bg-[#061a36]" disabled={busy || message.trim().length < 3} onClick={() => reply.mutate({ id: open.id, message: message.trim() })}>{busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : <Send className="mr-2 h-4 w-4" aria-hidden="true" />}Envoyer ma réponse</Button>
            <Button type="button" variant="outline" className="min-h-11" onClick={onOpenDocuments}>Déposer une pièce</Button>
          </div>
        </div>
      ) : null}

      {!open ? (
        writing ? (
          <div className="mt-4 space-y-3 border-t border-slate-200 pt-4">
            <p className="text-sm font-semibold text-slate-900">{received} pièce{received > 1 ? "s" : ""} reçue{received > 1 ? "s" : ""} sur {total}</p>
            {missing.length > 0 ? (
              <div className="rounded-lg bg-amber-50 p-3 text-sm text-amber-950" data-testid="dossier-processing-missing">
                <p className="font-bold">Il manque encore :</p>
                <ul className="mt-1 list-disc pl-5">{missing.slice(0, 6).map((label) => <li key={label}>{label}</li>)}{missing.length > 6 ? <li>et {missing.length - 6} autre{missing.length > 7 ? "s" : ""}</li> : null}</ul>
                <p className="mt-2">Vous pouvez envoyer votre dossier maintenant : l'équipe commencera avec ce qu'elle a. Un dossier complet est contrôlé en une seule fois.</p>
              </div>
            ) : null}
            <div><Label htmlFor="processing-message">Un point à signaler à votre conseiller (facultatif)</Label><Textarea id="processing-message" rows={3} className="mt-1" value={message} onChange={(event) => setMessage(event.target.value)} maxLength={PROCESSING_LIMITS.message} /></div>
            <div className="flex flex-wrap gap-2">
              <Button type="button" className="min-h-11 bg-[#0a2b5c] text-white hover:bg-[#061a36]" disabled={busy} data-testid="dossier-processing-submit" onClick={() => submit.mutate({ dossierLabel: dossierLabel.slice(0, 255), receivedCount: received, totalCount: total, missing: missing.slice(0, PROCESSING_LIMITS.missingLabels).map((label) => label.slice(0, 200)), message: message.trim() || undefined })}>{busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : <Send className="mr-2 h-4 w-4" aria-hidden="true" />}Confirmer l'envoi</Button>
              {missing.length > 0 ? <Button type="button" variant="outline" className="min-h-11" onClick={onOpenDocuments}>Compléter d'abord mes pièces</Button> : null}
              <Button type="button" variant="ghost" className="min-h-11" onClick={() => setWriting(false)}>Annuler</Button>
            </div>
          </div>
        ) : <Button type="button" variant={current ? "outline" : "default"} className={`mt-4 min-h-11 ${current ? "" : "bg-[#0a2b5c] text-white hover:bg-[#061a36]"}`} onClick={() => setWriting(true)} data-testid="dossier-processing-open"><Send className="mr-2 h-4 w-4" aria-hidden="true" />{current ? "Envoyer à nouveau mon dossier" : "Envoyer mon dossier en traitement"}</Button>
      ) : null}
    </section>
  );
}
