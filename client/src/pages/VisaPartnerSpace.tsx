import { useMemo, useState } from "react";
import { Download, FilePlus2, Loader2, Paperclip, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "../../../server/routers";
import { trpc } from "@/lib/trpc";
import { DOSSIER_TONE, INVOICE_TONE, openSignedUrl, readVisaFile, VISA_FILE_ACCEPT } from "@/lib/visaPartnerUi";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { formatXaf } from "@shared/openingFee";
import { STARTER_DOCUMENTS, VISA_DOCUMENT_LABELS, VISA_DOCUMENT_TYPES, VISA_SERVICE_HINTS, VISA_SERVICE_LABELS, VISA_SERVICES, type VisaDocumentType, type VisaService } from "@shared/visaPartners";

type Space = inferRouterOutputs<AppRouter>["visaPartners"]["space"];
type Dossier = Space["dossiers"][number];

const FIELD = "mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm";
const day = (value: string | Date | null | undefined) => (value ? new Date(value).toLocaleDateString("fr-FR", { timeZone: "Africa/Douala" }) : "");
const failed = (title: string) => (error: unknown) => { toast.error(title, { description: error instanceof Error ? error.message : undefined }); };

/** Envoi de pièces : le type d'abord, puis un ou plusieurs fichiers. */
function Uploader({ token, dossier, onDone }: { token: string; dossier: Dossier; onDone: () => void }) {
  const upload = trpc.visaPartners.spaceUpload.useMutation();
  const [documentType, setDocumentType] = useState<VisaDocumentType>(STARTER_DOCUMENTS[dossier.service][0]);
  const [busy, setBusy] = useState(false);
  const send = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    let sent = 0;
    try {
      for (const file of Array.from(files)) {
        await upload.mutateAsync({ token, dossierId: dossier.id, file: { documentType, ...(await readVisaFile(file)) } });
        sent += 1;
      }
      toast.success(sent > 1 ? `${sent} pièces envoyées` : "Pièce envoyée");
    } catch (error) {
      failed(sent > 0 ? `${sent} pièce${sent > 1 ? "s" : ""} envoyée${sent > 1 ? "s" : ""}, la suivante a échoué` : "Pièce non envoyée")(error);
    } finally {
      setBusy(false);
      onDone();
    }
  };
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div><Label htmlFor={`type-${dossier.id}`}>Type de pièce</Label><select id={`type-${dossier.id}`} className={FIELD} value={documentType} onChange={(event) => setDocumentType(event.target.value as VisaDocumentType)}>{VISA_DOCUMENT_TYPES.map((type) => <option key={type} value={type}>{VISA_DOCUMENT_LABELS[type]}</option>)}</select></div>
      <div><Label htmlFor={`file-${dossier.id}`}>Fichier (PDF, JPG ou PNG, 10 Mo au plus)</Label><input id={`file-${dossier.id}`} type="file" multiple accept={VISA_FILE_ACCEPT} disabled={busy} className={`${FIELD} py-2`} onChange={(event) => { const input = event.currentTarget; void send(input.files).finally(() => { input.value = ""; }); }} />{busy ? <p className="mt-1 flex items-center gap-1 text-xs text-slate-600" role="status"><Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />Envoi en cours…</p> : null}</div>
    </div>
  );
}

