import { useState } from "react";
import { Copy, Download, FileText, Loader2 } from "lucide-react";
import type { inferRouterOutputs } from "@trpc/server";
import { toast } from "sonner";
import type { AppRouter } from "../../../server/routers";
import { trpc } from "@/lib/trpc";
import { DOSSIER_TONE, INVOICE_TONE, openBase64Pdf, openSignedUrl, readVisaFile, VISA_FILE_ACCEPT } from "@/lib/visaPartnerUi";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { formatXaf } from "@shared/openingFee";
import {
  formatPercent, PAYMENT_METHODS, VISA_DOSSIER_TRANSITIONS, VISA_SERVICE_LABELS, VISA_SERVICES,
  type InvoicePaymentMethod, type VisaDossierStatus, type VisaRateGrid, type VisaRateOverrides, type VisaService,
} from "@shared/visaPartners";

type Overview = inferRouterOutputs<AppRouter>["visaPartners"]["adminOverview"];
type Partner = Overview["partners"][number];
type Dossier = Overview["dossiers"][number];
type Invoice = Overview["invoices"][number];
type Shared = { sessionToken: string; data: Overview; refresh: () => void };

const FIELD = "mt-1 min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm";
const day = (value: string | Date | null | undefined) => (value ? new Date(value).toLocaleDateString("fr-FR", { timeZone: "Africa/Douala" }) : "");
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Douala" }).format(new Date());
const failed = (title: string) => (error: unknown) => { toast.error(title, { description: error instanceof Error ? error.message : undefined }); };
const digits = (value: string) => value.replace(/\D/g, "");
/** « 19,25 » → 1925 points de base ; vide ou illisible → null. */
const toBps = (value: string): number | null => { const parsed = Number(value.trim().replace(",", ".")); return value.trim() && Number.isFinite(parsed) ? Math.round(parsed * 100) : null; };
const fromBps = (value: number) => String(value / 100).replace(".", ",");
const ACTIONS: Partial<Record<VisaDossierStatus, string>> = { in_progress: "Prendre en charge", needs_info: "Demander un complément", delivered: "Marquer traité et remis", closed: "Clôturer", declined: "Refuser le dossier" };

// ───────────────────────────── Dossiers ─────────────────────────────

