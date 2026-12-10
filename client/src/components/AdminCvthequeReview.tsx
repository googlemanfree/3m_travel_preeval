import { useState } from "react";
import { FileText, Library } from "lucide-react";
import { toast } from "sonner";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "../../../server/routers";
import { trpc } from "@/lib/trpc";
import {
  AVAILABILITY_LABELS,
  CVTHEQUE_CONTRACT_TYPE_LABELS,
  CVTHEQUE_CONTRACT_TYPES,
  CVTHEQUE_STATE_LABELS,
  CVTHEQUE_STATES,
  EDUCATION_LABELS,
  VERIFICATION_FIELDS,
  VERIFICATION_LABELS,
  VERIFICATION_LEVELS,
  WORK_AUTHORIZATION_LABELS,
  type Availability,
  type ContractType,
  type CvthequeState,
  type EducationLevel,
  type VerificationLevels,
  type WorkAuthorization,
} from "@shared/cvtheque";
import { SUMMARY_ACCESS_LABELS, SUMMARY_ACCESS_STATUSES, type SummaryAccessStatus } from "@shared/cvthequeSummaryAccess";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

type Row = inferRouterOutputs<AppRouter>["cvtheque"]["adminQueue"][number];
type SummaryRequestRow = inferRouterOutputs<AppRouter>["cvtheque"]["adminSummaryRequests"][number];
const formatDateTime = (value: Date | string | null) => (value ? new Date(value).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" }) : "—");
const FIELD_LABEL: Record<(typeof VERIFICATION_FIELDS)[number], string> = { skills: "Compétences", experience: "Expérience", education: "Formation", languages: "Langues" };

function ReviewRow({ row, sessionToken, onDone }: { row: Row; sessionToken: string; onDone: () => void }) {
  const [verification, setVerification] = useState<VerificationLevels>(row.verification);
  const [note, setNote] = useState(row.reviewNote ?? "");
  const review = trpc.cvtheque.adminReview.useMutation({
    onSuccess: (result) => { toast.success(`Fiche : ${CVTHEQUE_STATE_LABELS[result.state].fr}`); onDone(); },
    onError: (error) => toast.error("Décision non enregistrée", { description: error.message }),
  });
  const savedContracts: ContractType[] = row.contractTypes ?? [];
  const [contracts, setContracts] = useState<ContractType[]>(savedContracts);
  const contractsChanged = contracts.join(",") !== savedContracts.join(",");
  const saveContracts = trpc.cvtheque.adminSetContractTypes.useMutation({
    onSuccess: () => { toast.success("Types de contrat enregistrés"); onDone(); },
    onError: (error) => toast.error("Types de contrat non enregistrés", { description: error.message }),
  });
  const eligible = row.placementConsentGranted && row.summaryApproved;
  const decide = (decision: "publish" | "reject" | "request_changes" | "unpublish") => review.mutate({ sessionToken, id: row.id, decision, verification: decision === "publish" ? verification : undefined, note: note || undefined });

  return (
    <li className="rounded-xl border border-slate-200 p-4" data-testid="cvtheque-review-row">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-bold text-slate-950">{row.candidateName} <span className="text-sm font-normal text-slate-500">· {row.profileCode} · candidat #{row.candidateId}</span></p>
        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-800">{CVTHEQUE_STATE_LABELS[row.visibilityState as CvthequeState].fr}</span>
      </div>
      <p className="mt-1 text-sm text-slate-700"><strong>{row.jobTitle ?? "—"}</strong> · {row.experienceYears ?? "?"} an(s) · {row.skills.join(", ") || "aucune compétence"}</p>
      <p className="text-xs text-slate-600">Langues : {row.languages.join(", ") || "—"} · Disponibilité : {row.availability ? AVAILABILITY_LABELS[row.availability as Availability]?.fr : "—"} · Résidence : {row.residenceCountry ?? "—"} · Destinations : {row.destinations.join(", ") || "—"} · Formation : {row.educationLevel ? EDUCATION_LABELS[row.educationLevel as EducationLevel]?.fr : "non précisée"}</p>
      <p className="text-xs text-slate-600">Autorisation de travail : {WORK_AUTHORIZATION_LABELS[row.workAuthorization as WorkAuthorization]?.fr} (déclarée par le candidat)</p>
      <div className="mt-2 rounded-lg border border-slate-200 bg-slate-50 p-2 text-xs" data-testid="cvtheque-admin-contracts">
        <p className="font-semibold text-slate-800">Contrats acceptés : {savedContracts.length ? savedContracts.map((type) => CVTHEQUE_CONTRACT_TYPE_LABELS[type]).join(", ") : "non précisé"}</p>
        <div className="mt-1 flex flex-wrap items-center gap-3">
          {CVTHEQUE_CONTRACT_TYPES.map((type) => <label key={type} className="flex items-center gap-1 text-slate-700"><input type="checkbox" checked={contracts.includes(type)} onChange={(event) => setContracts((current) => CVTHEQUE_CONTRACT_TYPES.filter((item) => item === type ? event.target.checked : current.includes(item)))} />{CVTHEQUE_CONTRACT_TYPE_LABELS[type]}</label>)}
          <Button type="button" size="sm" variant="outline" className="h-7 text-xs" disabled={!contractsChanged || saveContracts.isPending} onClick={() => saveContracts.mutate({ sessionToken, id: row.id, contractTypes: contracts })} data-testid="cvtheque-admin-contracts-save">{saveContracts.isPending ? "Enregistrement…" : "Enregistrer les contrats"}</Button>
        </div>
      </div>
      <p className={`mt-1 text-xs font-semibold ${eligible ? "text-emerald-700" : "text-amber-800"}`}>{row.placementConsentGranted ? "✔ Partage anonymisé autorisé" : "✘ Partage anonymisé non autorisé"} · {row.summaryApproved ? "✔ Résumé approuvé" : "✘ Résumé non approuvé"}</p>
      {(row.visibilityState === "pending_review" || row.visibilityState === "published") && (
        <div className="mt-3 grid gap-2 sm:grid-cols-4" aria-label="Niveau de vérification">
          {VERIFICATION_FIELDS.map((field) => (
            <label key={field} className="text-xs font-semibold text-slate-800">{FIELD_LABEL[field]}
              <select value={verification[field]} onChange={(event) => setVerification((current) => ({ ...current, [field]: event.target.value as VerificationLevels[typeof field] }))} className="mt-1 h-9 w-full rounded-md border border-slate-300 bg-white px-1 text-xs">
                {VERIFICATION_LEVELS.map((level) => <option key={level} value={level}>{VERIFICATION_LABELS[level].fr}</option>)}
              </select>
            </label>
          ))}
          <p className="text-xs text-slate-500 sm:col-span-4">« Pièce examinée » et « Vérifié par 3M » ne doivent être choisis que si l’examen a réellement eu lieu. « Déclaré » reste le niveau par défaut.</p>
        </div>
      )}
      <Textarea value={note} onChange={(event) => setNote(event.target.value)} maxLength={1500} placeholder="Motif ou message au candidat (obligatoire pour refuser, demander des modifications ou retirer)" aria-label="Motif de la décision" className="mt-3 min-h-16" />
      <div className="mt-2 flex flex-wrap gap-2">
        {row.visibilityState === "pending_review" && <Button type="button" size="sm" disabled={review.isPending || !eligible} onClick={() => decide("publish")} className="bg-emerald-700 text-white hover:bg-emerald-800" data-testid="cvtheque-publish">Publier</Button>}
        {row.visibilityState === "pending_review" && <Button type="button" size="sm" variant="outline" disabled={review.isPending || !note.trim()} onClick={() => decide("request_changes")}>Demander des modifications</Button>}
        {row.visibilityState === "pending_review" && <Button type="button" size="sm" variant="outline" className="border-rose-300 text-rose-900" disabled={review.isPending || !note.trim()} onClick={() => decide("reject")}>Refuser</Button>}
        {row.visibilityState === "published" && <Button type="button" size="sm" variant="outline" className="border-rose-300 text-rose-900" disabled={review.isPending || !note.trim()} onClick={() => decide("unpublish")}>Retirer de la CVthèque</Button>}
      </div>
    </li>
  );
}

function SummaryRequestRow({ row, sessionToken, onDone }: { row: SummaryRequestRow; sessionToken: string; onDone: () => void }) {
  const [note, setNote] = useState("");
  const review = trpc.cvtheque.adminReviewSummaryRequest.useMutation({
    onSuccess: (result) => { toast.success(`Demande : ${SUMMARY_ACCESS_LABELS[result.status].fr}`); setNote(""); onDone(); },
    onError: (error) => toast.error("Décision non enregistrée", { description: error.message }),
  });
  const ready = row.flags.cvthequeVisible && row.flags.pdfShareConsent && row.flags.summaryApproved && row.flags.hasValidatedPdf;
  const decide = (decision: "approve" | "reject" | "revoke") => review.mutate({ sessionToken, id: row.id, decision, note: note.trim() || undefined });
  const check = (ok: boolean, label: string) => <span className={ok ? "text-emerald-700" : "text-amber-800"}>{ok ? "✔" : "✘"} {label}</span>;
  return (
    <li className="rounded-xl border border-slate-200 p-4" data-testid="cvtheque-summary-request-row">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-bold text-slate-950">{row.organizationName}{row.organizationCountry ? ` (${row.organizationCountry})` : ""} <span className="text-sm font-normal text-slate-500">→ {row.candidateName} · {row.profileCode} · candidat #{row.candidateId}</span></p>
        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-800">{SUMMARY_ACCESS_LABELS[row.status].fr}</span>
      </div>
      <p className="mt-1 text-xs text-slate-600">Demandé par {row.requestedByName ?? "un recruteur"} le {formatDateTime(row.createdAt)}{row.reviewedAt ? ` · Décision ${formatDateTime(row.reviewedAt)} par ${row.reviewedByName ?? "3M"}` : ""}</p>
      {row.requestMessage && <p className="mt-1 rounded-lg bg-slate-50 p-2 text-sm text-slate-800">« {row.requestMessage} »</p>}
      <p className="mt-1 flex flex-wrap gap-3 text-xs font-semibold">{check(row.flags.cvthequeVisible, "Publié en CVthèque")}{check(row.flags.pdfShareConsent, "Accord du candidat pour la fiche PDF")}{check(row.flags.summaryApproved && row.flags.hasValidatedPdf, "Fiche synthèse validée")}</p>
      {row.reviewNote && <p className="mt-1 text-xs text-slate-600">Motif enregistré : {row.reviewNote}</p>}
      <div className="mt-2 text-xs text-slate-700" data-testid="cvtheque-summary-downloads">
        <p className="font-semibold">Téléchargements : {row.downloadCount}{row.candidateNotifiedAt ? ` · candidat prévenu le ${formatDateTime(row.candidateNotifiedAt)}` : ""}</p>
        {row.downloads.length > 0 && <ul className="mt-1 space-y-0.5">{row.downloads.map((download) => <li key={download.id}>{formatDateTime(download.createdAt)} — {download.accountName ?? "recruteur"} ({download.locale.toUpperCase()})</li>)}</ul>}
      </div>
      <Textarea value={note} onChange={(event) => setNote(event.target.value)} maxLength={1500} placeholder="Motif interne (obligatoire pour refuser ou retirer ; jamais montré au recruteur)" aria-label="Motif de la décision" className="mt-3 min-h-14" />
      <div className="mt-2 flex flex-wrap gap-2">
        {(row.status === "pending" || row.status === "rejected" || row.status === "revoked") && <Button type="button" size="sm" disabled={review.isPending || !ready} onClick={() => decide("approve")} className="bg-emerald-700 text-white hover:bg-emerald-800" data-testid="cvtheque-summary-approve">Autoriser le téléchargement</Button>}
        {row.status === "pending" && <Button type="button" size="sm" variant="outline" className="border-rose-300 text-rose-900" disabled={review.isPending || !note.trim()} onClick={() => decide("reject")}>Refuser</Button>}
        {row.status === "approved" && <Button type="button" size="sm" variant="outline" className="border-rose-300 text-rose-900" disabled={review.isPending || !note.trim()} onClick={() => decide("revoke")}>Retirer l’accès</Button>}
      </div>
    </li>
  );
}

/** Demandes de fiche synthèse depuis la CVthèque : 3M autorise organisation par organisation, chaque téléchargement est tracé. */
export function AdminCvthequeSummaryRequests({ sessionToken }: { sessionToken: string }) {
  const query = trpc.cvtheque.adminSummaryRequests.useQuery({ sessionToken }, { enabled: Boolean(sessionToken), retry: false });
  const [filter, setFilter] = useState<"all" | SummaryAccessStatus>("pending");
  const rows = (query.data ?? []).filter((row) => filter === "all" || row.status === filter);
  const count = (status: SummaryAccessStatus) => (query.data ?? []).filter((row) => row.status === status).length;
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5" aria-labelledby="admin-cvtheque-summary-title" data-testid="admin-cvtheque-summary-requests">
      <h2 id="admin-cvtheque-summary-title" className="flex items-center gap-2 text-lg font-black text-slate-950"><FileText className="h-5 w-5 text-sky-700" aria-hidden="true" />CVthèque — demandes de fiches synthèse</h2>
      <p className="mt-1 text-sm text-slate-600">Un recruteur validé ne télécharge la fiche synthèse (FR ou EN, sans téléphone ni e-mail du candidat) qu’après votre autorisation. L’autorisation exige l’accord du candidat pour la fiche PDF et la double authentification de l’administrateur. Le candidat est prévenu au premier téléchargement de chaque organisation.</p>
      {query.error && <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950" role="status">{query.error.message}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        {SUMMARY_ACCESS_STATUSES.map((status) => <button key={status} type="button" onClick={() => setFilter(filter === status ? "all" : status)} aria-pressed={filter === status} className={`rounded-full border px-3 py-1 text-xs font-bold ${filter === status ? "border-sky-600 bg-sky-50 text-sky-950" : "border-slate-200 text-slate-700"}`}>{SUMMARY_ACCESS_LABELS[status].fr} · {count(status)}</button>)}
      </div>
      <ul className="mt-4 space-y-3">
        {rows.map((row) => <SummaryRequestRow key={`${row.id}-${row.updatedAt}`} row={row} sessionToken={sessionToken} onDone={() => void query.refetch()} />)}
        {!query.isLoading && rows.length === 0 && <li className="rounded-xl border border-dashed border-slate-300 p-4 text-sm text-slate-600">Aucune demande dans cet état.</li>}
      </ul>
    </section>
  );
}

/** Examen administrateur des fiches avant publication : consentement, résumé approuvé, niveaux de vérification honnêtes. */
export function AdminCvthequeReview({ sessionToken }: { sessionToken: string }) {
  const queue = trpc.cvtheque.adminQueue.useQuery({ sessionToken }, { enabled: Boolean(sessionToken), retry: false });
  const [filter, setFilter] = useState<"all" | CvthequeState>("pending_review");
  const rows = (queue.data ?? []).filter((row) => filter === "all" || row.visibilityState === filter);
  const count = (state: CvthequeState) => (queue.data ?? []).filter((row) => row.visibilityState === state).length;
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5" aria-labelledby="admin-cvtheque-title" data-testid="admin-cvtheque-review">
      <h2 id="admin-cvtheque-title" className="flex items-center gap-2 text-lg font-black text-slate-950"><Library className="h-5 w-5 text-sky-700" aria-hidden="true" />CVthèque — examen avant publication</h2>
      <p className="mt-1 text-sm text-slate-600">Une fiche n’est visible des employeurs que si le candidat a autorisé la diffusion, que son résumé est approuvé et que vous l’avez publiée. La publication exige la double authentification de l’administrateur.</p>
      {queue.error && <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950" role="status">{queue.error.message}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        {CVTHEQUE_STATES.map((state) => <button key={state} type="button" onClick={() => setFilter(filter === state ? "all" : state)} aria-pressed={filter === state} className={`rounded-full border px-3 py-1 text-xs font-bold ${filter === state ? "border-sky-600 bg-sky-50 text-sky-950" : "border-slate-200 text-slate-700"}`}>{CVTHEQUE_STATE_LABELS[state].fr} · {count(state)}</button>)}
      </div>
      <ul className="mt-4 space-y-3">
        {rows.map((row) => <ReviewRow key={`${row.id}-${row.updatedAt}`} row={row} sessionToken={sessionToken} onDone={() => void queue.refetch()} />)}
        {!queue.isLoading && rows.length === 0 && <li className="rounded-xl border border-dashed border-slate-300 p-4 text-sm text-slate-600">Aucune fiche dans cet état.</li>}
      </ul>
    </section>
  );
}