function DossierItem({ token, dossier, readOnly, open, onToggle, onChanged }: { token: string; dossier: Dossier; readOnly: boolean; open: boolean; onToggle: () => void; onChanged: () => void }) {
  const [reply, setReply] = useState("");
  const answer = trpc.visaPartners.spaceReply.useMutation({ onSuccess: () => { toast.success("Réponse envoyée à 3M"); setReply(""); onChanged(); }, onError: failed("Réponse non envoyée") });
  const link = trpc.visaPartners.spaceDocumentUrl.useMutation();
  const delivered = dossier.documents.filter((item) => item.direction === "to_partner");
  const sent = dossier.documents.filter((item) => item.direction === "from_partner");
  const finished = dossier.status === "closed" || dossier.status === "declined";
  return (
    <li className="border-b border-slate-200 last:border-0" data-testid="visa-dossier">
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex w-full flex-wrap items-center justify-between gap-2 px-4 py-4 text-left hover:bg-slate-50">
        <span className="min-w-0"><span className="block font-bold text-slate-950">{dossier.candidateName}{dossier.urgent ? <span className="ml-2 text-sm font-semibold text-rose-800">Urgent</span> : null}</span><span className="block text-sm text-slate-700">{dossier.serviceLabel}, {dossier.destination}</span><span className="block text-xs text-slate-600">{dossier.reference}{dossier.partnerRef ? `, votre réf. ${dossier.partnerRef}` : ""}, envoyé le {day(dossier.createdAt)}</span></span>
        <span className={`rounded-full px-3 py-1 text-xs font-bold ${DOSSIER_TONE[dossier.status]}`}>{dossier.statusLabel}</span>
      </button>
      {open ? (
        <div className="space-y-5 px-4 pb-5 text-sm text-slate-800">
          {dossier.noteToPartner ? <div className={`rounded-lg p-3 ${dossier.status === "needs_info" ? "bg-amber-50 text-amber-950" : "bg-slate-100"}`}><p className="font-bold">Message de 3M</p><p className="mt-1 whitespace-pre-wrap">{dossier.noteToPartner}</p></div> : null}
          {dossier.priceXaf ? <p>Prix de la prestation : <strong>{formatXaf(dossier.priceXaf)}</strong> hors taxes, avant remise de volume.</p> : null}
          {delivered.length > 0 ? <div><h3 className="font-bold text-slate-950">Documents remis par 3M</h3><ul className="mt-2 space-y-2">{delivered.map((item) => <li key={item.id}><Button type="button" variant="outline" className="h-auto min-h-11 max-w-full justify-start gap-2 whitespace-normal break-all text-left" disabled={link.isPending} onClick={() => { void openSignedUrl(() => link.mutateAsync({ token, documentId: item.id })).catch(failed("Document indisponible")); }}><Download className="h-4 w-4 shrink-0" aria-hidden="true" />{item.fileName}</Button></li>)}</ul></div> : null}
          <div>
            <h3 className="font-bold text-slate-950">Pièces envoyées ({sent.length})</h3>
            {dossier.missing.length > 0 && !finished ? <p className="mt-1">Souvent demandées pour ce service, pas encore reçues : {dossier.missing.join(", ")}.</p> : null}
            {sent.length > 0 ? <ul className="mt-2 space-y-1">{sent.map((item) => <li key={item.id} className="flex flex-wrap items-baseline gap-x-2"><Paperclip className="h-3.5 w-3.5 shrink-0 self-center text-slate-500" aria-hidden="true" /><span className="font-semibold">{item.typeLabel}</span><span className="min-w-0 break-all text-slate-600">{item.fileName}</span><span className={item.status === "to_fix" ? "font-semibold text-rose-800" : item.status === "accepted" ? "text-emerald-800" : "text-slate-600"}>{item.statusLabel}{item.comment ? ` : ${item.comment}` : ""}</span></li>)}</ul> : null}
          </div>
          {!finished && !readOnly ? <Uploader token={token} dossier={dossier} onDone={onChanged} /> : null}
          {dossier.status === "needs_info" && !readOnly ? <div className="space-y-2"><Label htmlFor={`reply-${dossier.id}`}>Votre réponse à 3M</Label><Textarea id={`reply-${dossier.id}`} rows={3} value={reply} onChange={(event) => setReply(event.target.value)} maxLength={3000} placeholder="Déposez d'abord les pièces demandées, puis dites ici ce que vous avez complété." /><Button type="button" className="min-h-11" disabled={answer.isPending || reply.trim().length < 3} onClick={() => answer.mutate({ token, dossierId: dossier.id, reply: reply.trim() })}>Renvoyer le dossier à 3M</Button></div> : null}
        </div>
      ) : null}
    </li>
  );
}