function DossierPanel({ sessionToken, dossier, partner, rateReady, refresh }: { sessionToken: string; dossier: Dossier; partner?: Partner; rateReady: boolean; refresh: () => void }) {
  const [note, setNote] = useState("");
  const [price, setPrice] = useState(String(dossier.proposedPriceXaf));
  const [fixing, setFixing] = useState<{ id: number; comment: string } | null>(null);
  const [uploading, setUploading] = useState(false);
  const utils = trpc.useUtils();
  const events = trpc.visaPartners.adminDossierEvents.useQuery({ sessionToken, dossierId: dossier.id }, { retry: false, refetchOnWindowFocus: false });
  const done = () => { refresh(); void events.refetch(); };
  const move = trpc.visaPartners.adminSetDossierStatus.useMutation({
    onSuccess: (result) => { setNote(""); if (result.emailSent === false) toast.warning("Dossier mis à jour, mais l'e-mail au partenaire n'est pas parti"); else toast.success(result.emailSent ? "Dossier mis à jour, partenaire prévenu" : "Dossier clôturé"); done(); },
    onError: (error) => { failed("Mise à jour impossible")(error); refresh(); },
  });
  const review = trpc.visaPartners.adminReviewDocument.useMutation({ onSuccess: () => { setFixing(null); done(); }, onError: failed("Contrôle non enregistré") });
  const deliver = trpc.visaPartners.adminUploadDeliverable.useMutation();
  const openDocument = (documentId: number) => { void openSignedUrl(() => utils.visaPartners.adminDocumentUrl.fetch({ sessionToken, documentId })).catch(failed("Pièce indisponible")); };
  const upload = async (files: FileList | null) => {
    if (!files?.length) return;
    setUploading(true);
    try {
      for (const file of Array.from(files)) await deliver.mutateAsync({ sessionToken, dossierId: dossier.id, file: { documentType: "other", ...(await readVisaFile(file)) } });
      toast.success("Document remis au partenaire");
    } catch (error) { failed("Document non envoyé")(error); } finally { setUploading(false); done(); }
  };
  const unpriced = dossier.priceXaf === null;
  const received = dossier.documents.filter((item) => item.direction === "from_partner");
  const delivered = dossier.documents.filter((item) => item.direction === "to_partner");
  const canDeliver = ["in_progress", "needs_info", "delivered"].includes(dossier.status);
  return (
    <div className="space-y-4 bg-slate-50 p-4 text-sm text-slate-800" data-testid="visa-admin-dossier">
      <p>{partner?.name}, contact {partner?.contactName} ({partner?.email}{partner?.phone ? `, ${partner.phone}` : ""}){dossier.nationality ? `. Nationalité : ${dossier.nationality}` : ""}{dossier.travelDate ? `. Départ souhaité le ${day(dossier.travelDate)}` : ""}</p>
      {dossier.instructions ? <p className="whitespace-pre-wrap"><strong>Consignes du partenaire :</strong> {dossier.instructions}</p> : null}
      {dossier.partnerReply ? <p className="whitespace-pre-wrap"><strong>Dernière réponse du partenaire :</strong> {dossier.partnerReply}</p> : null}
      {dossier.noteToPartner ? <p className="whitespace-pre-wrap"><strong>Dernier message de 3M :</strong> {dossier.noteToPartner}</p> : null}
      <div>
        <h4 className="font-bold text-slate-950">Pièces reçues ({received.length})</h4>
        {dossier.missing.length > 0 ? <p className="mt-1 text-amber-900">Repère, à compléter selon le pays : {dossier.missing.join(", ")}</p> : null}
        <ul className="mt-2 space-y-2">{received.map((item) => (
          <li key={item.id} className="rounded-lg border border-slate-200 bg-white p-2">
            <div className="flex flex-wrap items-center gap-2"><button type="button" className="min-h-10 min-w-0 flex-1 break-all text-left font-semibold text-blue-900 underline" onClick={() => openDocument(item.id)}>{item.typeLabel} ({item.fileName})</button><span className="text-xs">{item.statusLabel}</span>
              {item.status !== "accepted" ? <Button type="button" size="sm" variant="outline" disabled={review.isPending} onClick={() => review.mutate({ sessionToken, documentId: item.id, status: "accepted" })}>Conforme</Button> : null}
              {item.status !== "to_fix" ? <Button type="button" size="sm" variant="outline" onClick={() => setFixing({ id: item.id, comment: "" })}>À corriger</Button> : null}</div>
            {item.comment ? <p className="mt-1 text-rose-800">{item.comment}</p> : null}
            {fixing?.id === item.id ? <div className="mt-2 flex flex-wrap gap-2"><Input aria-label="Correction demandée" className="min-w-52 flex-1" placeholder="Exemple : scan flou, renvoyer la page d'identité" value={fixing.comment} maxLength={500} onChange={(event) => setFixing({ id: item.id, comment: event.target.value })} /><Button type="button" size="sm" disabled={review.isPending || fixing.comment.trim().length < 5} onClick={() => review.mutate({ sessionToken, documentId: item.id, status: "to_fix", comment: fixing.comment.trim() })}>Enregistrer</Button></div> : null}
          </li>
        ))}</ul>
      </div>
      {canDeliver ? <div><Label htmlFor={`deliver-${dossier.id}`}>Remettre un document au partenaire (PDF, JPG, PNG)</Label><input id={`deliver-${dossier.id}`} type="file" multiple accept={VISA_FILE_ACCEPT} disabled={uploading} className={`${FIELD} py-1.5`} onChange={(event) => { const input = event.currentTarget; void upload(input.files).finally(() => { input.value = ""; }); }} />{delivered.length > 0 ? <ul className="mt-2 space-y-1">{delivered.map((item) => <li key={item.id}><button type="button" className="break-all text-left text-blue-900 underline" onClick={() => openDocument(item.id)}>{item.fileName}</button>, remis le {day(item.createdAt)}</li>)}</ul> : null}</div> : null}
      {VISA_DOSSIER_TRANSITIONS[dossier.status].length > 0 ? (
        <div className="space-y-3 border-t border-slate-200 pt-4">
          {unpriced ? (rateReady ? <div className="max-w-xs"><Label htmlFor={`price-${dossier.id}`}>Prix hors taxes, figé à la prise en charge (XAF)</Label><Input id={`price-${dossier.id}`} inputMode="numeric" className="mt-1 bg-white" value={price} onChange={(event) => setPrice(digits(event.target.value))} /></div> : <p className="font-semibold text-amber-900">Validez la grille dans « Tarifs » pour pouvoir prendre ce dossier en charge.</p>) : null}
          <div><Label htmlFor={`note-${dossier.id}`}>Message au partenaire</Label><Textarea id={`note-${dossier.id}`} rows={3} className="mt-1 bg-white" value={note} maxLength={3000} onChange={(event) => setNote(event.target.value)} /></div>
          <div className="flex flex-wrap gap-2">{VISA_DOSSIER_TRANSITIONS[dossier.status].filter((to) => !(to === "declined" && !unpriced)).map((to) => {
            const needsNote = to === "needs_info" || to === "declined" || (to === "delivered" && delivered.length === 0);
            return <Button key={to} type="button" size="sm" className="min-h-10" variant={to === "needs_info" || to === "declined" ? "outline" : "default"} disabled={move.isPending || (needsNote && note.trim().length < 10) || (to === "in_progress" && unpriced && (!rateReady || !price))} onClick={() => move.mutate({ sessionToken, dossierId: dossier.id, from: dossier.status, to, note: note.trim(), priceXaf: to === "in_progress" && unpriced ? Number(price) : null })}>{to === "in_progress" && !unpriced ? "Reprendre le traitement" : ACTIONS[to]}</Button>;
          })}</div>
        </div>
      ) : null}
      <details><summary className="min-h-8 cursor-pointer font-semibold">Journal ({events.data?.length ?? 0})</summary><ul className="mt-2 space-y-1 text-xs">{(events.data ?? []).map((event, index) => <li key={index}>{new Date(event.createdAt).toLocaleString("fr-FR", { timeZone: "Africa/Douala" })} : {event.summary}{event.actor ? ` (${event.actor})` : ""}</li>)}</ul></details>
    </div>
  );
}

