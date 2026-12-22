import { useState } from "react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { trpc } from "@/lib/trpc";
import { CONSENT_CHANNEL_LABELS } from "@shared/testimonialConsent";
import {
  CONSENT_CHANNELS,
  TRUST_NAME_DISPLAYS,
  TRUST_NAME_DISPLAY_LABELS,
  TRUST_PAGE_PATHS,
  TRUST_PARTNER_TYPES,
  TRUST_PARTNER_TYPE_LABELS,
  TRUST_RESULT_TYPES,
  TRUST_RESULT_TYPE_LABELS,
  TRUST_TEXT_LIMITS as L,
  type ConsentChannel,
  type TrustNameDisplay,
  type TrustProofKind,
} from "@shared/trustProofs";

type FormState = {
  id?: number;
  kind: TrustProofKind;
  category: string;
  subjectName: string;
  nameDisplay: TrustNameDisplay;
  destination: string;
  detailFr: string;
  detailEn: string;
  quoteFr: string;
  quoteEn: string;
  resultMonth: string;
  logoUrl: string;
  website: string;
  logoConsent: boolean;
  consentChannel: ConsentChannel;
  consentDate: string;
  consentProof: string;
  dossierReference: string;
  attestation: boolean;
  sortOrder: number;
};

const EMPTY: FormState = {
  kind: "result", category: "visa_obtained", subjectName: "", nameDisplay: "first_name_initial", destination: "", detailFr: "", detailEn: "",
  quoteFr: "", quoteEn: "", resultMonth: "", logoUrl: "", website: "", logoConsent: false, consentChannel: "whatsapp", consentDate: "",
  consentProof: "", dossierReference: "", attestation: false, sortOrder: 0,
};

const STATUS_BADGES: Record<string, { label: string; className: string }> = {
  draft: { label: "Brouillon (non visible)", className: "bg-amber-100 text-amber-800" },
  published: { label: "Publié sur la page", className: "bg-green-100 text-green-800" },
  withdrawn: { label: "Retiré", className: "bg-gray-200 text-gray-600" },
};

const input = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm";

/**
 * Gestion des éléments de la page « Preuves et confiance » : résultats de candidats et partenaires cités.
 * Chaque élément exige la preuve de l'accord écrit ; il est créé en brouillon et n'apparaît qu'après publication.
 */
