import { useMemo, useState } from "react";
import { Download, FileSignature, Loader2, RefreshCw, Send, XCircle } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { openBase64Pdf } from "@/lib/visaPartnerUi";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  CONVENTION_CANCEL_REASON_MIN,
  CONVENTION_KINDS,
  CONVENTION_KIND_LABELS,
  CONVENTION_NOUNS,
  CONVENTION_PLACEHOLDER,
  CONVENTION_SIGNING_VALIDITY_DAYS,
  CONVENTION_STATUSES,
  CONVENTION_STATUS_LABELS,
  type ConventionKind,
  type ConventionStatus,
} from "@shared/partnerConvention";

type Props = { sessionToken: string };

const SOURCE_LABELS: Record<ConventionKind, string> = { employer: "Organisation du portail recruteurs", university: "Demande de l'établissement", visa_contract: "Agence partenaire (assistance visa)", visa_protocol: "Agence partenaire (assistance visa)" };

const STATUS_TONE: Record<ConventionStatus, string> = {
  issued: "bg-sky-100 text-sky-900",
  partner_signed: "bg-violet-100 text-violet-900",
  active: "bg-emerald-100 text-emerald-900",
  cancelled: "bg-slate-200 text-slate-700",
};

type Form = { sourceId: number | null; partyName: string; partyCountry: string; contactName: string; contactRole: string; contactEmail: string; termMonths: string; noticeDays: string; financialTerms: string; text: string };
const EMPTY_FORM: Form = { sourceId: null, partyName: "", partyCountry: "", contactName: "", contactRole: "", contactEmail: "", termMonths: "12", noticeDays: "30", financialTerms: "", text: "" };

/** Lien personnel de signature, à transmettre par l'équipe quand l'e-mail n'est pas parti. */
function SigningLinkNotice({ link, emailSent, onClose }: { link: string; emailSent: boolean; onClose: () => void }) {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      toast.success("Lien copié");
    } catch {
      toast.error("Copie impossible : sélectionnez le lien à la main.");
    }
  };
  return (
    <div className={`mt-3 rounded-lg border p-3 text-sm ${emailSent ? "border-slate-200 bg-slate-50 text-slate-800" : "border-amber-300 bg-amber-50 text-amber-950"}`} role="status" data-testid="convention-signing-link">
      <p className="font-semibold">{emailSent ? "Lien de signature envoyé au signataire." : "L'e-mail n'est pas parti : transmettez ce lien personnel au signataire (WhatsApp ou e-mail)."}</p>
      <p className="mt-1 break-all font-mono text-xs">{link}</p>
      <div className="mt-2 flex gap-2">
        <Button type="button" size="sm" variant="outline" onClick={() => void copy()}>Copier le lien</Button>
        <Button type="button" size="sm" variant="ghost" onClick={onClose}>Masquer</Button>
      </div>
    </div>
  );
}

