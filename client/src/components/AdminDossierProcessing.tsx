import { useState } from "react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { PROCESSING_LIMITS, PROCESSING_TRANSITIONS, type ProcessingStatus } from "@shared/dossierProcessing";

type Props = { sessionToken: string; onOpen: (openId: string) => void };

const TONE: Record<ProcessingStatus, string> = { submitted: "bg-blue-100 text-blue-950", in_review: "bg-violet-100 text-violet-950", needs_info: "bg-amber-100 text-amber-950", completed: "bg-emerald-100 text-emerald-900" };
const ACTIONS: Record<ProcessingStatus, string> = { submitted: "", in_review: "Prendre en charge", needs_info: "Demander un complément", completed: "Terminer le contrôle" };
const age = (value: string | Date) => { const days = Math.floor((Date.now() - new Date(value).getTime()) / 86_400_000); return days <= 0 ? "aujourd'hui" : `il y a ${days} jour${days > 1 ? "s" : ""}`; };

/** Dossiers que les candidats ont envoyés en traitement : prise en charge, complément, résultat. */
export function AdminDossierProcessing({ sessionToken, onOpen }: Props) {
  const list = trpc.dossierProcessing.adminList.useQuery({ sessionToken }, { retry: false, refetchOnWindowFocus: false });
  const [selected, setSelected] = useState<number | null>(null);
  const [note, setNote] = useState("");
  const move = trpc.dossierProcessing.adminSetStatus.useMutation({
    onSuccess: (result) => { toast.success("Dossier mis à jour", { description: result.emailSent ? "Le candidat est prévenu dans son espace et par e-mail." : "Le candidat est prévenu dans son espace ; aucun e-mail n'est parti." }); setNote(""); setSelected(null); void list.refetch(); },
    onError: (error) => { toast.error("Mise à jour impossible", { description: error.message }); void list.refetch(); },
  });
  const rows = list.data ?? [];
  const waiting = rows.filter((row) => row.status === "submitted").length;

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" aria-labelledby="admin-processing-title" data-testid="admin-dossier-processing">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="admin-processing-title" className="text-xl font-black text-slate-950">Dossiers envoyés par les candidats</h2>
        {waiting > 0 ? <span className="rounded-full bg-blue-100 px-3 py-1 text-xs font-bold text-blue-950">À prendre en charge : {waiting}</span> : null}
      </div>
      {list.isError ? <p className="mt-3 text-sm text-rose-800" role="alert">{list.error.message}</p> : null}
      {!list.isLoading && !list.isError && rows.length === 0 ? <p className="mt-2 text-sm text-slate-600">Aucun dossier à contrôler. Les candidats envoient le leur depuis « Mon espace », une fois leur dossier ouvert.</p> : null}
      {rows.length > 0 ? <ul className="mt-3 divide-y divide-slate-200">
        {rows.map((row) => (
          <li key={row.id} className="py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="font-bold text-slate-950">{row.fullName}</p>
                <p className="text-sm text-slate-700">{row.dossierLabel} · {row.receivedCount}/{row.totalCount} pièces · envoyé {age(row.createdAt)}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${TONE[row.status]}`}>{row.status === "needs_info" ? "Complément attendu du candidat" : row.statusLabel}</span>
                <Button type="button" size="sm" variant="outline" className="min-h-10" onClick={() => { setSelected(selected === row.id ? null : row.id); setNote(""); }} aria-expanded={selected === row.id}>Traiter</Button>
              </div>
            </div>
            {selected === row.id ? (
              <div className="mt-3 space-y-3 rounded-xl bg-slate-50 p-4 text-sm text-slate-800">
                {row.missing.length > 0 ? <p><strong>Pièces manquantes à l'envoi :</strong> {row.missing.join(", ")}</p> : <p>Toutes les pièces demandées étaient reçues à l'envoi.</p>}
                {row.message ? <p className="whitespace-pre-wrap"><strong>Message du candidat :</strong> {row.message}</p> : null}
                {row.teamNote ? <p className="whitespace-pre-wrap"><strong>Dernier message de l'équipe :</strong> {row.teamNote}</p> : null}
                {row.assignedTo ? <p>Suivi par {row.assignedTo}</p> : null}
                <div><Label htmlFor={`processing-note-${row.id}`}>Message au candidat</Label><Textarea id={`processing-note-${row.id}`} rows={3} className="mt-1 bg-white" value={note} onChange={(event) => setNote(event.target.value)} maxLength={PROCESSING_LIMITS.note} placeholder="Obligatoire pour demander un complément ou terminer le contrôle." /></div>
                <div className="flex flex-wrap gap-2">
                  {PROCESSING_TRANSITIONS[row.status].map((to) => <Button key={to} type="button" size="sm" className="min-h-10" variant={to === "needs_info" ? "outline" : "default"} disabled={move.isPending || (to !== "in_review" && note.trim().length < 10)} onClick={() => move.mutate({ sessionToken, id: row.id, from: row.status, to, note: note.trim() })}>{row.status === "completed" ? "Rouvrir le contrôle" : row.status === "needs_info" && to === "in_review" ? "Reprendre sans attendre" : ACTIONS[to]}</Button>)}
                  <Button type="button" size="sm" variant="ghost" className="min-h-10" onClick={() => onOpen(`account_${row.candidateId}`)}>Ouvrir la fiche</Button>
                </div>
              </div>
            ) : null}
          </li>
        ))}
      </ul> : null}
    </section>
  );
}