function Dossiers({ sessionToken, data, refresh }: Shared) {
  const [filter, setFilter] = useState<"open" | "all">("open");
  const [partnerId, setPartnerId] = useState("");
  const [open, setOpen] = useState<number | null>(null);
  const [creating, setCreating] = useState(false);
  const empty = { partnerId: "", candidateName: "", destination: "", service: "short_stay" as VisaService, partnerRef: "", urgent: false, instructions: "" };
  const [form, setForm] = useState(empty);
  const create = trpc.visaPartners.adminCreateDossier.useMutation({ onSuccess: (result) => { toast.success("Dossier enregistré"); setCreating(false); setForm(empty); setOpen(result.id); refresh(); }, onError: failed("Dossier non enregistré") });
  const rows = data.dossiers.filter((dossier) => (filter === "all" || !["closed", "declined"].includes(dossier.status)) && (!partnerId || dossier.partnerId === Number(partnerId)));
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div><Label htmlFor="visa-filter">Afficher</Label><select id="visa-filter" className={FIELD} value={filter} onChange={(event) => setFilter(event.target.value as "open" | "all")}><option value="open">Dossiers ouverts</option><option value="all">Tous les dossiers</option></select></div>
        <div><Label htmlFor="visa-partner-filter">Partenaire</Label><select id="visa-partner-filter" className={FIELD} value={partnerId} onChange={(event) => setPartnerId(event.target.value)}><option value="">Tous</option>{data.partners.map((partner) => <option key={partner.id} value={partner.id}>{partner.name}</option>)}</select></div>
        <Button type="button" variant="outline" className="min-h-10" disabled={!data.partners.some((partner) => partner.status === "active")} onClick={() => setCreating((value) => !value)}>{creating ? "Fermer" : "Saisir un dossier reçu"}</Button>
      </div>
      {creating ? <form className="grid gap-3 rounded-xl bg-slate-50 p-4 sm:grid-cols-2" onSubmit={(event) => { event.preventDefault(); const { partnerId: chosen, ...dossier } = form; create.mutate({ sessionToken, partnerId: Number(chosen), dossier }); }}>
        <div><Label htmlFor="ad-partner">Partenaire</Label><select id="ad-partner" required className={FIELD} value={form.partnerId} onChange={(event) => setForm({ ...form, partnerId: event.target.value })}><option value="">Choisir…</option>{data.partners.filter((partner) => partner.status === "active").map((partner) => <option key={partner.id} value={partner.id}>{partner.name}</option>)}</select></div>
        <div><Label htmlFor="ad-name">Nom complet du candidat</Label><Input id="ad-name" required minLength={3} className={FIELD} value={form.candidateName} onChange={(event) => setForm({ ...form, candidateName: event.target.value })} /></div>
        <div><Label htmlFor="ad-destination">Destination</Label><Input id="ad-destination" required minLength={2} className={FIELD} value={form.destination} onChange={(event) => setForm({ ...form, destination: event.target.value })} /></div>
        <div><Label htmlFor="ad-service">Service</Label><select id="ad-service" className={FIELD} value={form.service} onChange={(event) => setForm({ ...form, service: event.target.value as VisaService })}>{VISA_SERVICES.map((service) => <option key={service} value={service}>{VISA_SERVICE_LABELS[service]}</option>)}</select></div>
        <div><Label htmlFor="ad-ref">Référence du partenaire</Label><Input id="ad-ref" className={FIELD} value={form.partnerRef} onChange={(event) => setForm({ ...form, partnerRef: event.target.value })} /></div>
        <label className="flex min-h-10 items-center gap-2 self-end text-sm"><input type="checkbox" className="h-5 w-5" checked={form.urgent} onChange={(event) => setForm({ ...form, urgent: event.target.checked })} />Traitement urgent</label>
        <div className="sm:col-span-2"><Label htmlFor="ad-notes">Consignes</Label><Textarea id="ad-notes" rows={2} className="mt-1 bg-white" value={form.instructions} onChange={(event) => setForm({ ...form, instructions: event.target.value })} /></div>
        <div><Button type="submit" disabled={create.isPending}>Enregistrer le dossier</Button></div>
      </form> : null}
      {rows.length === 0 ? <p className="text-sm text-slate-700">{data.partners.length === 0 ? "Ajoutez d'abord une agence dans « Partenaires »." : "Aucun dossier à afficher."}</p> : (
        <ul className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200">{rows.map((dossier) => {
          const partner = data.partners.find((item) => item.id === dossier.partnerId);
          return (
            <li key={dossier.id}>
              <button type="button" className="flex w-full flex-wrap items-center justify-between gap-2 p-3 text-left hover:bg-slate-50" aria-expanded={open === dossier.id} onClick={() => setOpen(open === dossier.id ? null : dossier.id)}>
                <span className="min-w-0 text-sm"><span className="block font-bold text-slate-950">{dossier.candidateName}{dossier.urgent ? <span className="ml-2 text-rose-800">Urgent</span> : null}</span><span className="block text-slate-700">{dossier.serviceLabel}, {dossier.destination}</span><span className="block text-xs text-slate-600">{dossier.reference}, {partner?.name}, reçu le {day(dossier.createdAt)}</span></span>
                <span className="flex flex-wrap items-center gap-2 text-sm">{dossier.priceXaf ? <span className="tabular-nums text-slate-800">{formatXaf(dossier.priceXaf)}{dossier.invoiceId ? ", facturé" : ""}</span> : null}<span className={`rounded-full px-2.5 py-1 text-xs font-bold ${DOSSIER_TONE[dossier.status]}`}>{dossier.statusLabel}</span></span>
              </button>
              {open === dossier.id ? <DossierPanel key={dossier.status} sessionToken={sessionToken} dossier={dossier} partner={partner} rateReady={Boolean(data.rate.validatedAt)} refresh={refresh} /> : null}
            </li>
          );
        })}</ul>
      )}
    </div>
  );
}

// ───────────────────────────── Partenaires ─────────────────────────────

const EMPTY_PARTNER = { name: "", country: "Cameroun", city: "", address: "", legalRegistration: "", taxId: "", contactName: "", contactRole: "", email: "", phone: "", status: "active" as Partner["status"] };

