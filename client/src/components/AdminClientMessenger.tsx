import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { ArrowLeft, Check, CheckCheck, FileText, FolderOpen, MessageCircle, Paperclip, Search, SendHorizontal, X } from "lucide-react";
import { useLocation } from "wouter";
import { toast } from "sonner";
import { openAdminLink } from "@/lib/adminNavigation";
import { getAdminSessionToken, isAdminSessionError } from "@/lib/adminSession";
import { prefetchPolicy, type NetworkHint } from "@/lib/lazyWithTimeout";
import { downloadHrefFor, isOpenableStoredUrl } from "@shared/storedFileUrl";
import { trpc } from "@/lib/trpc";
import {
  MESSENGER_FILTERS, MESSENGER_FILTER_LABELS, MESSENGER_REPLY_MAX, advisorMessageStage, contactInitials, conversationTime, daySeparator,
  type MessengerFilter,
} from "@shared/clientMessenger";

/** Une étiquette détaillée, la plus récente : empilées, elles recouvraient les boutons de la page. Les autres clients sont nommés sur une ligne. */
const MAX_FLAGS = 1;
/** Étiquettes fermées : mémorisées pour l'onglet. Un nouveau message du même client fait réapparaître la sienne. */
const DISMISSED_KEY = "adminMessengerDismissedFlags";

type Attachment = { url: string; name: string; mimeType: string; sizeBytes: number };

function pollingMs(): number {
  if (typeof navigator === "undefined") return 20_000;
  return prefetchPolicy((navigator as Navigator & { connection?: NetworkHint }).connection) === "all" ? 20_000 : 60_000;
}

function readDismissed(): Record<string, number> {
  try {
    const value = JSON.parse(sessionStorage.getItem(DISMISSED_KEY) || "{}");
    return value && typeof value === "object" ? value : {};
  } catch {
    return {};
  }
}

const Avatar = ({ name, className = "h-11 w-11 text-sm" }: { name: string; className?: string }) => (
  <span aria-hidden="true" className={`flex shrink-0 items-center justify-center rounded-full bg-[#0b5d4e]/12 font-bold text-[#0b5d4e] ${className}`}>{contactInitials(name)}</span>
);

const Ticks = ({ read }: { read: boolean }) => (read
  ? <CheckCheck className="h-3.5 w-3.5 text-sky-600" role="img" aria-label="Lu par le client" />
  : <Check className="h-3.5 w-3.5 text-slate-500" role="img" aria-label="Déposé dans l'espace client, pas encore lu" />);

const clock = (value: Date | string) => new Date(value).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Douala" });

/**
 * Messagerie clients de l'administration : les messages envoyés depuis les espaces clients arrivent en étiquettes, sur toutes les pages,
 * et se lisent comme une messagerie de téléphone. Chaque réponse est déposée dans l'espace du client et lui est envoyée par e-mail.
 */