export default function AdminTrustProofsPanel({ sessionToken }: { sessionToken: string }) {
  const [form, setForm] = useState<FormState | null>(null);
  const list = trpc.trustProofs.adminList.useQuery({ sessionToken }, { enabled: Boolean(sessionToken) });
  const onError = (error: { message: string }) => toast.error(error.message);
  const create = trpc.trustProofs.adminCreate.useMutation({ onSuccess: (data) => { toast.success(data.message); setForm(null); void list.refetch(); }, onError });
  const update = trpc.trustProofs.adminUpdate.useMutation({ onSuccess: (data) => { toast.success(data.message); setForm(null); void list.refetch(); }, onError });
  const setStatus = trpc.trustProofs.adminSetStatus.useMutation({ onSuccess: () => { toast.success("Statut mis à jour."); void list.refetch(); }, onError });
  const remove = trpc.trustProofs.adminDelete.useMutation({ onSuccess: () => { toast.success("Élément supprimé."); void list.refetch(); }, onError });

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((current) => (current ? { ...current, [key]: value } : current));

  const submit = () => {
    if (!form) return;
    if (!form.attestation) { toast.error("Cochez l'attestation : l'accord écrit doit exister et être conservé."); return; }
    const payload = {
      sessionToken,
      kind: form.kind,
      category: form.category,
      subjectName: form.subjectName,
      nameDisplay: form.nameDisplay,
      destination: form.destination || undefined,
      detailFr: form.detailFr || undefined,
      detailEn: form.detailEn || undefined,
      quoteFr: form.quoteFr || undefined,
      quoteEn: form.quoteEn || undefined,
      resultMonth: form.resultMonth || undefined,
      logoUrl: form.kind === "partner" ? form.logoUrl || undefined : undefined,
      website: form.kind === "partner" ? form.website || undefined : undefined,
      logoConsent: form.kind === "partner" && form.logoConsent,
      consentChannel: form.consentChannel,
      consentDate: form.consentDate,
      consentProof: form.consentProof,
      dossierReference: form.dossierReference || undefined,
      attestation: true as const,
      sortOrder: form.sortOrder,
    };
    if (form.id) update.mutate({ ...payload, id: form.id });
    else create.mutate(payload);
  };

  const items = list.data ?? [];

  return (
    <Card className="mb-6 border-blue-200 bg-white p-5" data-testid="admin-trust-proofs">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-lg font-black text-slate-950">Page « Preuves et confiance »</h2>
          <p className="mt-1 text-sm text-slate-600">
            Résultats de candidats et partenaires cités sur <a href={TRUST_PAGE_PATHS.fr} target="_blank" rel="noreferrer" className="font-bold text-blue-700 underline">{TRUST_PAGE_PATHS.fr}</a> et <a href={TRUST_PAGE_PATHS.en} target="_blank" rel="noreferrer" className="font-bold text-blue-700 underline">{TRUST_PAGE_PATHS.en}</a>.
            Uniquement des faits réels, avec l'accord écrit de la personne ou de l'organisation. Les avis clients publiés ci-dessous y apparaissent aussi.
          </p>
        </div>
        {!form && (
          <div className="flex flex-wrap gap-2 sm:shrink-0">
            <Button size="sm" onClick={() => setForm({ ...EMPTY })} data-testid="trust-add-result">Ajouter un résultat</Button>
            <Button size="sm" variant="outline" onClick={() => setForm({ ...EMPTY, kind: "partner", category: "employer" })} data-testid="trust-add-partner">Ajouter un partenaire</Button>
          </div>
        )}
      </div>

      {form && (
        <div className="mt-4 grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm" data-testid="trust-form">
          <p className="font-bold text-slate-900">{form.id ? "Modifier" : "Nouveau"} · {form.kind === "result" ? "résultat de candidat" : "partenaire cité"}</p>
          <label className="grid gap-1">
            <span className="font-semibold">{form.kind === "result" ? "Type de résultat" : "Type d'organisation"}</span>
            <select className={input} value={form.category} onChange={(event) => set("category", event.target.value)}>
              {form.kind === "result"
                ? TRUST_RESULT_TYPES.map((type) => <option key={type} value={type}>{TRUST_RESULT_TYPE_LABELS[type].fr}</option>)
                : TRUST_PARTNER_TYPES.map((type) => <option key={type} value={type}>{TRUST_PARTNER_TYPE_LABELS[type].fr}</option>)}
            </select>
          </label>
          <label className="grid gap-1">
            <span className="font-semibold">{form.kind === "result" ? "Nom complet du candidat (jamais affiché en entier)" : "Nom de l'organisation (affiché)"}</span>
            <input className={input} value={form.subjectName} maxLength={L.name} onChange={(event) => set("subjectName", event.target.value)} />
          </label>
          {form.kind === "result" && (
            <label className="grid gap-1">
              <span className="font-semibold">Affichage du nom (selon l'accord du candidat)</span>
              <select className={input} value={form.nameDisplay} onChange={(event) => set("nameDisplay", event.target.value as TrustNameDisplay)}>
                {TRUST_NAME_DISPLAYS.map((display) => <option key={display} value={display}>{TRUST_NAME_DISPLAY_LABELS[display]}</option>)}
              </select>
            </label>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1"><span className="font-semibold">Pays / destination</span><input className={input} value={form.destination} maxLength={L.destination} onChange={(event) => set("destination", event.target.value)} /></label>
            <label className="grid gap-1"><span className="font-semibold">{form.kind === "result" ? "Mois du résultat (AAAA-MM) *" : "Début du partenariat (AAAA-MM, facultatif)"}</span><input className={input} value={form.resultMonth} placeholder="2026-11" maxLength={7} onChange={(event) => set("resultMonth", event.target.value)} /></label>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1"><span className="font-semibold">Détail en français (facultatif)</span><input className={input} value={form.detailFr} maxLength={L.detail} placeholder={form.kind === "result" ? "Ex. : visa de travail, secteur santé" : "Ex. : recrutement de soignants"} onChange={(event) => set("detailFr", event.target.value)} /></label>
            <label className="grid gap-1"><span className="font-semibold">Détail en anglais (facultatif)</span><input className={input} value={form.detailEn} maxLength={L.detail} onChange={(event) => set("detailEn", event.target.value)} /></label>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1"><span className="font-semibold">Propos exacts en français (facultatif)</span><textarea className={input} rows={3} value={form.quoteFr} maxLength={L.quote} onChange={(event) => set("quoteFr", event.target.value)} /></label>
            <label className="grid gap-1"><span className="font-semibold">Propos en anglais (facultatif, traduction relue)</span><textarea className={input} rows={3} value={form.quoteEn} maxLength={L.quote} onChange={(event) => set("quoteEn", event.target.value)} /></label>
          </div>
          {form.kind === "partner" && (
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="grid gap-1"><span className="font-semibold">Site officiel (https://, facultatif)</span><input className={input} value={form.website} maxLength={L.website} onChange={(event) => set("website", event.target.value)} /></label>
              <label className="grid gap-1"><span className="font-semibold">Logo (adresse https://, facultatif)</span><input className={input} value={form.logoUrl} maxLength={500} onChange={(event) => set("logoUrl", event.target.value)} /></label>
              <label className="flex items-start gap-2 sm:col-span-2"><input type="checkbox" className="mt-1" checked={form.logoConsent} onChange={(event) => set("logoConsent", event.target.checked)} /><span>L'accord écrit autorise expressément la publication du logo.</span></label>
            </div>
          )}
          <div className="grid gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3 sm:grid-cols-2">
            <p className="font-bold text-amber-900 sm:col-span-2">Preuve de l'accord écrit (obligatoire, jamais affichée)</p>
            <label className="grid gap-1"><span className="font-semibold">Canal de l'accord</span>
              <select className={input} value={form.consentChannel} onChange={(event) => set("consentChannel", event.target.value as ConsentChannel)}>
                {CONSENT_CHANNELS.map((channel) => <option key={channel} value={channel}>{CONSENT_CHANNEL_LABELS[channel]}</option>)}
              </select>
            </label>
            <label className="grid gap-1"><span className="font-semibold">Date de l'accord (AAAA-MM-JJ)</span><input className={input} value={form.consentDate} placeholder="2026-12-01" maxLength={10} onChange={(event) => set("consentDate", event.target.value)} /></label>
            <label className="grid gap-1 sm:col-span-2"><span className="font-semibold">Où la preuve est conservée (10 caractères min.)</span><input className={input} value={form.consentProof} maxLength={L.proof} placeholder="Ex. : capture WhatsApp du 01/12 classée dans le dossier 3M-2026-…" onChange={(event) => set("consentProof", event.target.value)} /></label>
            <label className="grid gap-1"><span className="font-semibold">Référence du dossier (facultatif)</span><input className={input} value={form.dossierReference} maxLength={60} onChange={(event) => set("dossierReference", event.target.value)} /></label>
            <label className="grid gap-1"><span className="font-semibold">Ordre d'affichage (0 = en premier)</span><input className={input} type="number" min={0} max={999} value={form.sortOrder} onChange={(event) => set("sortOrder", Number(event.target.value) || 0)} /></label>
            <label className="flex items-start gap-2 sm:col-span-2"><input type="checkbox" className="mt-1" checked={form.attestation} onChange={(event) => set("attestation", event.target.checked)} data-testid="trust-attestation" /><span>J'atteste que cet élément est réel et que l'accord écrit de la personne ou de l'organisation existe et est conservé.</span></label>
          </div>
          <div className="flex gap-2">
            <Button onClick={submit} disabled={create.isPending || update.isPending}>{form.id ? "Enregistrer (repasse en brouillon si publié)" : "Enregistrer en brouillon"}</Button>
            <Button variant="outline" onClick={() => setForm(null)}>Annuler</Button>
          </div>
        </div>
      )}

      <div className="mt-4 space-y-3">
        {list.isLoading ? <p className="text-sm text-slate-500">Chargement…</p> : items.length === 0 ? (
          <p className="text-sm text-slate-600" data-testid="trust-admin-empty">Aucun élément pour l'instant : la page publique affiche des emplacements vides, sans exemple inventé.</p>
        ) : items.map((item) => {
          const badge = STATUS_BADGES[item.status] ?? STATUS_BADGES.draft;
          const typeLabel = item.kind === "result"
            ? TRUST_RESULT_TYPE_LABELS[item.category as keyof typeof TRUST_RESULT_TYPE_LABELS]?.fr
            : TRUST_PARTNER_TYPE_LABELS[item.category as keyof typeof TRUST_PARTNER_TYPE_LABELS]?.fr;
          return (
            <div key={item.id} className="rounded-xl border border-slate-200 p-3 text-sm" data-testid={`trust-item-${item.id}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-bold text-slate-900">{item.subjectName} <span className="font-normal text-slate-500">· affiché « {item.publicPreview} » · {typeLabel}{item.destination ? ` · ${item.destination}` : ""}{item.resultMonth ? ` · ${item.resultMonth}` : ""}</span></p>
                <Badge className={badge.className}>{badge.label}</Badge>
              </div>
              <p className="mt-1 text-xs text-slate-500">Accord : {CONSENT_CHANNEL_LABELS[item.consentChannel as ConsentChannel] ?? item.consentChannel} du {item.consentDate} · {item.consentProof}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {item.status !== "published" && <Button size="sm" onClick={() => setStatus.mutate({ sessionToken, id: item.id, status: "published" })}>Publier</Button>}
                {item.status === "published" && <Button size="sm" variant="outline" onClick={() => setStatus.mutate({ sessionToken, id: item.id, status: "withdrawn" })}>Retirer de la page</Button>}
                <Button size="sm" variant="outline" onClick={() => setForm({
                  id: item.id, kind: item.kind as TrustProofKind, category: item.category, subjectName: item.subjectName, nameDisplay: item.nameDisplay as TrustNameDisplay,
                  destination: item.destination ?? "", detailFr: item.detailFr ?? "", detailEn: item.detailEn ?? "", quoteFr: item.quoteFr ?? "", quoteEn: item.quoteEn ?? "",
                  resultMonth: item.resultMonth ?? "", logoUrl: item.logoUrl ?? "", website: item.website ?? "", logoConsent: item.logoConsent,
                  consentChannel: item.consentChannel as ConsentChannel, consentDate: item.consentDate, consentProof: item.consentProof, dossierReference: item.dossierReference ?? "",
                  attestation: false, sortOrder: item.sortOrder,
                })}>Modifier</Button>
                {item.status !== "published" && <Button size="sm" variant="ghost" className="text-rose-700" onClick={() => remove.mutate({ sessionToken, id: item.id })}>Supprimer (accord retiré)</Button>}
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}
