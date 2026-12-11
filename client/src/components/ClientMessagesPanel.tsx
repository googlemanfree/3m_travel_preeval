import { scrollBehavior } from "@/lib/motion";
import { useEffect, useRef, useState } from "react";
import { MessageCircle, Search, Send, UserRound, Headphones, Loader2, Paperclip, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { MESSAGE_STATUS_LABELS, candidateMessageStatus, replyTimeSentence } from "@shared/clientCase";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { useCandidateAuth } from "@/hooks/useCandidateAuth";
import { messagesForThread } from "@shared/messageDossierThreads";
import { procedureLabelForDossier } from "@shared/clientMultiDossier";
import { downloadHrefFor, isOpenableStoredUrl } from "@shared/storedFileUrl";

/** Taille lisible d’une pièce jointe (« 1,2 Mo »). */
function attachmentSizeLabel(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} Mo`;
}

const PASSPORT_PHOTO_MESSAGE = /photo de profil type passeport/i;

export default function ClientMessagesPanel() {
  const { candidate, isAuthenticated } = useCandidateAuth();
  const profileQuery = trpc.candidate.getProfile.useQuery(undefined, { enabled: isAuthenticated && Boolean(candidate), staleTime: 60_000, retry: false, refetchOnWindowFocus: false });
  // Photo type passeport : « traitée » dès que l'obligation est levée (dépôt accepté) ; sinon on explique que la photo de profil ne la remplace pas.
  const passportPhotoDone = Boolean(profileQuery.data) && !(profileQuery.data as { passportPhotoRequired?: boolean } | undefined)?.passportPhotoRequired;
  const [content, setContent] = useState("");
  const [search, setSearch] = useState("");
  /** Fil affiché : null = tous les messages ; sinon le numéro du dossier choisi (messages généraux inclus). */
  const [thread, setThread] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const utils = trpc.useUtils();

  const messagesQuery = trpc.candidate.getMessages.useQuery(undefined, {
    enabled: isAuthenticated && Boolean(candidate),
    refetchInterval: 45_000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
    staleTime: 20_000,
    retry: 1,
  });
  const dossiersQuery = trpc.candidate.messageDossiers.useQuery(undefined, { enabled: isAuthenticated && Boolean(candidate), staleTime: 5 * 60 * 1000, retry: false, refetchOnWindowFocus: false });
  // Le choix du dossier n'apparaît qu'à partir de deux dossiers : avec un seul, tout message le concerne déjà.
  const dossierOptions = (dossiersQuery.data ?? []).map((item) => ({ ref: item.ref, label: `${procedureLabelForDossier({ visaType: item.visaType, destination: item.destination, dossierNumber: item.ref })} · ${item.ref}` }));
  const showThreads = dossierOptions.length >= 2;
  const activeThread = showThreads && thread && dossierOptions.some((option) => option.ref === thread) ? thread : null;
  const dossierLabel = (ref: string | null | undefined) => (ref ? dossierOptions.find((option) => option.ref === ref)?.label ?? ref : null);
  const replyQuery = trpc.clientSpace.replyTime.useQuery(undefined, { enabled: isAuthenticated && Boolean(candidate), staleTime: 10 * 60 * 1000, retry: false, refetchOnWindowFocus: false });
  const unreadQuery = trpc.candidate.unreadCount.useQuery(undefined, {
    enabled: isAuthenticated && Boolean(candidate),
    refetchInterval: 45_000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
    staleTime: 20_000,
  });
  const sendMutation = trpc.candidate.sendMessage.useMutation({
    onSuccess: async () => {
      setContent("");
      await Promise.all([
        utils.candidate.getMessages.invalidate(),
        utils.candidate.unreadCount.invalidate(),
        utils.candidate.getMyDossierData.invalidate(),
      ]);
      toast.success("Votre message a bien été envoyé à l’équipe 3M TRAVEL AGENCY.");
    },
    onError: (error) => toast.error(error.message || "Impossible d’envoyer le message."),
  });

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: scrollBehavior(), block: "nearest" });
  }, [messagesQuery.data]);

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = content.trim();
    if (!trimmed || sendMutation.isPending) return;
    sendMutation.mutate({ content: trimmed, dossierRef: activeThread });
  };

  const allMessages = messagesQuery.data ?? [];
  const threadMessages = showThreads ? messagesForThread(allMessages, activeThread) : allMessages;
  const needle = search.trim().toLowerCase();
  const messages = needle ? threadMessages.filter((message) => `${message.content} ${message.attachmentName ?? ""}`.toLowerCase().includes(needle)) : threadMessages;

  return (
    <Card className="premium-surface border-blue-100/80 p-5 sm:p-6" aria-labelledby="client-messages-title">
      <div className="flex flex-col gap-2 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-blue-100 text-blue-800">
            <MessageCircle className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <p className="text-xs font-black uppercase tracking-[0.16em] text-blue-700">Espace client</p>
            <h2 id="client-messages-title" className="premium-section-title text-lg sm:text-xl">Messagerie 3M TRAVEL AGENCY</h2>
            <p className="premium-copy mt-1 text-sm">Échangez avec l’équipe qui suit votre dossier.</p>
          </div>
        </div>
        {typeof unreadQuery.data?.count === "number" && unreadQuery.data.count > 0 && (
          <span className="inline-flex w-fit rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-900">
            {unreadQuery.data.count} nouveau{unreadQuery.data.count > 1 ? "x" : ""} message{unreadQuery.data.count > 1 ? "s" : ""}
          </span>
        )}
      </div>

      {showThreads && (
        <div className="mt-4" role="group" aria-label="Dossier concerné" data-testid="messages-dossier-threads">
          <p className="text-xs font-bold text-slate-700">Dossier concerné</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {[{ ref: null as string | null, label: "Tous mes messages" }, ...dossierOptions].map((option) => {
              const selected = activeThread === option.ref;
              return (
                <button key={option.ref ?? "all"} type="button" aria-pressed={selected} onClick={() => setThread(option.ref)} className={`min-h-10 rounded-full border px-3 text-xs font-bold transition ${selected ? "border-blue-800 bg-blue-800 text-white" : "border-slate-300 bg-white text-slate-800 hover:border-blue-400"}`}>
                  {option.label}
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-xs text-slate-600">{activeThread ? `Votre prochain message sera rattaché au dossier ${activeThread}. Les messages généraux restent affichés.` : "Choisissez un dossier pour que votre message arrive directement dans ce dossier. Sinon, il est envoyé comme message général."}</p>
        </div>
      )}

      {allMessages.length > 4 && (
        <div className="relative mt-4">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Rechercher dans mes messages et pièces jointes" aria-label="Rechercher dans mes messages" className="h-11 pl-9" data-testid="messages-search" />
        </div>
      )}
      <div className="mt-5 max-h-[28rem] space-y-3 overflow-y-auto pr-1" aria-live="polite">
        {messagesQuery.isLoading ? (
          <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-600">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            Chargement de vos échanges…
          </div>
        ) : messagesQuery.isError ? (
          <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
            Les messages ne sont pas disponibles pour le moment. Actualisez la page ou réessayez dans quelques instants.
          </div>
        ) : messages.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/80 p-6 text-center text-sm leading-6 text-slate-700">
            Aucun message pour le moment. Écrivez à votre conseiller pour commencer la conversation.
          </div>
        ) : (
          messages.map((message) => {
            const isCandidate = message.senderRole === "candidate";
            return (
              <div key={message.id} className={`flex gap-3 ${isCandidate ? "justify-end" : "justify-start"}`}>
                {!isCandidate && (
                  <span className="mt-1 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-100 text-blue-700">
                    <Headphones className="h-4 w-4" aria-hidden="true" />
                  </span>
                )}
                <div className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-6 shadow-sm ${isCandidate ? "rounded-br-md bg-blue-800 text-white" : "rounded-bl-md border border-slate-200 bg-white text-slate-800"}`}>
                  {showThreads && !activeThread && message.dossierRef ? <p className={`mb-1 text-[11px] font-bold ${isCandidate ? "text-blue-100" : "text-blue-800"}`} data-testid="message-dossier-tag">{dossierLabel(message.dossierRef)}</p> : null}
                  <p className="whitespace-pre-wrap break-words">{message.content}</p>
                  {message.attachmentUrl && isOpenableStoredUrl(message.attachmentUrl) ? (
                    <a
                      href={downloadHrefFor(message.attachmentUrl, message.attachmentName)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`mt-2 flex min-h-11 items-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold ${isCandidate ? "border-blue-300 bg-blue-900/40 text-white" : "border-blue-200 bg-blue-50 text-blue-900 hover:bg-blue-100"}`}
                      data-testid="message-attachment"
                    >
                      <Paperclip className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span className="min-w-0 flex-1 truncate">{message.attachmentName || "Document joint"}</span>
                      {attachmentSizeLabel(message.attachmentSizeBytes) ? <span className="shrink-0 font-normal">{attachmentSizeLabel(message.attachmentSizeBytes)}</span> : null}
                      <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span className="sr-only">Télécharger</span>
                    </a>
                  ) : null}
                  {!isCandidate && PASSPORT_PHOTO_MESSAGE.test(message.content) && (
                    passportPhotoDone
                      ? <p className="mt-2 rounded-lg bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-900" data-testid="passport-photo-message-done">✔ Traité : votre photo type passeport a bien été reçue. Rien à faire.</p>
                      : <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-950" data-testid="passport-photo-message-todo">Votre photo de profil actuelle est conservée, mais elle ne remplace pas la photo type passeport demandée (fond uni clair, visage de face, expression neutre). <a className="font-bold underline" href="/mon-espace?section=profile">Déposer ma photo type passeport</a></p>
                  )}
                  <p className={`mt-2 flex items-center gap-1 text-[11px] ${isCandidate ? "text-blue-100" : "text-slate-600"}`}>
                    {isCandidate ? <UserRound className="h-3 w-3" aria-hidden="true" /> : <Headphones className="h-3 w-3" aria-hidden="true" />}
                    {isCandidate ? "Vous" : "Équipe 3M TRAVEL AGENCY"} · {new Date(message.createdAt).toLocaleString("fr-FR")}
                    {isCandidate && (() => { const status = candidateMessageStatus(message, allMessages); return status ? <span className="ml-1 font-bold" data-testid="message-status">· {MESSAGE_STATUS_LABELS[status].fr}</span> : null; })()}
                  </p>
                </div>
              </div>
            );
          })
        )}
        <div ref={messagesEndRef} />
      </div>

      <form onSubmit={handleSubmit} className="mt-5 border-t border-slate-100 pt-4">
        <label htmlFor="client-message" className="mb-2 block text-sm font-bold text-slate-900">Nouveau message</label>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <Textarea
            id="client-message"
            value={content}
            onChange={(event) => setContent(event.target.value.slice(0, 2000))}
            placeholder="Écrivez votre question ou transmettez une information à l’équipe…"
            rows={3}
            maxLength={2000}
            className="min-h-24 resize-y rounded-xl border-slate-200"
            disabled={sendMutation.isPending}
          />
          <Button type="submit" disabled={!content.trim() || sendMutation.isPending} className="premium-action h-11 shrink-0 rounded-xl px-5 text-white sm:w-auto">
            {sendMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : <Send className="mr-2 h-4 w-4" aria-hidden="true" />}
            Envoyer
          </Button>
        </div>
        <p className="mt-2 text-sm text-slate-600" data-testid="reply-time">{replyTimeSentence(replyQuery.data?.median ?? null, replyQuery.data?.answered ?? 0, "fr")}</p>
      </form>
    </Card>
  );
}
