import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { openAdminLink } from "@/lib/adminNavigation";
import { trpc } from "@/lib/trpc";
import { scrollBehavior } from "@/lib/motion";
import {
  PARTNER_ITEM_LABELS, PARTNER_MESSAGE_MAX, PARTNER_OUTCOMES, PARTNER_OUTCOME_LABELS, PARTNER_PAUSE_DAYS, PARTNER_RELANCE_KINDS, PARTNER_RELANCE_STEPS,
  isPartnerRelanceKind, type PartnerItemKind, type PartnerLanguage, type PartnerOutcome, type PartnerRelanceBlock, type PartnerRelanceSettings,
} from "@shared/partnerRelance";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "../../../server/routers";

type Row = inferRouterOutputs<AppRouter>["partnerRelance"]["board"]["rows"][number];

const day = (value: Date | string) => new Date(value).toLocaleDateString("fr-FR", { day: "numeric", month: "short", timeZone: "Africa/Douala" });
const dayTime = (value: Date | string) => new Date(value).toLocaleString("fr-FR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Douala" });
const waitingLabel = (days: number) => (days === 0 ? "depuis aujourd'hui" : `depuis ${days} jour${days > 1 ? "s" : ""}`);

/** Raisons pour lesquelles le système ne relancera plus tout seul ; « pas encore » et « week-end » n'appellent aucune action. */
const BLOCK_LABELS: Partial<Record<PartnerRelanceBlock, string>> = {
  lien_expire: "Lien de signature expiré : une relance en crée un nouveau.",
  echecs: "Les derniers e-mails n'ont pas pu partir : vérifiez l'adresse.",
  email_manquant: "Aucune adresse e-mail valide.",
  trop_ancienne: "Dossier ancien : aucune relance automatique, à reprendre à la main.",
};
const FIELD = "w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 sm:text-sm";

