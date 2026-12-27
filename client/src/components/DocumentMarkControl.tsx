import { useState } from "react";
import { Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { getAdminSessionToken } from "@/lib/adminSession";
import { trpc } from "@/lib/trpc";
import { DOCUMENT_MARK_MESSAGE_MAX, documentMarkLabel, isMarkableKey, type DocumentMark, type DocumentMarkStatus, type DocumentMarks } from "@shared/documentMarks";

/** Marques des fichiers affichés (administration). */
export function useDocumentMarks(keys: string[]): DocumentMarks {
  const markable = keys.filter(isMarkableKey).slice(0, 600);
  const query = trpc.documentMarks.list.useQuery({ sessionToken: getAdminSessionToken(), keys: markable }, { enabled: markable.length > 0, staleTime: 30_000, placeholderData: (previous) => previous });
  return query.data ?? {};
}

export function DocumentMarkBadge({ mark, audience }: { mark?: DocumentMark; audience: "admin" | "candidate" }) {
  if (!mark) return null;
  return <span data-testid="document-marque" className={`shrink-0 rounded-full border px-2 py-0.5 text-xs font-semibold ${mark.status === "sent" ? "border-emerald-300 bg-emerald-50 text-emerald-900" : "border-sky-300 bg-sky-50 text-sky-900"}`}>{documentMarkLabel(mark, audience)}</span>;
}

/** Marque actuelle et bouton « Signaler », pour les listes de documents. */
export const DocumentMarkCell = ({ fileKey, fileName, marks }: { fileKey: string; fileName: string; marks: DocumentMarks }) => (
  <span className="inline-flex flex-wrap items-center justify-center gap-1.5"><DocumentMarkBadge mark={marks[fileKey]} audience="admin" /><DocumentMarkControl fileKey={fileKey} fileName={fileName} mark={marks[fileKey]} /></span>
);

type Choice = DocumentMarkStatus | "none";

/** Bouton « Signaler » d'un fichier : traité, ou traité et envoyé au candidat (avec ou sans message). */
export function DocumentMarkControl({ fileKey, fileName, mark }: { fileKey: string; fileName: string; mark?: DocumentMark }) {
  const utils = trpc.useUtils();
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState<Choice>("sent");
  const [notify, setNotify] = useState(true);
  const [message, setMessage] = useState("");
  const save = trpc.documentMarks.set.useMutation({
    onSuccess: (result) => {
      setOpen(false);
      const delivery = result.delivery;
      if (!result.status) toast.success("Signalement retiré.");
      else if (result.status === "treated") toast.success("Document signalé comme traité.");
      else if (!delivery) toast.success("Document signalé comme envoyé. Aucun message n'est parti.");
      else if (!delivery.emailSent) toast.warning("Document signalé dans l'espace du candidat, mais l'e-mail n'est pas parti.");
      else toast.success(delivery.inSpace ? "Candidat prévenu dans son espace et par e-mail." : "Document envoyé par e-mail (pas de compte client).", { description: delivery.attached ? "Le document est joint à l'e-mail." : undefined });
    },
    onError: (error) => toast.error(error.message),
    onSettled: () => void utils.documentMarks.invalidate(),
  });
  if (!isMarkableKey(fileKey)) return null;
  const start = () => { setChoice(mark ? "sent" : "treated"); setNotify(mark?.status !== "sent"); setMessage(""); setOpen(true); };
  const options: Array<{ value: Choice; label: string }> = [{ value: "treated", label: "Traité" }, { value: "sent", label: "Traité et envoyé au candidat" }, ...(mark ? [{ value: "none" as const, label: "Retirer le signalement" }] : [])];
  return (
    <>
      <button type="button" onClick={start} aria-label={`Signaler « ${fileName} » comme traité ou envoyé`} className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-50" data-testid="document-signaler"><Send className="h-3.5 w-3.5" aria-hidden="true" />Signaler</button>
      {open ? (
        <Dialog open onOpenChange={(value) => { if (!value) setOpen(false); }}>
          <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>Signaler un document</DialogTitle>
              <DialogDescription className="break-words">{fileName}</DialogDescription>
            </DialogHeader>
            <div className="space-y-4 text-sm">
              <fieldset><legend className="sr-only">État du document</legend>
                {options.map((option) => <label key={option.value} className="flex min-h-11 items-center gap-2.5 font-medium"><input type="radio" name={`marque-${fileKey}`} checked={choice === option.value} onChange={() => setChoice(option.value)} />{option.label}</label>)}
              </fieldset>
              {choice === "sent" ? (
                <div className="space-y-3 border-t border-slate-200 pt-3">
                  <label className="flex items-start gap-2.5"><input type="checkbox" className="mt-0.5" checked={notify} onChange={(event) => setNotify(event.target.checked)} /><span>Prévenir le candidat dans son espace et par e-mail, avec le document joint</span></label>
                  {notify ? <label className="block"><span className="mb-1 block font-semibold">Message au candidat (facultatif)</span><textarea value={message} onChange={(event) => setMessage(event.target.value)} rows={3} maxLength={DOCUMENT_MARK_MESSAGE_MAX} className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm" /></label>
                    : <p className="text-slate-600">À utiliser si le document a déjà été remis par WhatsApp ou en main propre.</p>}
                </div>
              ) : null}
              {choice === "treated" ? <p className="text-slate-600">Le candidat voit « Traité par 3M » sur ce fichier. Aucun message ne part.</p> : null}
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Annuler</Button>
              <Button type="button" disabled={save.isPending} data-testid="document-signaler-confirmer" onClick={() => save.mutate({ sessionToken: getAdminSessionToken(), key: fileKey, status: choice === "none" ? null : choice, notify: choice === "sent" && notify, message: message.trim() })}>{save.isPending ? "Enregistrement…" : choice === "sent" && notify ? "Envoyer au candidat" : "Enregistrer"}</Button>
            </div>
          </DialogContent>
        </Dialog>
      ) : null}
    </>
  );
}