function NewDossier({ token, onCreated, onCancel }: { token: string; onCreated: (id: number) => void; onCancel: () => void }) {
  const [form, setForm] = useState({ candidateName: "", nationality: "", destination: "", service: "short_stay" as VisaService, partnerRef: "", travelDate: "", instructions: "", urgent: false });
  const [consent, setConsent] = useState(false);
  const set = (patch: Partial<typeof form>) => setForm((current) => ({ ...current, ...patch }));
  const create = trpc.visaPartners.spaceCreateDossier.useMutation({ onSuccess: (result) => { toast.success("Dossier confié à 3M", { description: "Ajoutez maintenant les pièces de votre client." }); onCreated(result.id); }, onError: failed("Dossier non envoyé") });
  return (
    <form className="mt-4 space-y-4 rounded-2xl border border-[#0a2b5c]/25 bg-white p-5" data-testid="visa-new-dossier" onSubmit={(event) => { event.preventDefault(); if (consent) create.mutate({ token, clientConsent: true, dossier: { ...form, travelDate: form.travelDate || null } }); }}>
      <h2 className="text-lg font-black text-slate-950">Confier un nouveau dossier</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <div><Label htmlFor="vd-name">Nom complet de votre client</Label><Input id="vd-name" required minLength={3} maxLength={255} className={FIELD} value={form.candidateName} onChange={(event) => set({ candidateName: event.target.value })} /></div>
        <div><Label htmlFor="vd-nationality">Nationalité</Label><Input id="vd-nationality" maxLength={120} className={FIELD} value={form.nationality} onChange={(event) => set({ nationality: event.target.value })} /></div>
        <div><Label htmlFor="vd-destination">Pays de destination</Label><Input id="vd-destination" required minLength={2} maxLength={120} className={FIELD} value={form.destination} onChange={(event) => set({ destination: event.target.value })} /></div>
        <div><Label htmlFor="vd-service">Service demandé</Label><select id="vd-service" className={FIELD} value={form.service} onChange={(event) => set({ service: event.target.value as VisaService })}>{VISA_SERVICES.map((service) => <option key={service} value={service}>{VISA_SERVICE_LABELS[service]}</option>)}</select><p className="mt-1 text-xs text-slate-600">{VISA_SERVICE_HINTS[form.service]}</p></div>
        <div><Label htmlFor="vd-date">Date de départ souhaitée (facultatif)</Label><Input id="vd-date" type="date" className={FIELD} value={form.travelDate} onChange={(event) => set({ travelDate: event.target.value })} /></div>
        <div><Label htmlFor="vd-ref">Votre référence interne (facultatif)</Label><Input id="vd-ref" maxLength={80} className={FIELD} value={form.partnerRef} onChange={(event) => set({ partnerRef: event.target.value })} /></div>
      </div>
      <div><Label htmlFor="vd-notes">Ce que 3M doit savoir (facultatif)</Label><Textarea id="vd-notes" rows={3} maxLength={3000} className="mt-1" value={form.instructions} onChange={(event) => set({ instructions: event.target.value })} placeholder="Refus précédent, rendez-vous déjà pris, contrainte de date…" /></div>
      <label className="flex min-h-11 items-center gap-3 text-sm text-slate-800"><input type="checkbox" className="h-5 w-5" checked={form.urgent} onChange={(event) => set({ urgent: event.target.checked })} />Traitement urgent (majoration prévue par votre contrat)</label>
      <label className="flex min-h-11 items-start gap-3 text-sm text-slate-800"><input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0" checked={consent} onChange={(event) => setConsent(event.target.checked)} data-testid="visa-consent" />Mon client m'a autorisé à transmettre ses données et ses pièces à 3M pour cette démarche.</label>
      <div className="flex flex-wrap gap-2"><Button type="submit" className="min-h-11 bg-[#0a2b5c] text-white hover:bg-[#061a36]" disabled={!consent || create.isPending}>{create.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : null}Envoyer le dossier</Button><Button type="button" variant="ghost" className="min-h-11" onClick={onCancel}>Annuler</Button></div>
    </form>
  );
}