/** Suivi des partenaires (agences, employeurs, établissements) : ce que 3M leur doit, ce qu'ils nous doivent, relance et réponse notée. */
export default function AdminPartnerFollowUps() {
  const board = trpc.partnerRelance.board.useQuery(undefined, { retry: false });
  const [relance, setRelance] = useState<Row | null>(null);
  const [answer, setAnswer] = useState<Row | null>(null);
  const [showLog, setShowLog] = useState(false);
  const rows = board.data?.rows ?? [];
  const groups = [
    { id: "agency", title: "À faire par 3M", empty: "Aucun partenaire n'attend 3M.", rows: rows.filter((row) => row.waitingOn === "agency") },
    { id: "partner", title: "En attente du partenaire", empty: "Aucun document ni avis en attente.", rows: rows.filter((row) => row.waitingOn === "partner") },
  ];

  return (
    <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm lg:p-5" data-testid="suivi-partenaires" aria-label="Suivi des partenaires">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-2xl">
          <h3 className="text-lg font-bold text-slate-950">Suivi des partenaires</h3>
          <p className="text-sm text-slate-600">Agences, employeurs et établissements dont un dossier est ouvert. Une ligne disparaît dès que le dossier avance.</p>
        </div>
        <Button type="button" size="sm" variant="outline" disabled={board.isFetching} onClick={() => void board.refetch()}>{board.isFetching ? "Actualisation…" : "Actualiser"}</Button>
      </div>
      {board.isLoading ? <p className="text-sm text-slate-600">Chargement…</p> : null}
      {board.error ? <p className="text-sm text-rose-700" role="alert">Suivi indisponible : {board.error.message}</p> : null}
      {board.data?.failedSources.length ? <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950" role="status">Liste incomplète, lecture impossible pour : {board.data.failedSources.join(", ")}.</p> : null}
      {board.data ? groups.map((group) => (
        <div key={group.id} data-testid={`suivi-${group.id}`}>
          <h4 className="border-b border-slate-200 pb-2 font-semibold text-slate-900">{group.title} <span className="font-normal text-slate-600">({group.rows.length})</span></h4>
          {group.rows.length ? <ul className="divide-y divide-slate-100">{group.rows.map((row) => <FollowUpRow key={row.key} row={row} onRelance={() => setRelance(row)} onAnswer={() => setAnswer(row)} />)}</ul> : <p className="py-3 text-sm text-slate-600">{group.empty}</p>}
        </div>
      )) : null}
      {board.data ? <Settings settings={board.data.settings} canManage={board.data.canManage} /> : null}
      <div>
        <Button type="button" size="sm" variant="ghost" aria-expanded={showLog} onClick={() => setShowLog((value) => !value)}>{showLog ? "Masquer le journal" : "Voir le journal des relances"}</Button>
        {showLog ? <Journal /> : null}
      </div>
      {relance ? <RelanceDialog row={relance} onClose={() => setRelance(null)} /> : null}
      {answer ? <AnswerDialog row={answer} onClose={() => setAnswer(null)} /> : null}
    </section>
  );
}

function FollowUpRow({ row, onRelance, onAnswer }: { row: Row; onRelance: () => void; onAnswer: () => void }) {
  const [, navigate] = useLocation();
  const show = () => {
    if (row.anchor === "university") return openAdminLink("/admin?tab=study-catalog", navigate);
    document.getElementById(row.anchor)?.scrollIntoView({ behavior: scrollBehavior(), block: "start" });
  };
  const partnerSide = isPartnerRelanceKind(row.kind);
  const state = row.stopped ? "Ne souhaite plus être relancé sur ce sujet."
    : row.paused && row.pausedUntil ? `En pause jusqu'au ${day(row.pausedUntil)}`
      : row.alert ? `À reprendre : ${row.alert}.`
        : partnerSide && row.autoBlocked ? BLOCK_LABELS[row.autoBlocked] ?? null : null;
  return (
    <li className={`flex flex-col gap-3 py-4 ${row.paused ? "opacity-75" : ""}`} data-testid="suivi-ligne">
      <div className="min-w-0 space-y-1 text-sm">
        <p className="break-words text-base font-semibold text-slate-950">{row.partnerName}{row.country ? <span className="font-normal text-slate-600">, {row.country}</span> : null}</p>
        <p className="text-slate-800">{row.label} <span className="text-slate-600">{waitingLabel(row.daysWaiting)}{row.reference ? ` · ${row.reference}` : ""}</span></p>
        <p className="text-slate-600">{row.detail}</p>
        <p className="break-words text-slate-600">{[row.contactName, row.contactEmail, row.contactPhone].filter(Boolean).join(" · ")}</p>
        {row.sent && row.lastSentAt ? <p className="text-slate-700">{row.sent} relance{row.sent > 1 ? "s" : ""}, la dernière le {day(row.lastSentAt)}</p> : null}
        {row.lastOutcome ? <p className="text-slate-700">{PARTNER_OUTCOME_LABELS[row.lastOutcome.outcome]} le {day(row.lastOutcome.at)}{row.lastOutcome.note ? ` : ${row.lastOutcome.note}` : ""}</p> : null}
        {state ? <p className={`font-semibold ${row.alert && !row.paused ? "text-amber-800" : "text-slate-700"}`}>{state}</p> : null}
      </div>
      <div className="flex shrink-0 flex-wrap gap-2">
        {partnerSide ? <Button type="button" size="sm" className="min-h-10" disabled={row.stopped} onClick={onRelance}>Relancer</Button> : <Button type="button" size="sm" className="min-h-10" onClick={show}>Traiter</Button>}
        <Button type="button" size="sm" variant="outline" className="min-h-10" onClick={onAnswer}>Noter un échange</Button>
        {row.whatsappHref ? <Button asChild size="sm" variant="outline" className="min-h-10"><a href={row.whatsappHref} target="_blank" rel="noopener noreferrer">WhatsApp</a></Button> : null}
        {partnerSide ? <Button type="button" size="sm" variant="ghost" className="min-h-10" onClick={show}>Voir le dossier</Button> : null}
      </div>
    </li>
  );
}

function RelanceDialog({ row, onClose }: { row: Row; onClose: () => void }) {
  const utils = trpc.useUtils();
  const [language, setLanguage] = useState<PartnerLanguage>(row.language);
  const [message, setMessage] = useState("");
  const [settled, setSettled] = useState("");
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(message.trim()), 500);
    return () => window.clearTimeout(timer);
  }, [message]);
  const preview = trpc.partnerRelance.preview.useQuery({ key: row.key, language, message: settled }, { retry: false, placeholderData: (previous) => previous });
  const send = trpc.partnerRelance.send.useMutation({
    onSuccess: (result) => { toast.success(`Relance envoyée à ${result.to}.`); onClose(); },
    onError: (error) => toast.error(error.message),
    onSettled: () => void utils.partnerRelance.invalidate(),
  });
  return (
    <Dialog open onOpenChange={(value) => { if (!value) onClose(); }}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Relancer {row.partnerName}</DialogTitle>
          <DialogDescription>{row.label}, {waitingLabel(row.daysWaiting)}. L'e-mail part à {row.contactEmail}.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 text-sm">
          <label className="block space-y-1"><span className="block font-semibold text-slate-900">Langue de l'e-mail</span>
            <select value={language} onChange={(event) => setLanguage(event.target.value as PartnerLanguage)} className={`${FIELD} h-11 sm:w-48`}><option value="fr">Français</option><option value="en">Anglais</option></select>
          </label>
          <label className="block space-y-1"><span className="font-semibold text-slate-900">Mot personnel (facultatif)</span>
            <textarea value={message} onChange={(event) => setMessage(event.target.value)} rows={3} maxLength={PARTNER_MESSAGE_MAX} className={FIELD} />
          </label>
          {preview.error ? <p className="text-rose-700" role="alert">{preview.error.message}</p> : null}
          {preview.data ? (
            <div className="space-y-2">
              <p className="break-words"><span className="font-semibold text-slate-900">Objet :</span> {preview.data.subject}</p>
              <iframe title="Aperçu de l'e-mail de relance" sandbox="" srcDoc={preview.data.html} className="h-80 w-full rounded-lg border border-slate-200 bg-white" />
            </div>
          ) : preview.isLoading ? <p className="text-slate-600">Préparation de l'aperçu…</p> : null}
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>Annuler</Button>
          <Button type="button" disabled={send.isPending || Boolean(preview.error) || !preview.data} onClick={() => send.mutate({ key: row.key, language, message: message.trim() })} data-testid="relance-envoyer">{send.isPending ? "Envoi…" : "Envoyer la relance"}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function AnswerDialog({ row, onClose }: { row: Row; onClose: () => void }) {
  const utils = trpc.useUtils();
  const [outcome, setOutcome] = useState<PartnerOutcome>("repondu");
  const [note, setNote] = useState("");
  const [pauseDays, setPauseDays] = useState<(typeof PARTNER_PAUSE_DAYS)[number]>(7);
  const save = trpc.partnerRelance.noteOutcome.useMutation({
    onSuccess: () => { toast.success("Échange noté."); onClose(); },
    onError: (error) => toast.error(error.message),
    onSettled: () => void utils.partnerRelance.invalidate(),
  });
  return (
    <Dialog open onOpenChange={(value) => { if (!value) onClose(); }}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Noter un échange avec {row.partnerName}</DialogTitle>
          <DialogDescription>{row.label}. Rien n'est envoyé au partenaire.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 text-sm">
          <fieldset className="space-y-1"><legend className="mb-1 font-semibold text-slate-900">Résultat</legend>
            {PARTNER_OUTCOMES.map((value) => <label key={value} className="flex min-h-10 items-center gap-2"><input type="radio" name="partner-outcome" checked={outcome === value} onChange={() => setOutcome(value)} />{PARTNER_OUTCOME_LABELS[value]}</label>)}
          </fieldset>
          <label className="block space-y-1"><span className="font-semibold text-slate-900">Note (facultatif)</span><textarea value={note} onChange={(event) => setNote(event.target.value)} rows={3} maxLength={400} className={FIELD} /></label>
          {outcome === "stop" ? <p className="text-slate-700">Plus aucune relance ne partira sur ce sujet.</p> : (
            <label className="block space-y-1"><span className="block font-semibold text-slate-900">Suspendre les relances et les alertes</span>
              <select value={pauseDays} onChange={(event) => setPauseDays(Number(event.target.value) as typeof pauseDays)} className={`${FIELD} h-11`}>{PARTNER_PAUSE_DAYS.map((value) => <option key={value} value={value}>{value ? `Pendant ${value} jours` : "Ne pas suspendre"}</option>)}</select>
            </label>
          )}
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>Annuler</Button>
          <Button type="button" disabled={save.isPending} onClick={() => save.mutate({ key: row.key, outcome, note: note.trim(), pauseDays })}>{save.isPending ? "Enregistrement…" : "Enregistrer"}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Settings({ settings, canManage }: { settings: PartnerRelanceSettings; canManage: boolean }) {
  const utils = trpc.useUtils();
  const [draft, setDraft] = useState<PartnerRelanceSettings>({ enabled: settings.enabled, kinds: { ...settings.kinds } });
  const save = trpc.partnerRelance.saveSettings.useMutation({
    onSuccess: (saved) => { toast.success(saved.enabled ? "Relances automatiques des partenaires activées." : "Relances automatiques des partenaires coupées."); void utils.partnerRelance.board.invalidate(); },
    onError: (error) => toast.error(error.message),
  });
  const changed = draft.enabled !== settings.enabled || PARTNER_RELANCE_KINDS.some((kind) => draft.kinds[kind] !== settings.kinds[kind]);
  return (
    <fieldset disabled={!canManage || save.isPending} className="space-y-3 rounded-xl border border-slate-200 p-3 text-sm" data-testid="suivi-reglages">
      <legend className="px-1 font-semibold text-slate-900">Relances automatiques</legend>
      <label className="flex min-h-10 items-center gap-2 font-semibold"><input type="checkbox" checked={draft.enabled} onChange={(event) => setDraft({ ...draft, enabled: event.target.checked })} />Relancer les partenaires automatiquement par e-mail</label>
      <div className="space-y-1">
        {PARTNER_RELANCE_KINDS.map((kind) => (
          <label key={kind} className="flex min-h-10 items-center gap-2"><input type="checkbox" checked={draft.kinds[kind]} disabled={!draft.enabled} onChange={(event) => setDraft({ ...draft, kinds: { ...draft.kinds, [kind]: event.target.checked } })} /><span>{PARTNER_ITEM_LABELS[kind]} : après {PARTNER_RELANCE_STEPS[kind].join(", ")} jours</span></label>
        ))}
      </div>
      <p className="text-slate-600">Aucun envoi le week-end ni pendant une pause. Les relances faites à la main comptent aussi. L'équipe reçoit une alerte quand un partenaire attend 3M ou ne répond plus.</p>
      {canManage ? <Button type="button" size="sm" disabled={!changed} onClick={() => save.mutate(draft)}>{save.isPending ? "Enregistrement…" : "Enregistrer"}</Button> : <p className="text-slate-600">Lecture seule : réglage réservé à la direction.</p>}
    </fieldset>
  );
}

const STATUS_LABELS: Record<string, string> = { sent: "envoyée", failed: "non partie", pending: "en cours" };

function Journal() {
  const journal = trpc.partnerRelance.journal.useQuery({});
  if (journal.isLoading) return <p className="py-3 text-sm text-slate-600">Chargement…</p>;
  if (journal.error) return <p className="py-3 text-sm text-rose-700" role="alert">Journal indisponible : {journal.error.message}</p>;
  if (!journal.data?.length) return <p className="py-3 text-sm text-slate-600">Aucune relance ni réponse notée pour le moment.</p>;
  return (
    <ul className="divide-y divide-slate-100 text-sm" data-testid="suivi-journal">
      {journal.data.map((entry) => (
        <li key={entry.id} className="py-2.5">
          <p className="break-words font-semibold text-slate-900">{entry.partnerName} <span className="font-normal text-slate-600">{dayTime(entry.createdAt)}</span></p>
          <p className="break-words text-slate-700">{PARTNER_ITEM_LABELS[entry.kind as PartnerItemKind] ?? entry.kind} : {entry.entry === "reponse" ? PARTNER_OUTCOME_LABELS[entry.outcome as PartnerOutcome] ?? "échange noté" : `relance ${STATUS_LABELS[entry.status] ?? entry.status}`}{entry.note ? `. ${entry.note}` : ""}{entry.actor ? ` (${entry.actor})` : ""}</p>
        </li>
      ))}
    </ul>
  );
}