/** Préparation et envoi d'une convention : organisation, signataire, conditions, texte relu puis envoyé au signataire. */
function NewConvention({ sessionToken, onIssued }: Props & { onIssued: (issued: { link: string; emailSent: boolean }) => void }) {
  const [kind, setKind] = useState<ConventionKind>("employer");
  const [form, setForm] = useState<Form>(EMPTY_FORM);
  const sources = trpc.partnerConvention.adminSources.useQuery({ sessionToken, kind }, { retry: false, refetchOnWindowFocus: false });
  const draft = trpc.partnerConvention.adminDraft.useMutation({
    onSuccess: (result) => setForm((current) => ({ ...current, financialTerms: result.financialTerms, text: result.text })),
    onError: (error) => toast.error("Modèle indisponible", { description: error.message }),
  });
  const issue = trpc.partnerConvention.adminIssue.useMutation({
    onSuccess: (result) => {
      toast.success(`Document ${result.reference} envoyé`, { description: result.emailSent ? "Le lien de signature a été envoyé au signataire." : "Enregistrée, mais l'e-mail n'est pas parti : renvoyez le lien depuis la liste." });
      setForm(EMPTY_FORM);
      onIssued({ link: result.link, emailSent: result.emailSent });
    },
    onError: (error) => toast.error("Document non envoyé", { description: error.message }),
  });
  const preview = trpc.partnerConvention.adminPreviewPdf.useMutation({ onSuccess: (result) => openBase64Pdf(result.base64, result.fileName), onError: (error) => toast.error("Aperçu impossible", { description: error.message }) });
  const noun = CONVENTION_NOUNS[kind];
  const visa = kind === "visa_contract" || kind === "visa_protocol";
  const set = (patch: Partial<Form>) => setForm((current) => ({ ...current, ...patch }));
  const pick = (value: string) => {
    const source = sources.data?.find((item) => String(item.sourceId) === value);
    if (!source) return set({ ...EMPTY_FORM });
    set({ sourceId: source.sourceId, partyName: source.partyName, partyCountry: source.partyCountry ?? "", contactName: source.contactName, contactRole: source.contactRole ?? "", contactEmail: source.contactEmail, text: "" });
  };
  const prepare = () => draft.mutate({ sessionToken, kind, sourceId: form.sourceId, partyName: form.partyName, partyCountry: form.partyCountry || null, contactName: form.contactName, contactRole: form.contactRole || null, contactEmail: form.contactEmail, termMonths: Number(form.termMonths) || 12, noticeDays: Number(form.noticeDays) || 0, financialTerms: form.financialTerms || null });
  const hasPlaceholder = form.text.toLowerCase().includes(CONVENTION_PLACEHOLDER);
  const selected = sources.data?.find((item) => item.sourceId === form.sourceId);

  return (
    <div className="mt-4 space-y-3 rounded-xl border border-blue-200 bg-blue-50 p-4" data-testid="convention-new">
      <h3 className="text-base font-black text-slate-950">Nouveau document à signer</h3>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <Label htmlFor="convention-kind">Document</Label>
          <select id="convention-kind" value={kind} onChange={(event) => { setKind(event.target.value as ConventionKind); setForm(EMPTY_FORM); }} className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm">
            {CONVENTION_KINDS.map((value) => <option key={value} value={value}>{CONVENTION_KIND_LABELS[value]}</option>)}
          </select>
        </div>
        <div>
          <Label htmlFor="convention-source">{SOURCE_LABELS[kind]}</Label>
          <select id="convention-source" value={form.sourceId ?? ""} onChange={(event) => pick(event.target.value)} className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm" data-testid="convention-source">
            <option value="">{sources.isLoading ? "Chargement…" : "Choisir…"}</option>
            {(sources.data ?? []).map((source) => <option key={source.sourceId} value={source.sourceId}>{source.partyName} ({source.partyCountry ?? "—"}){source.openConvention ? ` — ${source.openConvention.statusLabel}` : ""}</option>)}
          </select>
        </div>
      </div>
      {selected?.openConvention ? <p className="rounded-md border border-amber-200 bg-amber-50 p-2 text-sm text-amber-950" role="alert">Un document du même type est déjà ouvert pour cette organisation ({selected.openConvention.reference}, {selected.openConvention.statusLabel}). Annulez-la avant d'en envoyer une nouvelle.</p> : null}
      {visa ? <p className="rounded-md border border-amber-200 bg-amber-50 p-2 text-sm text-amber-950">{kind === "visa_contract" ? "Contrat complet : prestations, prix de votre grille validée, délais, facturation et protection des données. " : "Protocole d'accord : le cadre de la collaboration, à signer avant le contrat. Il ne fixe aucun prix. "}Texte proposé par 3M, à faire relire par votre conseil juridique avant la première signature.</p> : null}
      <div className="grid gap-3 sm:grid-cols-3">
        <div><Label htmlFor="convention-party">Organisation</Label><Input id="convention-party" value={form.partyName} onChange={(event) => set({ partyName: event.target.value })} maxLength={255} /></div>
        <div><Label htmlFor="convention-country">Pays</Label><Input id="convention-country" value={form.partyCountry} onChange={(event) => set({ partyCountry: event.target.value })} maxLength={120} /></div>
        <div><Label htmlFor="convention-email">E-mail du signataire</Label><Input id="convention-email" type="email" value={form.contactEmail} onChange={(event) => set({ contactEmail: event.target.value })} maxLength={320} /></div>
        <div><Label htmlFor="convention-contact">Signataire (nom complet)</Label><Input id="convention-contact" value={form.contactName} onChange={(event) => set({ contactName: event.target.value })} maxLength={255} /></div>
        <div><Label htmlFor="convention-role">Fonction du signataire</Label><Input id="convention-role" value={form.contactRole} onChange={(event) => set({ contactRole: event.target.value })} maxLength={160} /></div>
        <div className="grid grid-cols-2 gap-2">
          <div><Label htmlFor="convention-term">Durée (mois)</Label><Input id="convention-term" inputMode="numeric" value={form.termMonths} onChange={(event) => set({ termMonths: event.target.value.replace(/\D/g, "") })} /></div>
          <div><Label htmlFor="convention-notice">Préavis (jours)</Label><Input id="convention-notice" inputMode="numeric" value={form.noticeDays} onChange={(event) => set({ noticeDays: event.target.value.replace(/\D/g, "") })} /></div>
        </div>
      </div>
      <div>
        <Label htmlFor="convention-financial">{visa ? "Conditions financières" : "Conditions financières (article 4)"}</Label>
        <Textarea id="convention-financial" rows={3} value={form.financialTerms} onChange={(event) => set({ financialTerms: event.target.value })} placeholder="Laissez vide pour partir de la proposition du modèle, puis complétez les mentions « [à préciser] »." maxLength={4000} />
      </div>
      <Button type="button" variant="outline" className="gap-1" disabled={draft.isPending || form.partyName.trim().length < 2} onClick={prepare} data-testid="convention-prepare">
        {draft.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <RefreshCw className="h-4 w-4" aria-hidden="true" />}{form.text ? "Régénérer le texte depuis le modèle" : "Préparer le texte"}
      </Button>
      {form.text ? (
        <div>
          <Label htmlFor="convention-text">Texte {noun.feminine ? "de la convention" : `du ${noun.the.replace(/^le /, "")}`} (relisez et modifiez si besoin avant l'envoi)</Label>
          <Textarea id="convention-text" rows={16} value={form.text} onChange={(event) => set({ text: event.target.value })} className="font-mono text-xs" data-testid="convention-text" />
          {hasPlaceholder ? <p className="mt-1 text-sm font-semibold text-rose-800" role="alert">Le texte contient encore « [à préciser] » : complétez ces mentions (conditions financières notamment) avant l'envoi.</p> : null}
          <p className="mt-1 text-xs text-slate-600">La référence est insérée à l'envoi. Le texte envoyé est figé (empreinte SHA-256) : toute modification ultérieure demande un nouveau document.</p>
          <Button type="button" className="mt-2 gap-1" disabled={issue.isPending || hasPlaceholder || Boolean(selected?.openConvention)} data-testid="convention-issue"
            onClick={() => { if (window.confirm(`Envoyer ${noun.the} à ${form.contactEmail} pour signature ?`)) issue.mutate({ sessionToken, kind, sourceId: form.sourceId, partyName: form.partyName, partyCountry: form.partyCountry || null, contactName: form.contactName, contactRole: form.contactRole || null, contactEmail: form.contactEmail, termMonths: Number(form.termMonths), noticeDays: Number(form.noticeDays), text: form.text }); }}>
            {issue.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Send className="h-4 w-4" aria-hidden="true" />}Envoyer pour signature
          </Button>
          <Button type="button" variant="outline" className="ml-2 mt-2 gap-1" disabled={preview.isPending || form.text.trim().length < 100} onClick={() => preview.mutate({ sessionToken, kind, partyName: form.partyName, text: form.text })} data-testid="convention-preview">{preview.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Download className="h-4 w-4" aria-hidden="true" />}Aperçu PDF</Button>
        </div>
      ) : null}
    </div>
  );
}

/** Détail d'une convention : texte, journal, contresignature, annulation, renvoi du lien, exemplaire signé. */
function ConventionDetail({ sessionToken, id, onChanged }: Props & { id: number; onChanged: () => void }) {
  const detail = trpc.partnerConvention.adminGet.useQuery({ sessionToken, id }, { retry: false, refetchOnWindowFocus: false });
  const utils = trpc.useUtils();
  const [reason, setReason] = useState("");
  const done = (message: string) => () => { toast.success(message); void detail.refetch(); onChanged(); };
  const fail = (title: string) => (error: { message: string }) => toast.error(title, { description: error.message });
  const [resentLink, setResentLink] = useState<{ link: string; emailSent: boolean } | null>(null);
  const countersign = trpc.partnerConvention.adminCountersign.useMutation({
    onSuccess: (result) => {
      if (result.emailSent) toast.success("Contresigné : le document est en vigueur");
      else toast.warning("Contresigné : le document est en vigueur", { description: "L'e-mail avec l'exemplaire final n'est pas parti : téléchargez le PDF et transmettez-le au partenaire." });
      void detail.refetch(); onChanged();
    },
    onError: fail("Contresignature impossible"),
  });
  const cancel = trpc.partnerConvention.adminCancel.useMutation({ onSuccess: done("Document annulé"), onError: fail("Annulation impossible") });
  const resend = trpc.partnerConvention.adminResendLink.useMutation({
    onSuccess: (result) => {
      setResentLink({ link: result.link, emailSent: result.emailSent });
      if (result.emailSent) toast.success("Nouveau lien envoyé");
      else toast.warning("Nouveau lien créé, mais l'e-mail n'est pas parti", { description: "Copiez le lien affiché et transmettez-le au signataire." });
      void detail.refetch(); onChanged();
    },
    onError: fail("Envoi impossible"),
  });
  const openPdf = async () => {
    try {
      const result = await utils.partnerConvention.adminPdfUrl.fetch({ sessionToken, id });
      window.open(result.url, "_blank", "noopener,noreferrer");
    } catch (error) {
      toast.error("Exemplaire indisponible", { description: error instanceof Error ? error.message : undefined });
    }
  };
  const data = detail.data;
  if (detail.isLoading) return <p className="p-3 text-sm text-slate-600">Chargement…</p>;
  if (!data) return <p className="p-3 text-sm text-rose-800" role="alert">{detail.error?.message ?? "Document introuvable."}</p>;
  const busy = countersign.isPending || cancel.isPending || resend.isPending;
  return (
    <div className="space-y-3 border-t border-slate-200 bg-slate-50 p-3 text-sm" data-testid="convention-detail">
      <p className="text-slate-700">Signataire : {data.contactName}{data.contactRole ? `, ${data.contactRole}` : ""} · {data.contactEmail} · durée {data.termMonths} mois · préavis {data.noticeDays} jours · émise par {data.issuedBy}</p>
      {data.partnerSignedAt ? <p className="text-slate-700">Signée par {data.partnerSignatureName} le {new Date(data.partnerSignedAt).toLocaleString("fr-FR", { timeZone: "Africa/Douala" })}{data.countersignedAt ? ` · contresignée par ${data.countersignedBy} le ${new Date(data.countersignedAt).toLocaleString("fr-FR", { timeZone: "Africa/Douala" })}` : ""}</p> : null}
      {data.cancelReason ? <p className="text-slate-700">Motif d'annulation : {data.cancelReason}</p> : null}
      <div className="flex flex-wrap gap-2">
        {data.status === "partner_signed" ? <Button type="button" size="sm" className="gap-1" disabled={busy} data-testid="convention-countersign" onClick={() => { if (window.confirm("Contresigner au nom de 3M ? Le document entrera en vigueur et l'exemplaire final sera envoyé au partenaire.")) countersign.mutate({ sessionToken, id }); }}><FileSignature className="h-4 w-4" aria-hidden="true" />Contresigner</Button> : null}
        {data.status === "issued" ? <Button type="button" size="sm" variant="outline" className="gap-1" disabled={busy} onClick={() => resend.mutate({ sessionToken, id })}><Send className="h-4 w-4" aria-hidden="true" />Renvoyer le lien</Button> : null}
        {data.hasPdf ? <Button type="button" size="sm" variant="outline" className="gap-1" onClick={() => void openPdf()}><Download className="h-4 w-4" aria-hidden="true" />Exemplaire signé (PDF)</Button> : null}
      </div>
      {resentLink && data.status === "issued" ? <SigningLinkNotice link={resentLink.link} emailSent={resentLink.emailSent} onClose={() => setResentLink(null)} /> : null}
      {data.status === "issued" || data.status === "partner_signed" ? (
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-64 flex-1"><Label htmlFor={`convention-cancel-${id}`}>Motif d'annulation</Label><Input id={`convention-cancel-${id}`} value={reason} onChange={(event) => setReason(event.target.value)} maxLength={500} /></div>
          <Button type="button" size="sm" variant="outline" className="gap-1 text-rose-800" disabled={busy || reason.trim().length < CONVENTION_CANCEL_REASON_MIN} onClick={() => cancel.mutate({ sessionToken, id, reason: reason.trim() })}><XCircle className="h-4 w-4" aria-hidden="true" />Annuler ce document</Button>
        </div>
      ) : null}
      <details><summary className="cursor-pointer font-semibold text-slate-800">Texte envoyé (empreinte {data.fingerprint.slice(0, 12)}…)</summary><pre className="mt-2 max-h-80 overflow-y-auto whitespace-pre-wrap rounded border border-slate-200 bg-white p-3 text-xs">{data.text}</pre></details>
      <details><summary className="cursor-pointer font-semibold text-slate-800">Journal ({data.events.length})</summary>
        <ul className="mt-2 space-y-1 text-xs text-slate-700">{data.events.map((event) => <li key={`${event.kind}-${event.createdAt}`}>{new Date(event.createdAt).toLocaleString("fr-FR", { timeZone: "Africa/Douala" })} — {event.summary}{event.actor ? ` (${event.actor})` : ""}</li>)}</ul>
      </details>
    </div>
  );
}

/** Documents signés avec les partenaires : conventions employeurs et établissements, contrat et protocole d'accord des agences « assistance visa ». */
export function AdminPartnerConventions({ sessionToken }: Props) {
  const [status, setStatus] = useState<ConventionStatus | "">("");
  const [open, setOpen] = useState<number | null>(null);
  const [creating, setCreating] = useState(false);
  const [issuedLink, setIssuedLink] = useState<{ link: string; emailSent: boolean } | null>(null);
  const utils = trpc.useUtils();
  const list = trpc.partnerConvention.adminList.useQuery({ sessionToken, status: status || undefined }, { retry: false, refetchOnWindowFocus: false });
  const rows = useMemo(() => list.data ?? [], [list.data]);
  const refresh = () => { void utils.partnerConvention.adminList.invalidate(); void utils.partnerConvention.adminSources.invalidate(); };
  const toCountersign = rows.filter((row) => row.status === "partner_signed").length;

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" aria-labelledby="admin-conventions-title" data-testid="admin-partner-conventions">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="admin-conventions-title" className="text-xl font-black text-slate-950">Conventions, contrats et protocoles des partenaires</h2>
          <p className="mt-1 max-w-3xl text-sm text-slate-600">Texte préparé à partir du modèle et relu par 3M, signature en ligne par le partenaire (lien personnel de {CONVENTION_SIGNING_VALIDITY_DAYS} jours), puis contresignature de 3M. Les mandats des candidats (protocoles N°01 et N°02) et les protocoles des apporteurs d'affaires restent dans leurs écrans habituels.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {toCountersign > 0 ? <span className="rounded-full bg-violet-100 px-3 py-1 text-xs font-bold text-violet-900">À contresigner : {toCountersign}</span> : null}
          <Button type="button" size="sm" onClick={() => setCreating((value) => !value)} data-testid="convention-toggle-new">{creating ? "Fermer" : "Nouveau document"}</Button>
        </div>
      </div>
      {creating ? <NewConvention sessionToken={sessionToken} onIssued={(issued) => { setCreating(false); setIssuedLink(issued); refresh(); }} /> : null}
      {issuedLink ? <SigningLinkNotice link={issuedLink.link} emailSent={issuedLink.emailSent} onClose={() => setIssuedLink(null)} /> : null}
      <div className="mt-4 flex items-center gap-2">
        <Label htmlFor="convention-status-filter" className="text-sm">Statut</Label>
        <select id="convention-status-filter" value={status} onChange={(event) => setStatus(event.target.value as ConventionStatus | "")} className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm">
          <option value="">Tous</option>
          {CONVENTION_STATUSES.map((value) => <option key={value} value={value}>{CONVENTION_STATUS_LABELS[value]}</option>)}
        </select>
      </div>
      {list.isError ? <p className="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-900" role="alert">{list.error.message}</p> : null}
      {rows.length === 0 && !list.isLoading ? <p className="mt-3 text-sm text-slate-600">Aucun document pour le moment.</p> : null}
      <ul className="mt-3 divide-y divide-slate-200 rounded-xl border border-slate-200">
        {rows.map((row) => (
          <li key={row.id}>
            <button type="button" className="flex w-full flex-wrap items-center justify-between gap-2 p-3 text-left hover:bg-slate-50" onClick={() => setOpen(open === row.id ? null : row.id)} aria-expanded={open === row.id}>
              <span><span className="font-bold text-slate-900">{row.reference}</span> · {row.partyName} <span className="text-xs text-slate-600">({row.kindLabel})</span></span>
              <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS_TONE[row.status as ConventionStatus] ?? ""}`}>{row.statusLabel}{row.status === "issued" && row.signingState === "expired" ? " — lien expiré" : ""}</span>
            </button>
            {open === row.id ? <ConventionDetail sessionToken={sessionToken} id={row.id} onChanged={refresh} /> : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