/** Page privée du partenaire (lien personnel) : dossiers confiés à 3M, documents remis et factures. */
export default function VisaPartnerSpace() {
  const token = useMemo(() => (typeof window === "undefined" ? "" : new URLSearchParams(window.location.search).get("token") ?? ""), []);
  const space = trpc.visaPartners.space.useQuery({ token }, { enabled: token.length >= 20, retry: false, refetchOnWindowFocus: false });
  const invoiceLink = trpc.visaPartners.spaceInvoiceUrl.useMutation();
  const [creating, setCreating] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const data = space.data;
  const refresh = () => { void space.refetch(); };

  if (space.isLoading && token.length >= 20) return <main className="min-h-screen bg-slate-50 px-4 py-12"><p className="mx-auto flex max-w-4xl items-center gap-2 text-sm text-slate-700" role="status"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />Chargement de vos dossiers…</p></main>;
  if (!data) return (
    <main className="min-h-screen bg-slate-50 px-4 py-12" data-testid="visa-partner-space">
      <div className="mx-auto max-w-4xl rounded-2xl border border-rose-200 bg-rose-50 p-5 text-rose-950" role="alert"><h1 className="flex items-center gap-2 font-black"><ShieldAlert className="h-5 w-5" aria-hidden="true" />Accès impossible</h1><p className="mt-1 text-sm">{space.error?.message ?? "Ce lien est incomplet. Ouvrez celui que 3M vous a envoyé, ou demandez-en un nouveau."}</p></div>
    </main>
  );
  const waiting = data.dossiers.filter((dossier) => dossier.status === "needs_info").length;
  const balance = data.invoices.reduce((sum, invoice) => sum + invoice.balanceXaf, 0);
  const suspended = data.partner.status !== "active";
  return (
    <main className="min-h-screen bg-slate-50 px-4 py-10" data-testid="visa-partner-space">
      <div className="mx-auto max-w-4xl">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div><h1 className="text-2xl font-black text-slate-950 sm:text-3xl">{data.partner.name}</h1><p className="mt-1 text-sm text-slate-700">Vos dossiers visa confiés à 3M</p></div>
          {!suspended && !creating ? <Button type="button" className="min-h-11 gap-2 bg-[#0a2b5c] text-white hover:bg-[#061a36]" onClick={() => setCreating(true)} data-testid="visa-new"><FilePlus2 className="h-4 w-4" aria-hidden="true" />Confier un dossier</Button> : null}
        </div>
        {suspended ? <p className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-950" role="status">Votre accès est suspendu : vous pouvez consulter vos dossiers et vos factures, mais pas envoyer de nouveau dossier. Contactez 3M.</p> : null}
        {waiting > 0 ? <p className="mt-4 rounded-xl bg-amber-50 p-3 text-sm font-semibold text-amber-950" role="status">{waiting} dossier{waiting > 1 ? "s attendent" : " attend"} un complément de votre part.</p> : null}
        {creating ? <NewDossier token={token} onCancel={() => setCreating(false)} onCreated={(id) => { setCreating(false); setOpen(id); refresh(); }} /> : null}

        <section className="mt-6" aria-labelledby="visa-dossiers-title">
          <h2 id="visa-dossiers-title" className="text-lg font-black text-slate-950">Dossiers ({data.dossiers.length})</h2>
          {data.dossiers.length === 0 ? <p className="mt-2 rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-700">Vous n'avez encore confié aucun dossier. Commencez avec « Confier un dossier » : le nom de votre client, sa destination et le service suffisent, les pièces viennent ensuite.</p>
            : <ul className="mt-2 overflow-hidden rounded-2xl border border-slate-200 bg-white">{data.dossiers.map((dossier) => <DossierItem key={dossier.id} token={token} dossier={dossier} readOnly={suspended} open={open === dossier.id} onToggle={() => setOpen(open === dossier.id ? null : dossier.id)} onChanged={refresh} />)}</ul>}
        </section>

        <section className="mt-8" aria-labelledby="visa-invoices-title">
          <div className="flex flex-wrap items-baseline justify-between gap-2"><h2 id="visa-invoices-title" className="text-lg font-black text-slate-950">Factures</h2>{balance > 0 ? <p className="text-sm text-slate-800">Reste à régler : <strong>{formatXaf(balance)}</strong></p> : null}</div>
          {data.invoices.length === 0 ? <p className="mt-2 text-sm text-slate-700">Aucune facture pour le moment.</p> : (
            <ul className="mt-2 divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white">{data.invoices.map((invoice) => (
              <li key={invoice.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div><p className="font-bold text-slate-950">{invoice.number}</p><p className="text-sm text-slate-700">{formatXaf(invoice.totalXaf)} pour {invoice.dossiers} dossier{invoice.dossiers > 1 ? "s" : ""}, à régler le {day(invoice.dueAt)}</p>{invoice.paidXaf > 0 && invoice.balanceXaf > 0 ? <p className="text-sm text-slate-700">Déjà réglé : {formatXaf(invoice.paidXaf)}</p> : null}</div>
                <div className="flex items-center gap-2"><span className={`rounded-full px-3 py-1 text-xs font-bold ${INVOICE_TONE[invoice.state]}`}>{invoice.stateLabel}</span><Button type="button" variant="outline" className="min-h-11 gap-2" disabled={invoiceLink.isPending} onClick={() => { void openSignedUrl(() => invoiceLink.mutateAsync({ token, invoiceId: invoice.id })).catch(failed("Facture indisponible")); }}><Download className="h-4 w-4" aria-hidden="true" />PDF</Button></div>
              </li>
            ))}</ul>
          )}
        </section>
        <p className="mt-8 text-xs text-slate-600">Lien personnel valable jusqu'au {day(data.partner.accessExpiresAt)}. Ne le transférez pas : il donne accès aux dossiers de vos clients.</p>
      </div>
    </main>
  );
}