export default function AdminClientMessenger() {
  const utils = trpc.useUtils();
  const [open, setOpen] = useState(false);
  const [accountId, setAccountId] = useState<number | null>(null);
  const [dismissed, setDismissed] = useState<Record<string, number>>(readDismissed);
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const signedIn = Boolean(getAdminSessionToken());

  const flags = trpc.clientMessenger.flags.useQuery(undefined, {
    enabled: signedIn,
    retry: false,
    refetchInterval: (query) => (isAdminSessionError(query.state.error) ? false : pollingMs()),
  });

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  if (!signedIn || !flags.data) return null;

  const visible = flags.data.flags.filter((flag) => (dismissed[flag.accountId] ?? 0) < flag.messageId);
  const shown = visible.slice(0, MAX_FLAGS);
  const next = visible[MAX_FLAGS];
  const others = visible.length ? flags.data.conversations - shown.length : 0;
  const dismiss = (entries: { accountId?: number; messageId?: number }[]) => {
    const next = { ...dismissed, ...Object.fromEntries(entries.map((entry) => [entry.accountId, entry.messageId ?? 0])) };
    setDismissed(next);
    try { sessionStorage.setItem(DISMISSED_KEY, JSON.stringify(next)); } catch { /* l'étiquette reviendra */ }
  };
  const openConversation = (id: number | null) => { setAccountId(id); setOpen(true); };
  const refresh = () => { void utils.clientMessenger.flags.invalidate(); void utils.clientMessenger.conversations.invalidate(); };

  if (open) {
    return (
      <section role="dialog" aria-label="Messagerie clients" data-testid="messagerie-clients"
        className="fixed inset-0 z-[95] flex h-[100dvh] flex-col overflow-hidden bg-white text-slate-900 sm:inset-auto sm:bottom-4 sm:right-4 sm:h-[min(44rem,calc(100dvh-2rem))] sm:w-[min(56rem,calc(100vw-2rem))] sm:rounded-2xl sm:border sm:border-slate-300 sm:shadow-2xl">
        <div className="flex min-h-0 flex-1">
          <ConversationList className={accountId ? "hidden md:flex" : "flex"} selected={accountId} onSelect={setAccountId} onClose={() => setOpen(false)} />
          {accountId ? (
            <Thread key={accountId} accountId={accountId} draft={drafts[accountId] ?? ""} onDraft={(value) => setDrafts((current) => ({ ...current, [accountId]: value }))}
              onBack={() => setAccountId(null)} onClose={() => setOpen(false)} onChanged={refresh} />
          ) : (
            <div className="hidden min-w-0 flex-1 flex-col items-center justify-center gap-2 bg-[#efeae2] p-8 text-center md:flex">
              <button type="button" onClick={() => setOpen(false)} aria-label="Fermer la messagerie" className="absolute right-3 top-3 flex h-10 w-10 items-center justify-center rounded-full text-slate-600 hover:bg-black/5"><X className="h-5 w-5" aria-hidden="true" /></button>
              <MessageCircle className="h-10 w-10 text-[#0b5d4e]" aria-hidden="true" />
              <p className="font-semibold">Choisissez une conversation</p>
              <p className="max-w-sm text-sm text-slate-600">Votre réponse arrive dans l'espace du client et dans sa boîte e-mail.</p>
            </div>
          )}
        </div>
      </section>
    );
  }

  return (
    <div className="pointer-events-none fixed bottom-4 right-3 z-40 flex w-[min(21rem,calc(100vw-1.5rem))] flex-col items-end gap-2 sm:right-4" data-testid="messagerie-flottante">
      {shown.length ? (
        <ul className="flex w-full flex-col gap-2" aria-live="polite" aria-label="Nouveaux messages de clients">
          {shown.map((flag) => (
            <li key={flag.accountId} data-testid="message-etiquette" className="pointer-events-auto relative rounded-xl border-l-4 border-[#25d366] bg-white shadow-lg ring-1 ring-slate-200">
              <button type="button" onClick={() => openConversation(flag.accountId)} className="flex w-full items-start gap-3 rounded-xl p-3 pr-11 text-left hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-[#0b5d4e]">
                <Avatar name={flag.fullName} className="h-10 w-10 text-xs" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2"><span className="truncate text-sm font-bold text-slate-950">{flag.fullName}</span><span className="shrink-0 text-xs text-slate-600">{conversationTime(flag.at)}</span></span>
                  <span className="line-clamp-2 break-words text-sm text-slate-700">{flag.excerpt}</span>
                  <span className="mt-0.5 block text-sm font-semibold text-[#0b5d4e]">Répondre{flag.unread > 1 ? ` (${flag.unread} messages)` : ""}</span>
                </span>
              </button>
              <button type="button" onClick={() => dismiss([flag])} aria-label={`Masquer le message de ${flag.fullName}`} className="absolute right-0.5 top-0.5 flex h-10 w-10 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100"><X className="h-4 w-4" aria-hidden="true" /></button>
            </li>
          ))}
          {others > 0 ? <li className="pointer-events-auto self-end"><button type="button" onClick={() => openConversation(null)} className="min-h-10 rounded-2xl bg-white px-3.5 py-2 text-left text-sm font-semibold text-[#0b5d4e] shadow ring-1 ring-slate-200 hover:bg-slate-50">{others === 1 && next ? `Message de ${next.fullName}` : next ? `${next.fullName} et ${others - 1} autre${others > 2 ? "s" : ""}` : `${others} autre${others > 1 ? "s" : ""} conversation${others > 1 ? "s" : ""}`}</button></li> : null}
        </ul>
      ) : null}
      <button type="button" onClick={() => openConversation(null)} data-testid="messagerie-ouvrir"
        aria-label={flags.data.conversations ? `Messagerie clients, ${flags.data.conversations} conversation(s) non lue(s)` : "Messagerie clients"}
        className="pointer-events-auto relative flex h-14 w-14 items-center justify-center rounded-full bg-[#0b5d4e] text-white shadow-lg hover:bg-[#094b3f] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0b5d4e]">
        <MessageCircle className="h-6 w-6" aria-hidden="true" />
        {flags.data.conversations ? <span className="absolute -right-1 -top-1 flex h-6 min-w-6 items-center justify-center rounded-full bg-red-600 px-1.5 text-xs font-bold text-white ring-2 ring-white" data-testid="messagerie-pastille">{flags.data.conversations > 99 ? "99+" : flags.data.conversations}</span> : null}
      </button>
    </div>
  );
}

