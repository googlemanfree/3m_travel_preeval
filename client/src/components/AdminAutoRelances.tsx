import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { trpc } from "@/lib/trpc";
import {
  RELANCE_CHANNEL_LABELS, RELANCE_CHANNELS, RELANCE_KIND_LABELS, RELANCE_KINDS, RELANCE_LIMITS, RELANCE_SKIP_LABELS, UNREAD_MESSAGE_AFTER_DAYS,
  type RelanceKind, type RelanceSettings, type RelanceSkipReason,
} from "@shared/autoRelance";

const STATUS_LABELS: Record<string, string> = { sent: "Envoyée", skipped: "Non envoyée", failed: "Échec" };
const STATUS_TONES: Record<string, string> = { sent: "border-emerald-200 bg-emerald-50 text-emerald-800", skipped: "border-slate-200 bg-slate-50 text-slate-700", failed: "border-rose-200 bg-rose-50 text-rose-800" };
const formatDate = (iso: string) => (iso ? new Date(iso).toLocaleString("fr-FR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Douala" }) : "");

/** Relances automatiques des candidats inactifs : réglages (direction) et journal des relances (toute l'équipe). */
export default function AdminAutoRelances() {
  const utils = trpc.useUtils();
  const settingsQuery = trpc.autoRelance.settings.useQuery();
  const save = trpc.autoRelance.saveSettings.useMutation();
  const [draft, setDraft] = useState<RelanceSettings | null>(null);
  const [days, setDays] = useState(30);
  const [kind, setKind] = useState<RelanceKind | "">("");
  const [status, setStatus] = useState<"" | "sent" | "skipped" | "failed">("");
  const [email, setEmail] = useState("");
  const journal = trpc.autoRelance.journal.useQuery({ days, kind: kind || undefined, status: status || undefined, email: email.trim() || undefined }, { placeholderData: (previous) => previous });

  useEffect(() => {
    if (settingsQuery.data && !draft) {
      const { enabled, kinds, channels, maxPerWeek, documentScheduleDays, minDaysBetween } = settingsQuery.data.settings;
      setDraft({ enabled, kinds: { ...kinds }, channels: { ...channels }, maxPerWeek, documentScheduleDays: [...documentScheduleDays], minDaysBetween });
    }
  }, [settingsQuery.data, draft]);

  const canManage = Boolean(settingsQuery.data?.canManage);
  const onSave = async () => {
    if (!draft) return;
    try {
      await save.mutateAsync(draft);
      await utils.autoRelance.settings.invalidate();
      toast.success(draft.enabled ? "Réglages des relances enregistrés." : "Relances automatiques coupées.");
    } catch (error) {
      toast.error((error as Error)?.message || "Réglages non enregistrés.");
    }
  };
  const summary = journal.data?.summary;

  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm lg:p-5" data-testid="relances-automatiques" aria-label="Relances automatiques">
      <div>
        <h3 className="text-lg font-bold text-slate-950">Relances automatiques des candidats inactifs</h3>
        <p className="text-sm text-slate-600">
          Une relance ne part que pour une pièce manquante, un solde dont l'échéance est fixée, un rendez-vous réservé ou, si vous cochez ce type, un message de l'équipe resté non lu. Le refus WhatsApp du candidat, ses e-mails coupés et ses heures de silence passent toujours avant ces réglages.
        </p>
      </div>

      {settingsQuery.isLoading ? <p className="text-sm text-slate-500">Chargement…</p> : null}
      {settingsQuery.error ? <p className="text-sm text-rose-700" role="alert">Réglages indisponibles : {settingsQuery.error.message}</p> : null}
      {draft ? (
        <fieldset className="space-y-3 rounded-xl border border-slate-100 p-3 text-sm" disabled={!canManage || save.isPending} data-testid="relances-reglages">
          <legend className="px-1 font-semibold text-slate-900">Réglages</legend>
          <label className="flex items-center gap-2 font-semibold">
            <input type="checkbox" checked={draft.enabled} onChange={(event) => setDraft({ ...draft, enabled: event.target.checked })} data-testid="relances-interrupteur" />
            Relances automatiques actives
          </label>
          <div className="flex flex-wrap gap-4">
            <span className="text-slate-600">Types :</span>
            {RELANCE_KINDS.map((value) => (
              <label key={value} className="flex items-center gap-1.5">
                <input type="checkbox" checked={draft.kinds[value]} onChange={(event) => setDraft({ ...draft, kinds: { ...draft.kinds, [value]: event.target.checked } })} />
                {RELANCE_KIND_LABELS[value]}
              </label>
            ))}
          </div>
          <div className="flex flex-wrap gap-4">
            <span className="text-slate-600">Canaux :</span>
            {RELANCE_CHANNELS.map((value) => (
              <label key={value} className="flex items-center gap-1.5">
                <input type="checkbox" checked={draft.channels[value]} onChange={(event) => setDraft({ ...draft, channels: { ...draft.channels, [value]: event.target.checked } })} />
                {RELANCE_CHANNEL_LABELS[value]}
              </label>
            ))}
            {settingsQuery.data && !settingsQuery.data.whatsappConfigured ? <Badge className="border-amber-200 bg-amber-50 text-amber-900">WhatsApp (Twilio) non configuré : seuls les e-mails partent</Badge> : null}
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-2">
              Au plus
              <input type="number" className="h-8 w-16 rounded-md border border-slate-300 px-2" min={RELANCE_LIMITS.maxPerWeek.min} max={RELANCE_LIMITS.maxPerWeek.max} value={draft.maxPerWeek} onChange={(event) => setDraft({ ...draft, maxPerWeek: Number(event.target.value) })} aria-label="Relances au plus par candidat sur 7 jours" />
              relance(s) par candidat sur 7 jours
            </label>
            <label className="flex items-center gap-2">
              Pièces manquantes : après
              <input type="text" inputMode="numeric" className="h-8 w-28 rounded-md border border-slate-300 px-2" value={draft.documentScheduleDays.join(", ")} onChange={(event) => setDraft({ ...draft, documentScheduleDays: event.target.value.split(/[^0-9]+/).filter(Boolean).map(Number).slice(0, RELANCE_LIMITS.scheduleLength) })} aria-label="Jours d'inactivité avant chaque relance de pièces" />
              jours d'inactivité
            </label>
            <label className="flex items-center gap-2">
              écart minimal
              <input type="number" className="h-8 w-16 rounded-md border border-slate-300 px-2" min={RELANCE_LIMITS.minDaysBetween.min} max={RELANCE_LIMITS.minDaysBetween.max} value={draft.minDaysBetween} onChange={(event) => setDraft({ ...draft, minDaysBetween: Number(event.target.value) })} aria-label="Écart minimal entre deux relances de pièces, en jours" />
              jours
            </label>
          </div>
          <p className="text-xs text-slate-500">Le solde suit son calendrier (J-3, jour J, J+7, J+14 autour de l'échéance saisie) et le rendez-vous est rappelé la veille, une seule fois, sans compter dans le plafond. Un message non lu n'est rappelé qu'une fois, après {UNREAD_MESSAGE_AFTER_DAYS} jours.</p>
          {canManage ? (
            <Button type="button" size="sm" onClick={() => void onSave()} disabled={save.isPending || draft.documentScheduleDays.length === 0} data-testid="relances-enregistrer">{save.isPending ? "Enregistrement…" : "Enregistrer"}</Button>
          ) : (
            <p className="text-xs text-slate-500">Lecture seule : réglage réservé à la direction.</p>
          )}
          {settingsQuery.data?.settings.updatedBy ? <p className="text-xs text-slate-500">Dernière modification : {settingsQuery.data.settings.updatedBy}{settingsQuery.data.settings.updatedAt ? `, ${formatDate(settingsQuery.data.settings.updatedAt)}` : ""}</p> : null}
        </fieldset>
      ) : null}

      <div className="space-y-3" data-testid="relances-journal">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <h4 className="font-semibold text-slate-900">Journal des relances</h4>
          <div className="flex flex-wrap gap-2 text-sm">
            <select aria-label="Période du journal" className="h-9 rounded-md border border-slate-300 bg-white px-2" value={days} onChange={(event) => setDays(Number(event.target.value))}>
              <option value={7}>7 jours</option><option value={30}>30 jours</option><option value={90}>90 jours</option>
            </select>
            <select aria-label="Type de relance" className="h-9 rounded-md border border-slate-300 bg-white px-2" value={kind} onChange={(event) => setKind(event.target.value as RelanceKind | "")}>
              <option value="">Tous les types</option>
              {RELANCE_KINDS.map((value) => <option key={value} value={value}>{RELANCE_KIND_LABELS[value]}</option>)}
            </select>
            <select aria-label="Statut" className="h-9 rounded-md border border-slate-300 bg-white px-2" value={status} onChange={(event) => setStatus(event.target.value as typeof status)}>
              <option value="">Tous les statuts</option><option value="sent">Envoyées</option><option value="skipped">Non envoyées</option><option value="failed">Échecs</option>
            </select>
            <input type="search" aria-label="Adresse e-mail du candidat" placeholder="E-mail du candidat" className="h-9 w-52 rounded-md border border-slate-300 px-2" value={email} onChange={(event) => setEmail(event.target.value)} />
          </div>
        </div>
        {summary ? (
          <div className="flex flex-wrap gap-2 text-xs" data-testid="relances-resume">
            {RELANCE_KINDS.map((value) => (
              <Badge key={value} className="border-slate-200 bg-slate-50 text-slate-800">{RELANCE_KIND_LABELS[value]} : {summary.sent[value].email} e-mail(s), {summary.sent[value].whatsapp} WhatsApp</Badge>
            ))}
            <Badge className="border-slate-200 bg-white text-slate-700">{summary.skipped} non envoyée(s)</Badge>
            {summary.failed ? <Badge className="border-rose-200 bg-rose-50 text-rose-800">{summary.failed} échec(s)</Badge> : null}
          </div>
        ) : null}
        {journal.error ? <p className="text-sm text-rose-700" role="alert">Journal indisponible : {journal.error.message}</p> : null}
        {journal.data && journal.data.entries.length === 0 ? <p className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-600">Aucune relance sur cette période avec ces filtres.</p> : null}
        {journal.data && journal.data.entries.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs uppercase text-slate-500"><tr><th className="py-1 pr-3">Date</th><th className="py-1 pr-3">Candidat</th><th className="py-1 pr-3">Type</th><th className="py-1 pr-3">Canal</th><th className="py-1 pr-3">Statut</th><th className="py-1">Détail</th></tr></thead>
              <tbody>
                {journal.data.entries.map((entry) => (
                  <tr key={entry.id} className="border-t border-slate-100 align-top">
                    <td className="py-1.5 pr-3 whitespace-nowrap">{formatDate(entry.createdAt)}</td>
                    <td className="py-1.5 pr-3 break-all">{entry.email}</td>
                    <td className="py-1.5 pr-3">{RELANCE_KIND_LABELS[entry.kind as RelanceKind] ?? entry.kind}</td>
                    <td className="py-1.5 pr-3">{entry.channel === "whatsapp" ? "WhatsApp" : "E-mail"}</td>
                    <td className="py-1.5 pr-3"><Badge className={STATUS_TONES[entry.status] ?? ""}>{STATUS_LABELS[entry.status] ?? entry.status}</Badge></td>
                    <td className="py-1.5 text-slate-700">{entry.reason ? RELANCE_SKIP_LABELS[entry.reason as RelanceSkipReason] ?? entry.reason : entry.detail ?? ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </div>
    </section>
  );
}