function PartnerForm({ sessionToken, partner, data, onSaved, onCancel }: { sessionToken: string; partner: Partner | null; data: Overview; onSaved: () => void; onCancel: () => void }) {
  const [form, setForm] = useState(() => (partner ? { name: partner.name, country: partner.country, city: partner.city ?? "", address: partner.address ?? "", legalRegistration: partner.legalRegistration ?? "", taxId: partner.taxId ?? "", contactName: partner.contactName, contactRole: partner.contactRole ?? "", email: partner.email, phone: partner.phone ?? "", status: partner.status } : EMPTY_PARTNER));
  const [rates, setRates] = useState<Partial<Record<VisaService, string>>>(() => Object.fromEntries(Object.entries(partner?.rates ?? {}).map(([service, value]) => [service, String(value)])));
  const save = trpc.visaPartners.adminSavePartner.useMutation({ onSuccess: () => { toast.success("Partenaire enregistré"); onSaved(); }, onError: failed("Partenaire non enregistré") });
  const field = (key: keyof typeof form, label: string, extra: { required?: boolean; type?: string } = {}) => <div><Label htmlFor={`vp-${key}`}>{label}</Label><Input id={`vp-${key}`} className={FIELD} value={form[key]} onChange={(event) => setForm({ ...form, [key]: event.target.value })} {...extra} /></div>;
  return (
    <form className="space-y-4 rounded-xl bg-slate-50 p-4" data-testid="visa-partner-form" onSubmit={(event) => { event.preventDefault(); const overrides: VisaRateOverrides = {}; for (const service of VISA_SERVICES) if (rates[service]) overrides[service] = Number(rates[service]); save.mutate({ sessionToken, id: partner?.id ?? null, partner: { ...form, rates: overrides as Record<string, number> } }); }}>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {field("name", "Nom de l'agence", { required: true })}{field("country", "Pays", { required: true })}{field("city", "Ville")}{field("address", "Adresse")}{field("legalRegistration", "Registre du commerce")}{field("taxId", "Identifiant fiscal (NIU)")}
        {field("contactName", "Responsable (nom complet)", { required: true })}{field("contactRole", "Fonction")}{field("email", "E-mail", { required: true, type: "email" })}{field("phone", "Téléphone ou WhatsApp")}
        <div><Label htmlFor="vp-status">Statut</Label><select id="vp-status" className={FIELD} value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value as Partner["status"] })}><option value="active">Actif</option><option value="suspended">Suspendu</option></select></div>
      </div>
      <details><summary className="min-h-8 cursor-pointer text-sm font-semibold">Tarifs particuliers (facultatif)</summary><p className="mt-1 text-xs text-slate-600">Laissez vide pour appliquer la grille.</p><div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{VISA_SERVICES.map((service) => <div key={service}><Label htmlFor={`vp-rate-${service}`}>{VISA_SERVICE_LABELS[service]}</Label><Input id={`vp-rate-${service}`} inputMode="numeric" className={FIELD} placeholder={String(data.rate.grid.prices[service])} value={rates[service] ?? ""} onChange={(event) => setRates({ ...rates, [service]: digits(event.target.value) })} /></div>)}</div></details>
      <div className="flex gap-2"><Button type="submit" disabled={save.isPending}>Enregistrer</Button><Button type="button" variant="ghost" onClick={onCancel}>Annuler</Button></div>
    </form>
  );
}

function Partners({ sessionToken, data, refresh }: Shared) {
  const [editing, setEditing] = useState<number | "new" | null>(null);
  const [link, setLink] = useState<{ partnerId: number; url: string; emailSent: boolean } | null>(null);
  const access = trpc.visaPartners.adminSendAccess.useMutation({ onSuccess: (result) => { setLink({ partnerId: result.partnerId, url: result.link, emailSent: result.emailSent }); refresh(); }, onError: failed("Lien non créé") });
  const revoke = trpc.visaPartners.adminRevokeAccess.useMutation({ onSuccess: () => { toast.success("Accès fermé"); setLink(null); refresh(); }, onError: failed("Accès non fermé") });
  return (
    <div className="space-y-4">
      <Button type="button" variant="outline" className="min-h-10" onClick={() => setEditing(editing === "new" ? null : "new")} data-testid="visa-partner-new">{editing === "new" ? "Fermer" : "Ajouter une agence partenaire"}</Button>
      {editing === "new" ? <PartnerForm sessionToken={sessionToken} partner={null} data={data} onSaved={() => { setEditing(null); refresh(); }} onCancel={() => setEditing(null)} /> : null}
      {data.partners.length === 0 && editing !== "new" ? <p className="text-sm text-slate-700">Aucune agence ne vous confie encore de dossiers ici. Ajoutez-en une, envoyez-lui son lien d'accès, puis préparez son contrat dans « Conventions de partenariat », plus bas.</p> : null}
      {data.partners.length > 0 ? <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200">{data.partners.map((partner) => (
        <li key={partner.id} className="space-y-3 p-3 text-sm text-slate-800">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0"><p className="font-bold text-slate-950">{partner.name}{partner.status === "suspended" ? <span className="ml-2 text-rose-800">Suspendu</span> : null}</p><p>{partner.contactName}, {partner.email}</p><p className="text-xs text-slate-600">{partner.reference}, {partner.openDossiers} dossier{partner.openDossiers > 1 ? "s" : ""} ouvert{partner.openDossiers > 1 ? "s" : ""}{partner.toInvoiceXaf > 0 ? `, ${formatXaf(partner.toInvoiceXaf)} à facturer` : ""}{partner.balanceXaf > 0 ? `, ${formatXaf(partner.balanceXaf)} à encaisser` : ""}</p>{!partner.taxId || !partner.legalRegistration ? <p className="text-xs font-semibold text-amber-900">Registre du commerce ou identifiant fiscal à compléter pour le contrat et la facture.</p> : null}</div>
            <div className="flex flex-wrap gap-2"><Button type="button" size="sm" variant="outline" className="min-h-10" onClick={() => setEditing(editing === partner.id ? null : partner.id)}>Modifier</Button><Button type="button" size="sm" className="min-h-10" disabled={access.isPending || partner.status !== "active"} onClick={() => { if (!partner.accessOpen || window.confirm("Un nouveau lien remplace l'ancien, qui cessera de fonctionner. Continuer ?")) access.mutate({ sessionToken, partnerId: partner.id }); }}>{partner.accessOpen ? "Renvoyer un nouveau lien" : "Envoyer le lien d'accès"}</Button>{partner.accessOpen ? <Button type="button" size="sm" variant="ghost" className="min-h-10 text-rose-800" disabled={revoke.isPending} onClick={() => { if (window.confirm("Fermer l'accès de ce partenaire ? Son lien cessera de fonctionner.")) revoke.mutate({ sessionToken, partnerId: partner.id }); }}>Fermer l'accès</Button> : null}</div>
          </div>
          {link?.partnerId === partner.id ? <div className={`rounded-lg p-3 ${link.emailSent ? "bg-emerald-50" : "bg-amber-50"}`} role="status"><p className="font-semibold">{link.emailSent ? "Lien envoyé par e-mail." : "L'e-mail n'est pas parti : transmettez ce lien au partenaire."}</p><p className="mt-1 break-all font-mono text-xs">{link.url}</p><Button type="button" size="sm" variant="outline" className="mt-2 gap-1" onClick={() => { navigator.clipboard.writeText(link.url).then(() => toast.success("Lien copié"), () => toast.error("Copie impossible : sélectionnez le lien à la main.")); }}><Copy className="h-4 w-4" aria-hidden="true" />Copier</Button></div> : null}
          {editing === partner.id ? <PartnerForm sessionToken={sessionToken} partner={partner} data={data} onSaved={() => { setEditing(null); refresh(); }} onCancel={() => setEditing(null)} /> : null}
        </li>
      ))}</ul> : null}
    </div>
  );
}