function ConversationList({ className, selected, onSelect, onClose }: { className: string; selected: number | null; onSelect: (id: number) => void; onClose: () => void }) {
  const [filter, setFilter] = useState<MessengerFilter>("all");
  const [text, setText] = useState("");
  const [search, setSearch] = useState("");
  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(text.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [text]);
  const list = trpc.clientMessenger.conversations.useQuery({ filter, search }, { refetchInterval: pollingMs(), placeholderData: (previous) => previous });

  return (
    <div className={`${className} w-full min-w-0 flex-col border-slate-200 md:w-80 md:shrink-0 md:border-r`}>
      <header className="flex h-16 shrink-0 items-center justify-between bg-[#0b5d4e] px-4 text-white">
        <h2 className="text-lg font-bold text-white">Messages clients</h2>
        <button type="button" onClick={onClose} aria-label="Fermer la messagerie" className="-mr-2 flex h-11 w-11 items-center justify-center rounded-full hover:bg-white/10 md:hidden"><X className="h-5 w-5" aria-hidden="true" /></button>
      </header>
      <div className="space-y-2 border-b border-slate-200 p-3">
        <label className="flex items-center gap-2 rounded-lg bg-slate-100 px-3">
          <Search className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
          <input type="search" value={text} onChange={(event) => setText(event.target.value)} placeholder="Nom ou e-mail" aria-label="Rechercher un client" className="h-10 w-full min-w-0 bg-transparent text-base outline-none sm:text-sm" />
        </label>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtrer les conversations">
          {MESSENGER_FILTERS.map((value) => (
            <button key={value} type="button" aria-pressed={filter === value} onClick={() => setFilter(value)} className={`h-9 rounded-full px-3 text-sm font-semibold ${filter === value ? "bg-[#d9fdd3] text-[#0b5d4e]" : "bg-slate-100 text-slate-700 hover:bg-slate-200"}`}>{MESSENGER_FILTER_LABELS[value]}</button>
          ))}
        </div>
      </div>
      <ul className="min-h-0 flex-1 overflow-y-auto overscroll-contain" data-testid="messagerie-liste">
        {list.isLoading ? <li className="p-4 text-sm text-slate-600">Chargement…</li> : null}
        {list.error ? <li className="p-4 text-sm text-rose-700" role="alert">Conversations indisponibles : {list.error.message}</li> : null}
        {list.data?.length === 0 ? <li className="p-4 text-sm text-slate-600">{search ? "Aucun client ne correspond à cette recherche." : filter === "all" ? "Aucun message pour le moment." : filter === "unread" ? "Tous les messages sont lus." : "Aucun client n'attend de réponse."}</li> : null}
        {list.data?.map((item) => (
          <li key={item.accountId}>
            <button type="button" onClick={() => onSelect(item.accountId)} aria-current={selected === item.accountId || undefined} className={`flex w-full items-center gap-3 border-b border-slate-100 px-3 py-3 text-left hover:bg-slate-50 ${selected === item.accountId ? "bg-slate-100" : ""}`}>
              <Avatar name={item.fullName} />
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-2">
                  <span className={`truncate text-sm ${item.unread ? "font-bold text-slate-950" : "font-semibold text-slate-800"}`}>{item.fullName}</span>
                  <span className={`shrink-0 text-xs ${item.unread ? "font-bold text-[#0b7a43]" : "text-slate-600"}`}>{conversationTime(item.at)}</span>
                </span>
                <span className="mt-0.5 flex items-center gap-1.5">
                  {item.lastFromAdvisor ? <Ticks read={Boolean(item.lastRead)} /> : null}
                  <span className={`min-w-0 flex-1 truncate text-sm ${item.unread ? "text-slate-900" : "text-slate-600"}`}>{item.excerpt}</span>
                  {item.unread ? <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-[#0b7a43] px-1.5 text-xs font-bold text-white" aria-label={`${item.unread} message(s) non lu(s)`}>{item.unread}</span>
                    : item.waiting ? <span className="shrink-0 text-xs font-semibold text-amber-800">À répondre</span> : null}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Thread({ accountId, draft, onDraft, onBack, onClose, onChanged }: { accountId: number; draft: string; onDraft: (value: string) => void; onBack: () => void; onClose: () => void; onChanged: () => void }) {
  const utils = trpc.useUtils();
  const [, navigate] = useLocation();
  const thread = trpc.clientMessenger.thread.useQuery({ accountId }, { refetchInterval: 15_000 });
  const markRead = trpc.clientMessenger.markRead.useMutation({ onSuccess: onChanged });
  const reply = trpc.clientMessenger.reply.useMutation();
  const [attachment, setAttachment] = useState<Attachment | null>(null);
  const [uploading, setUploading] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const marked = useRef(0);
  const messages = useMemo(() => thread.data?.messages ?? [], [thread.data]);
  const lastId = messages.length ? messages[messages.length - 1].id : 0;

  // Seul ce qui est affiché passe « lu » : un message arrivé entre-temps garde sa pastille jusqu'à la prochaine actualisation.
  useEffect(() => {
    const mark = () => {
      const lastUnread = messages.filter((message) => message.senderRole === "candidate" && !message.isRead).at(-1)?.id ?? 0;
      if (document.visibilityState !== "visible" || lastUnread <= marked.current) return;
      marked.current = lastUnread;
      markRead.mutate({ accountId, upToId: lastUnread }, { onError: () => { marked.current = 0; } });
    };
    mark();
    document.addEventListener("visibilitychange", mark);
    return () => document.removeEventListener("visibilitychange", mark);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountId, messages]);

  useEffect(() => { if (scroller.current) scroller.current.scrollTop = scroller.current.scrollHeight; }, [lastId]);
  useEffect(() => { if (window.matchMedia("(min-width: 768px)").matches) field.current?.focus(); }, []);

  const onFile = async (file: File | undefined) => {
    if (fileInput.current) fileInput.current.value = "";
    if (!file) return;
    setUploading(true);
    try {
      const body = new FormData();
      body.append("sessionToken", getAdminSessionToken());
      body.append("file", file);
      const response = await fetch("/api/admin/candidate-message-attachment", { method: "POST", body, credentials: "include" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Le document n'a pas pu être joint.");
      setAttachment({ url: data.url, name: data.name, mimeType: data.mimeType, sizeBytes: data.size });
    } catch (error) {
      toast.error((error as Error).message || "Le document n'a pas pu être joint.");
    } finally {
      setUploading(false);
    }
  };

  const canSend = Boolean(draft.trim() || attachment) && !uploading && !reply.isPending;
  const send = async () => {
    if (!canSend) return;
    try {
      const result = await reply.mutateAsync({ accountId, content: draft.trim(), attachment });
      onDraft("");
      setAttachment(null);
      if (result.emailSent) toast.success("Réponse envoyée dans l'espace client et par e-mail.");
      else toast.warning("Réponse déposée dans l'espace client, mais l'e-mail n'est pas parti.");
      await utils.clientMessenger.thread.invalidate({ accountId });
      onChanged();
    } catch (error) {
      toast.error((error as Error).message || "La réponse n'est pas partie. Votre texte est conservé.");
    }
  };
  const onKeyDown = (event: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) { event.preventDefault(); void send(); }
  };
  const account = thread.data?.account;

  return (
    <div className="flex min-w-0 flex-1 flex-col bg-[#efeae2]" data-testid="messagerie-conversation">
      <header className="flex h-16 shrink-0 items-center gap-2 bg-[#0b5d4e] px-2 text-white md:px-4">
        <button type="button" onClick={onBack} aria-label="Revenir aux conversations" className="flex h-11 w-10 shrink-0 items-center justify-center rounded-full hover:bg-white/10 md:hidden"><ArrowLeft className="h-5 w-5" aria-hidden="true" /></button>
        <div className="min-w-0 flex-1">
          <p className="truncate font-bold text-white">{account?.fullName ?? "Conversation"}</p>
          <p className="truncate text-xs text-white/85">{account ? `${account.reference} · ${account.email}` : ""}</p>
        </div>
        {account ? <button type="button" onClick={() => { onClose(); openAdminLink(`/admin?open=${encodeURIComponent(account.dossierRef)}`, navigate); }} className="flex h-11 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-sm font-semibold hover:bg-white/10"><FolderOpen className="h-4 w-4" aria-hidden="true" /><span className="hidden sm:inline">Ouvrir le dossier</span><span className="sr-only sm:hidden">Ouvrir le dossier</span></button> : null}
        <button type="button" onClick={onClose} aria-label="Fermer la messagerie" className="flex h-11 w-10 shrink-0 items-center justify-center rounded-full hover:bg-white/10"><X className="h-5 w-5" aria-hidden="true" /></button>
      </header>

      <div ref={scroller} className="min-h-0 flex-1 space-y-1.5 overflow-y-auto overscroll-contain px-3 py-4 sm:px-5" role="log" aria-label="Messages échangés">
        {thread.isLoading ? <p className="text-center text-sm text-slate-600">Chargement…</p> : null}
        {thread.error ? <p className="rounded-lg bg-white p-3 text-sm text-rose-700" role="alert">Conversation indisponible : {thread.error.message}</p> : null}
        {messages.map((message, index) => {
          const stage = advisorMessageStage(message);
          const separator = daySeparator(message.createdAt);
          return (
            <div key={message.id}>
              {index === 0 || daySeparator(messages[index - 1].createdAt) !== separator ? <p className="my-3 text-center"><span className="rounded-md bg-white px-2.5 py-1 text-xs font-medium text-slate-700 shadow-sm first-letter:uppercase">{separator}</span></p> : null}
              <div className={`flex ${stage ? "justify-end" : "justify-start"}`}>
                <div data-testid={stage ? "bulle-conseiller" : "bulle-client"} className={`max-w-[85%] rounded-xl px-3 py-2 text-sm leading-relaxed text-slate-900 shadow-sm sm:max-w-[75%] ${stage ? "rounded-tr-sm bg-[#d9fdd3]" : "rounded-tl-sm bg-white"}`}>
                  {message.attachmentUrl && isOpenableStoredUrl(message.attachmentUrl) ? (
                    <a href={downloadHrefFor(message.attachmentUrl, message.attachmentName)} target="_blank" rel="noopener noreferrer" className="mb-1 flex min-h-11 items-center gap-2 rounded-lg bg-black/5 px-2.5 py-2 font-semibold text-[#0b5d4e] hover:bg-black/10"><FileText className="h-4 w-4 shrink-0" aria-hidden="true" /><span className="min-w-0 truncate">{message.attachmentName || "Document joint"}</span></a>
                  ) : null}
                  <p className="whitespace-pre-wrap break-words">{message.content}</p>
                  <p className="mt-1 flex flex-wrap items-center justify-end gap-x-1.5 text-xs text-slate-600">
                    {message.dossierRef ? <span>{message.dossierRef}</span> : null}
                    {message.hiddenFromCandidate ? <span>masqué par le client</span> : null}
                    {stage && message.emailSentAt ? <span>e-mail envoyé</span> : null}
                    <span>{clock(message.createdAt)}</span>
                    {stage ? <Ticks read={stage === "read"} /> : null}
                  </p>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <form className="shrink-0 border-t border-slate-200 bg-slate-50 p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:p-3" onSubmit={(event) => { event.preventDefault(); void send(); }}>
        {attachment ? <p className="mb-2 flex items-center gap-2 rounded-lg bg-white px-3 text-sm ring-1 ring-slate-200"><FileText className="h-4 w-4 shrink-0 text-[#0b5d4e]" aria-hidden="true" /><span className="min-w-0 flex-1 truncate">{attachment.name}</span><button type="button" onClick={() => setAttachment(null)} aria-label="Retirer le document" className="flex h-10 w-10 items-center justify-center"><X className="h-4 w-4" aria-hidden="true" /></button></p> : null}
        <div className="flex items-end gap-1.5">
          <input ref={fileInput} type="file" accept="application/pdf,image/jpeg,image/png" className="hidden" onChange={(event) => void onFile(event.target.files?.[0])} data-testid="messagerie-fichier" />
          <button type="button" onClick={() => fileInput.current?.click()} disabled={uploading} aria-label={uploading ? "Envoi du document en cours" : "Joindre un document (PDF, JPEG ou PNG)"} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-slate-700 hover:bg-slate-200 disabled:opacity-50"><Paperclip className={`h-5 w-5 ${uploading ? "animate-pulse" : ""}`} aria-hidden="true" /></button>
          <textarea ref={field} value={draft} onChange={(event) => onDraft(event.target.value)} onKeyDown={onKeyDown} rows={2} maxLength={MESSENGER_REPLY_MAX} placeholder="Écrire une réponse" aria-label="Votre réponse au client" aria-describedby="messagerie-aide" className="max-h-40 min-h-11 w-full min-w-0 resize-y rounded-2xl border border-slate-300 bg-white px-3.5 py-2.5 text-base outline-none focus-visible:border-[#0b5d4e] focus-visible:ring-1 focus-visible:ring-[#0b5d4e] sm:text-sm" />
          <button type="submit" disabled={!canSend} aria-label="Envoyer la réponse" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#0b5d4e] text-white hover:bg-[#094b3f] disabled:bg-slate-300"><SendHorizontal className="h-5 w-5" aria-hidden="true" /></button>
        </div>
        <p id="messagerie-aide" className="mt-1.5 px-1 text-xs text-slate-600">{reply.isPending ? "Envoi en cours…" : "Le client reçoit la réponse dans son espace et par e-mail."}<span className="hidden sm:inline"> Ctrl + Entrée pour envoyer.</span></p>
      </form>
    </div>
  );
}
