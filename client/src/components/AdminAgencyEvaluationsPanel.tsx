import { useState } from "react";
import { CheckCircle2, FileUp, Hourglass } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { trpc } from "@/lib/trpc";

const LEVEL_LABEL = { required: "Obligatoire", conditional: "Selon le cas", optional: "Facultative" } as const;
const LEVEL_TONE = { required: "border-rose-200 bg-rose-50 text-rose-800", conditional: "border-amber-200 bg-amber-50 text-amber-900", optional: "border-slate-200 bg-slate-50 text-slate-700" } as const;
const STATUS_LABEL = { pending: "À réaliser", in_progress: "En cours", delivered: "Remise au candidat", not_applicable: "Non applicable" } as const;
const MAX_BYTES = 10 * 1024 * 1024;

const readAsDataUrl = (file: File) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result));
  reader.onerror = () => reject(new Error("Lecture du fichier impossible"));
  reader.readAsDataURL(file);
});

/** Évaluations que l'agence réalise pour ce dossier (équivalence du diplôme, évaluation WES…) : suivi, résultat téléversé et envoyé dans l'espace candidat. */
export default function AdminAgencyEvaluationsPanel({ sessionToken, dossier }: { sessionToken: string; dossier: string }) {
  const utils = trpc.useUtils();
  const query = trpc.adminAgencyDeliverables.list.useQuery({ sessionToken, dossier }, { enabled: Boolean(sessionToken), retry: 1 });
  const refresh = () => utils.adminAgencyDeliverables.list.invalidate({ sessionToken, dossier });
  const onError = (error: { message: string }) => toast.error(error.message);
  const setStatus = trpc.adminAgencyDeliverables.setStatus.useMutation({ onSuccess: async () => { setNaFor(null); setReason(""); await refresh(); }, onError });
  const deliver = trpc.adminAgencyDeliverables.deliver.useMutation({
    onSuccess: async (result) => {
      setDeliverFor(null); setFile(null); setReference(""); setNote("");
      await refresh();
      toast.success("Évaluation envoyée dans l'espace du candidat", { description: `E-mail ${result.notified.emailSent ? "envoyé" : "non envoyé"} · WhatsApp ${result.notified.whatsappSent ? "envoyé" : "non envoyé"}.` });
    },
    onError,
  });
  const [naFor, setNaFor] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [deliverFor, setDeliverFor] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");

  const data = query.data;
  if (query.isLoading || !data || data.items.length === 0) return null;

  const send = async (key: string) => {
    if (!file) return;
    if (file.size > MAX_BYTES) { toast.error("Le fichier doit peser au maximum 10 Mo."); return; }
    if (!["application/pdf", "image/jpeg", "image/png", "image/webp"].includes(file.type)) { toast.error("Format accepté : PDF, JPG, PNG ou WebP."); return; }
    deliver.mutate({ sessionToken, dossier, key, fileName: file.name, mimeType: file.type as "application/pdf" | "image/jpeg" | "image/png" | "image/webp", dataUrl: await readAsDataUrl(file), reference: reference.trim() || undefined, note: note.trim() || undefined });
  };

  return (
    <section className="space-y-3 rounded-2xl border border-violet-200 bg-violet-50/40 p-4 shadow-sm lg:p-5" data-testid="agency-evaluations-panel" aria-label="Évaluations réalisées par l'agence">
      <div>
        <h4 className="text-lg font-bold text-slate-950">Évaluations à réaliser par l'agence</h4>
        <p className="text-sm text-slate-600">Pour {data.procedureLabel} : le candidat fournit ses pièces, l'agence fait la démarche, puis téléverse le résultat ici pour qu'il apparaisse dans l'espace du candidat.</p>
        {!data.hasClientAccount ? <p className="mt-2 rounded-lg border border-amber-300 bg-amber-50 p-2 text-sm text-amber-950">Ce candidat n'a pas encore de compte client : créez-lui un accès avant de remettre une évaluation.</p> : null}
        {data.pendingRequired.length > 0 ? <p className="mt-2 text-sm font-semibold text-rose-800" data-testid="evaluations-pending-required">À remettre avant de transmettre le dossier : {data.pendingRequired.join(" ; ")}.</p> : null}
      </div>
      <ul className="space-y-3">
        {data.items.map((item) => (
          <li key={item.key} className="rounded-xl border border-slate-200 bg-white p-3" data-testid="agency-evaluation-item" data-status={item.status}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 font-semibold text-slate-950">{item.label}<Badge className={LEVEL_TONE[item.level]}>{LEVEL_LABEL[item.level]}</Badge></p>
                <p className="mt-1 text-xs text-slate-600">{item.body}. {item.condition}</p>
                <p className="mt-1 text-xs text-slate-500">Pièces du candidat nécessaires : {item.inputs.join(", ")}. Organisme et conditions à confirmer sur la source officielle avant la démarche.</p>
              </div>
              <Badge className={item.status === "delivered" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : item.status === "in_progress" ? "border-blue-200 bg-blue-50 text-blue-800" : "border-slate-200 bg-slate-50 text-slate-700"}>
                {item.status === "delivered" ? <CheckCircle2 className="mr-1 h-3 w-3" aria-hidden="true" /> : item.status === "in_progress" ? <Hourglass className="mr-1 h-3 w-3" aria-hidden="true" /> : null}{STATUS_LABEL[item.status]}
              </Badge>
            </div>

            {item.status === "delivered" ? (
              <p className="mt-2 text-sm text-emerald-900">Remise le {item.record.deliveredAt ? new Date(item.record.deliveredAt).toLocaleDateString("fr-FR", { dateStyle: "long" }) : ""} par {item.record.deliveredBy}{item.record.reference ? ` · réf. ${item.record.reference}` : ""} · {item.record.fileName}</p>
            ) : item.status === "not_applicable" ? (
              <p className="mt-2 text-sm text-slate-700">Non applicable : {item.record.naReason}</p>
            ) : (
              <div className="mt-3 flex flex-wrap gap-2">
                {item.status === "pending" ? <Button type="button" size="sm" variant="outline" disabled={setStatus.isPending} onClick={() => setStatus.mutate({ sessionToken, dossier, key: item.key, action: "start" })} data-testid="evaluation-start">Marquer en cours</Button> : null}
                <Button type="button" size="sm" className="bg-violet-700 text-white hover:bg-violet-800" disabled={!data.hasClientAccount} onClick={() => setDeliverFor(deliverFor === item.key ? null : item.key)} data-testid="evaluation-deliver-open"><FileUp className="mr-1 h-4 w-4" />Téléverser le résultat et l'envoyer au candidat</Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => setNaFor(naFor === item.key ? null : item.key)}>Non applicable</Button>
              </div>
            )}

            {naFor === item.key ? (
              <div className="mt-2 flex flex-wrap gap-2">
                <Input value={reason} onChange={(event) => setReason(event.target.value)} maxLength={300} placeholder="Pourquoi ne s'applique-t-elle pas ? (10 caractères minimum)" className="min-w-0 flex-1" aria-label="Motif" />
                <Button type="button" size="sm" disabled={reason.trim().length < 10 || setStatus.isPending} onClick={() => setStatus.mutate({ sessionToken, dossier, key: item.key, action: "not_applicable", reason: reason.trim() })}>Confirmer</Button>
              </div>
            ) : null}

            {deliverFor === item.key ? (
              <div className="mt-3 space-y-2 rounded-lg border border-violet-200 bg-violet-50/50 p-3" data-testid="evaluation-deliver-form">
                <input type="file" accept="application/pdf,image/jpeg,image/png,image/webp" onChange={(event) => setFile(event.target.files?.[0] ?? null)} aria-label={`Fichier : ${item.resultLabel}`} className="block w-full text-sm" />
                <Input value={reference} onChange={(event) => setReference(event.target.value)} maxLength={120} placeholder="Référence du dossier auprès de l'organisme (facultatif)" aria-label="Référence" />
                <Input value={note} onChange={(event) => setNote(event.target.value)} maxLength={500} placeholder="Note pour le candidat (facultatif)" aria-label="Note pour le candidat" />
                <p className="text-xs text-slate-600">Le document « {item.resultLabel} » rejoint les documents du candidat ; il est prévenu dans son espace, par e-mail et par WhatsApp.</p>
                <Button type="button" size="sm" className="bg-violet-700 text-white hover:bg-violet-800" disabled={!file || deliver.isPending} onClick={() => void send(item.key)} data-testid="evaluation-deliver-send">{deliver.isPending ? "Envoi…" : "Envoyer au candidat"}</Button>
              </div>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