// ───────────────────────────── Factures ─────────────────────────────

function NewInvoice({ sessionToken, data, refresh, onIssued }: Shared & { onIssued: (id: number) => void }) {
  const [partnerId, setPartnerId] = useState<number | null>(null);
  const [excluded, setExcluded] = useState<number[]>([]);
  const [extras, setExtras] = useState<Array<{ label: string; amount: string }>>([]);
  const [note, setNote] = useState("");
  const [preview, setPreview] = useState<{ total: number; key: string; text: string; missingTaxId: boolean } | null>(null);
  const billable = data.dossiers.filter((dossier) => dossier.partnerId === partnerId && dossier.billable);
  const dossierIds = billable.filter((dossier) => !excluded.includes(dossier.id)).map((dossier) => dossier.id);
  const payload = { sessionToken, partnerId: partnerId ?? 0, dossierIds, extras: extras.filter((extra) => extra.label.trim() && extra.amount).map((extra) => ({ label: extra.label.trim(), amountXaf: Number(extra.amount) })), note: note.trim() || null };
  // L'aperçu n'autorise l'émission que tant que rien n'a changé depuis.
  const key = JSON.stringify([partnerId, dossierIds, payload.extras, payload.note]);
  const look = trpc.visaPartners.adminInvoicePreview.useMutation({
    onSuccess: (result) => { const t = result.totals; setPreview({ total: t.totalXaf, key, missingTaxId: result.missingTaxId, text: `${formatXaf(t.netXaf)} hors taxes${t.discountXaf ? ` (remise de ${formatPercent(t.discountBps)} déduite)` : ""}, TVA ${formatXaf(t.vatXaf)}` }); openBase64Pdf(result.base64, "apercu-facture.pdf"); },
    onError: failed("Aperçu impossible"),
  });
  const issue = trpc.visaPartners.adminIssueInvoice.useMutation({
    onSuccess: (result) => { if (result.emailSent) toast.success(`Facture ${result.number} émise et envoyée`); else toast.warning(`Facture ${result.number} émise`, { description: "L'e-mail n'est pas parti : téléchargez le PDF et transmettez-le." }); setPreview(null); setExtras([]); setNote(""); refresh(); onIssued(result.id); },
    onError: (error) => { failed("Facture non émise")(error); setPreview(null); refresh(); },
  });
  const ready = preview?.key === key ? preview : null;
  if (!data.rate.validatedAt) return <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-950">Validez la grille et le régime de TVA dans « Tarifs » : aucune facture ne peut être émise avant.</p>;
  return (
    <div className="space-y-3 rounded-xl bg-slate-50 p-4 text-sm" data-testid="visa-invoice-new">
      <div className="max-w-sm"><Label htmlFor="inv-partner">Facturer un partenaire</Label><select id="inv-partner" className={FIELD} value={partnerId ?? ""} onChange={(event) => { setPartnerId(Number(event.target.value) || null); setExcluded([]); setPreview(null); }}><option value="">Choisir…</option>{data.partners.map((partner) => <option key={partner.id} value={partner.id}>{partner.name}{partner.toInvoiceXaf > 0 ? ` (${formatXaf(partner.toInvoiceXaf)} à facturer)` : ""}</option>)}</select></div>
      {partnerId ? <>
        {billable.length === 0 ? <p>Aucun dossier à facturer : un dossier devient facturable dès sa prise en charge.</p> : <fieldset><legend className="font-semibold">Dossiers à facturer</legend>{billable.map((dossier) => <label key={dossier.id} className="flex min-h-10 items-center gap-3"><input type="checkbox" className="h-5 w-5 shrink-0" checked={!excluded.includes(dossier.id)} onChange={() => setExcluded(excluded.includes(dossier.id) ? excluded.filter((id) => id !== dossier.id) : [...excluded, dossier.id])} /><span className="min-w-0 flex-1">{dossier.candidateName}, {dossier.serviceLabel}, {dossier.destination}</span><span className="tabular-nums">{formatXaf(dossier.priceXaf ?? 0)}</span></label>)}</fieldset>}
        {extras.map((extra, index) => <div key={index} className="flex flex-wrap gap-2"><Input aria-label="Nature des frais avancés" className="min-w-48 flex-1 bg-white" placeholder="Frais avancés, exemple : traduction du diplôme" maxLength={200} value={extra.label} onChange={(event) => setExtras(extras.map((item, i) => (i === index ? { ...item, label: event.target.value } : item)))} /><Input aria-label="Montant des frais avancés en XAF" inputMode="numeric" className="w-32 bg-white" placeholder="XAF" value={extra.amount} onChange={(event) => setExtras(extras.map((item, i) => (i === index ? { ...item, amount: digits(event.target.value) } : item)))} /><Button type="button" variant="ghost" onClick={() => setExtras(extras.filter((_, i) => i !== index))}>Retirer</Button></div>)}
        <Button type="button" size="sm" variant="outline" disabled={extras.length >= 20} onClick={() => setExtras([...extras, { label: "", amount: "" }])}>Ajouter des frais avancés</Button>
        <div><Label htmlFor="inv-note">Note sur la facture (facultatif)</Label><Input id="inv-note" className={FIELD} maxLength={500} value={note} onChange={(event) => setNote(event.target.value)} /></div>
        {ready ? <div className="rounded-lg bg-white p-3" role="status"><p className="text-base font-black text-slate-950">Total à payer : {formatXaf(ready.total)}</p><p>{ready.text}</p>{ready.missingTaxId ? <p className="mt-1 font-semibold text-amber-900">L'identifiant fiscal du partenaire manque : la facture indiquera « non communiqué ». Complétez sa fiche avant d'émettre.</p> : null}</div> : null}
        <div className="flex flex-wrap gap-2"><Button type="button" variant="outline" className="min-h-10 gap-1" disabled={look.isPending || dossierIds.length + payload.extras.length === 0} onClick={() => look.mutate(payload)}>{look.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <FileText className="h-4 w-4" aria-hidden="true" />}Voir l'aperçu</Button>
          {ready ? <Button type="button" className="min-h-10" disabled={issue.isPending} data-testid="visa-invoice-issue" onClick={() => { if (window.confirm(`Émettre la facture de ${formatXaf(ready.total)} et l'envoyer au partenaire ? Une facture émise ne se modifie plus.`)) issue.mutate({ ...payload, expectedTotalXaf: ready.total }); }}>Émettre et envoyer la facture</Button> : null}</div>
      </> : null}
    </div>
  );
}

function InvoiceDetail({ sessionToken, invoice, refresh }: { sessionToken: string; invoice: Invoice; refresh: () => void }) {
  const detail = trpc.visaPartners.adminInvoiceGet.useQuery({ sessionToken, invoiceId: invoice.id }, { retry: false, refetchOnWindowFocus: false });
  const [payment, setPayment] = useState({ amount: String(invoice.balanceXaf), method: "bank_transfer" as InvoicePaymentMethod, reference: "", paidAt: today() });
  const [reason, setReason] = useState("");
  const pdf = trpc.visaPartners.adminInvoicePdfUrl.useMutation();
  const done = (message: string) => () => { toast.success(message); setReason(""); void detail.refetch(); refresh(); };
  const pay = trpc.visaPartners.adminRecordPayment.useMutation({ onSuccess: (result) => { setPayment((current) => ({ ...current, amount: String(result.balanceXaf), reference: "" })); done("Règlement enregistré")(); }, onError: failed("Règlement non enregistré") });
  const cancel = trpc.visaPartners.adminCancelInvoice.useMutation({ onSuccess: done("Facture annulée, dossiers de nouveau facturables"), onError: failed("Annulation impossible") });
  const undo = trpc.visaPartners.adminVoidPayment.useMutation({ onSuccess: done("Règlement annulé"), onError: failed("Annulation impossible") });
  const payments = detail.data?.payments ?? [];
  const active = payments.filter((item) => !item.voidedAt);
  return (
    <div className="space-y-4 bg-slate-50 p-4 text-sm text-slate-800">
      <Button type="button" size="sm" variant="outline" className="min-h-10 gap-1" disabled={pdf.isPending} onClick={() => { void openSignedUrl(() => pdf.mutateAsync({ sessionToken, invoiceId: invoice.id })).catch(failed("PDF indisponible")); }}><Download className="h-4 w-4" aria-hidden="true" />Facture PDF</Button>
      {detail.data ? <ul className="space-y-1">{detail.data.lines.map((line, index) => <li key={index} className="flex justify-between gap-3"><span>{line.label}<span className="block text-xs text-slate-600">{line.detail}</span></span><span className="shrink-0 tabular-nums">{formatXaf(line.amountXaf)}</span></li>)}</ul> : null}
      {invoice.cancelReason ? <p>Motif d'annulation : {invoice.cancelReason}</p> : null}
      {payments.length > 0 ? <div><h4 className="font-bold">Règlements</h4><ul>{payments.map((item) => <li key={item.id} className={`flex flex-wrap items-center gap-2 ${item.voidedAt ? "text-slate-500 line-through" : ""}`}>{day(item.paidAt)} : {formatXaf(item.amountXaf)}, {item.methodLabel}{item.reference ? ` (${item.reference})` : ""}{!item.voidedAt ? <Button type="button" size="sm" variant="ghost" disabled={undo.isPending || reason.trim().length < 10} onClick={() => undo.mutate({ sessionToken, invoiceId: invoice.id, paymentId: item.id, reason: reason.trim() })}>Annuler ce règlement</Button> : null}</li>)}</ul></div> : null}
      {invoice.balanceXaf > 0 ? <form className="grid gap-3 sm:grid-cols-4" onSubmit={(event) => { event.preventDefault(); pay.mutate({ sessionToken, invoiceId: invoice.id, amountXaf: Number(payment.amount), method: payment.method, reference: payment.reference || null, paidAt: payment.paidAt }); }}>
        <div><Label htmlFor={`pay-${invoice.id}`}>Montant reçu (XAF)</Label><Input id={`pay-${invoice.id}`} required inputMode="numeric" className={FIELD} value={payment.amount} onChange={(event) => setPayment({ ...payment, amount: digits(event.target.value) })} /></div>
        <div><Label htmlFor={`pay-method-${invoice.id}`}>Moyen</Label><select id={`pay-method-${invoice.id}`} className={FIELD} value={payment.method} onChange={(event) => setPayment({ ...payment, method: event.target.value as InvoicePaymentMethod })}>{Object.entries(PAYMENT_METHODS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div>
        <div><Label htmlFor={`pay-ref-${invoice.id}`}>Référence</Label><Input id={`pay-ref-${invoice.id}`} className={FIELD} maxLength={120} value={payment.reference} onChange={(event) => setPayment({ ...payment, reference: event.target.value })} /></div>
        <div><Label htmlFor={`pay-date-${invoice.id}`}>Reçu le</Label><Input id={`pay-date-${invoice.id}`} type="date" required max={today()} className={FIELD} value={payment.paidAt} onChange={(event) => setPayment({ ...payment, paidAt: event.target.value })} /></div>
        <div className="sm:col-span-4"><Button type="submit" disabled={pay.isPending || !Number(payment.amount)}>Enregistrer le règlement</Button></div>
      </form> : null}
      {invoice.state !== "cancelled" ? <div className="flex flex-wrap items-end gap-2 border-t border-slate-200 pt-3"><div className="min-w-60 flex-1"><Label htmlFor={`reason-${invoice.id}`}>{active.length > 0 ? "Motif, pour annuler un règlement" : "Motif, pour annuler la facture"}</Label><Input id={`reason-${invoice.id}`} className={FIELD} maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)} /></div>{active.length === 0 ? <Button type="button" variant="outline" className="min-h-10 text-rose-800" disabled={!detail.data || cancel.isPending || reason.trim().length < 10} onClick={() => cancel.mutate({ sessionToken, invoiceId: invoice.id, reason: reason.trim() })}>Annuler la facture</Button> : null}</div> : null}
    </div>
  );
}

function Invoices(props: Shared) {
  const { data, sessionToken, refresh } = props;
  const [open, setOpen] = useState<number | null>(null);
  return (
    <div className="space-y-4">
      <NewInvoice {...props} onIssued={setOpen} />
      {data.invoices.length > 0 ? <ul className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200">{data.invoices.map((invoice) => <li key={invoice.id}><button type="button" className="flex w-full flex-wrap items-center justify-between gap-2 p-3 text-left text-sm hover:bg-slate-50" aria-expanded={open === invoice.id} onClick={() => setOpen(open === invoice.id ? null : invoice.id)}><span><span className="block font-bold text-slate-950">{invoice.number}, {invoice.buyerName}</span><span className="block text-slate-700">{formatXaf(invoice.totalXaf)}, échéance le {day(invoice.dueAt)}{invoice.paidXaf > 0 && invoice.balanceXaf > 0 ? `, reste ${formatXaf(invoice.balanceXaf)}` : ""}</span></span><span className={`rounded-full px-2.5 py-1 text-xs font-bold ${INVOICE_TONE[invoice.state]}`}>{invoice.stateLabel}</span></button>{open === invoice.id ? <InvoiceDetail sessionToken={sessionToken} invoice={invoice} refresh={refresh} /> : null}</li>)}</ul> : <p className="text-sm text-slate-700">Aucune facture émise.</p>}
    </div>
  );
}

// ───────────────────────────── Tarifs ─────────────────────────────

function Rates({ sessionToken, data, refresh }: Shared) {
  const { grid, validatedAt, validatedBy } = data.rate;
  const [prices, setPrices] = useState<Record<VisaService, string>>(() => Object.fromEntries(VISA_SERVICES.map((service) => [service, String(grid.prices[service])])) as Record<VisaService, string>);
  const [urgent, setUrgent] = useState(fromBps(grid.urgentBps));
  const [vat, setVat] = useState(grid.vatBps === null ? "" : fromBps(grid.vatBps));
  const [terms, setTerms] = useState(String(grid.paymentTermsDays));
  const [tiers, setTiers] = useState(() => grid.tiers.map((tier) => ({ min: String(tier.minDossiers), discount: fromBps(tier.discountBps) })));
  const save = trpc.visaPartners.adminSaveRateGrid.useMutation({ onSuccess: () => { toast.success("Grille validée"); refresh(); }, onError: failed("Grille non validée") });
  const submit = () => {
    const next: VisaRateGrid = { prices: Object.fromEntries(VISA_SERVICES.map((service) => [service, Number(prices[service])])) as Record<VisaService, number>, urgentBps: toBps(urgent) ?? -1, vatBps: toBps(vat), paymentTermsDays: terms ? Number(terms) : -1, tiers: tiers.filter((tier) => tier.min).map((tier) => ({ minDossiers: Number(tier.min), discountBps: toBps(tier.discount) ?? 0 })) };
    save.mutate({ sessionToken, grid: next });
  };
  return (
    <form className="space-y-4 text-sm" data-testid="visa-rates" onSubmit={(event) => { event.preventDefault(); submit(); }}>
      {validatedAt ? <p className="text-slate-700">Grille validée le {day(validatedAt)} par {validatedBy}. Une modification ne change ni les dossiers déjà pris en charge, ni les factures émises.</p> : <p className="rounded-lg bg-amber-50 p-3 text-amber-950"><strong>Montants proposés, à relire.</strong> Rien ne peut être chiffré, facturé ni inscrit dans un contrat tant que la direction n'a pas validé cette grille et choisi la TVA avec son comptable.</p>}
      <fieldset className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"><legend className="mb-2 font-bold text-slate-950">Prix hors taxes par dossier (XAF)</legend>{VISA_SERVICES.map((service) => <div key={service}><Label htmlFor={`rate-${service}`}>{VISA_SERVICE_LABELS[service]}</Label><Input id={`rate-${service}`} inputMode="numeric" className={FIELD} value={prices[service]} onChange={(event) => setPrices({ ...prices, [service]: digits(event.target.value) })} /></div>)}</fieldset>
      <div className="grid gap-3 sm:grid-cols-3">
        <div><Label htmlFor="rate-urgent">Majoration urgence (%)</Label><Input id="rate-urgent" inputMode="decimal" className={FIELD} value={urgent} onChange={(event) => setUrgent(event.target.value)} /></div>
        <div><Label htmlFor="rate-vat">TVA</Label><select id="rate-vat" className={FIELD} value={vat} onChange={(event) => setVat(event.target.value)}><option value="">À choisir</option><option value="0">0 % (non facturée)</option><option value="19,25">19,25 %</option>{vat && !["0", "19,25"].includes(vat) ? <option value={vat}>{vat} %</option> : null}</select></div>
        <div><Label htmlFor="rate-terms">Délai de paiement (jours)</Label><Input id="rate-terms" inputMode="numeric" className={FIELD} value={terms} onChange={(event) => setTerms(digits(event.target.value))} /></div>
      </div>
      <fieldset><legend className="font-bold text-slate-950">Remise selon le nombre de dossiers d'une même facture</legend>{tiers.map((tier, index) => <div key={index} className="mt-2 flex flex-wrap items-center gap-2">À partir de<Input aria-label="Nombre de dossiers" inputMode="numeric" className="w-20" value={tier.min} onChange={(event) => setTiers(tiers.map((item, i) => (i === index ? { ...item, min: digits(event.target.value) } : item)))} />dossiers :<Input aria-label="Remise en pourcentage" inputMode="decimal" className="w-20" value={tier.discount} onChange={(event) => setTiers(tiers.map((item, i) => (i === index ? { ...item, discount: event.target.value } : item)))} />%<Button type="button" variant="ghost" size="sm" onClick={() => setTiers(tiers.filter((_, i) => i !== index))}>Retirer</Button></div>)}{tiers.length < 6 ? <Button type="button" variant="outline" size="sm" className="mt-2" onClick={() => setTiers([...tiers, { min: "", discount: "" }])}>Ajouter un palier</Button> : null}</fieldset>
      <Button type="submit" className="min-h-10" disabled={save.isPending || !vat}>{validatedAt ? "Valider la nouvelle grille" : "Valider la grille"}</Button>
    </form>
  );
}

const VIEWS = { dossiers: "Dossiers", partners: "Partenaires", invoices: "Factures", rates: "Tarifs" } as const;

/** Agences partenaires qui confient leurs dossiers visa à 3M : traitement, facturation et tarifs. */
export function AdminVisaPartners({ sessionToken }: { sessionToken: string }) {
  const [view, setView] = useState<keyof typeof VIEWS>("dossiers");
  const utils = trpc.useUtils();
  const overview = trpc.visaPartners.adminOverview.useQuery({ sessionToken }, { retry: false, refetchOnWindowFocus: false });
  const refresh = () => { void overview.refetch(); void utils.partnerConvention.adminSources.invalidate(); };
  const data = overview.data;
  const waiting = data?.dossiers.filter((dossier) => dossier.status === "submitted").length ?? 0;
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" aria-labelledby="visa-partners-title" data-testid="admin-visa-partners">
      <h2 id="visa-partners-title" className="text-xl font-black text-slate-950">Dossiers visa confiés par les agences partenaires</h2>
      <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Rubriques">{(Object.keys(VIEWS) as Array<keyof typeof VIEWS>).map((key) => <Button key={key} type="button" size="sm" className="min-h-10" variant={view === key ? "default" : "outline"} aria-pressed={view === key} onClick={() => setView(key)}>{VIEWS[key]}{key === "dossiers" && waiting > 0 ? ` (${waiting} à examiner)` : ""}</Button>)}</div>
      <div className="mt-4">
        {overview.isLoading ? <p className="text-sm text-slate-600" role="status">Chargement…</p> : null}
        {overview.isError ? <p className="text-sm text-rose-800" role="alert">{overview.error.message}</p> : null}
        {data ? (view === "dossiers" ? <Dossiers sessionToken={sessionToken} data={data} refresh={refresh} /> : view === "partners" ? <Partners sessionToken={sessionToken} data={data} refresh={refresh} /> : view === "invoices" ? <Invoices sessionToken={sessionToken} data={data} refresh={refresh} /> : <Rates sessionToken={sessionToken} data={data} refresh={refresh} />) : null}
      </div>
    </section>
  );
}
