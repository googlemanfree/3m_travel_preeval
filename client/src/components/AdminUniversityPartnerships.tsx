import { useState } from "react";
import { Building2, Plus, Save } from "lucide-react";
import { toast } from "sonner";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "../../../server/routers";
import { trpc } from "@/lib/trpc";
import {
  UNIVERSITY_INSTITUTION_KIND_LABELS,
  UNIVERSITY_REQUEST_STATUSES,
  UNIVERSITY_REQUEST_STATUS_LABELS,
  type UniversityInstitutionKind,
  type UniversityRequestStatus,
} from "@shared/universityPartnership";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AdminUniversityPartnerLink } from "./AdminUniversityPartnerLink";

type Requests = inferRouterOutputs<AppRouter>["universityPartnership"]["adminList"];
type DirectRequests = inferRouterOutputs<AppRouter>["studyCatalog"]["adminDirectAdmissionRequests"];
const selectClass = "mt-1 h-10 w-full rounded-md border border-slate-300 bg-white px-2 text-sm";
const day = (value: string | null) => (value ? new Date(value).toLocaleDateString("fr-FR") : "");

/**
 * Demandes de partenariat des établissements (page /universites-partenaires). Une demande ne publie rien :
 * « Créer la fiche catalogue » ouvre un brouillon dans le catalogue études ; « Partenaire actif » marque la fiche reliée
 * partenaire (si l'établissement a autorisé sa présentation). La vitrine n'affiche que les fiches publiées.
 */
export function AdminUniversityPartnerships({ sessionToken }: { sessionToken: string }) {
  const utils = trpc.useUtils();
  const [filter, setFilter] = useState<UniversityRequestStatus | "">("");
  const list = trpc.universityPartnership.adminList.useQuery({ sessionToken, status: filter || undefined }, { enabled: Boolean(sessionToken), retry: false });
  const refresh = () => { void utils.universityPartnership.adminList.invalidate(); void utils.studyCatalog.adminTree.invalidate(); };
  const rows = (list.data ?? []) as Requests;
  const open = rows.filter((row) => ["submitted", "in_review", "agreement_in_progress"].includes(row.status)).length;
  return (
    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5" aria-labelledby="admin-university-requests-title" data-testid="admin-university-partnerships">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="admin-university-requests-title" className="flex items-center gap-2 text-lg font-black text-slate-950"><Building2 className="h-5 w-5 text-indigo-700" aria-hidden="true" />Demandes de partenariat des universités <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-xs text-indigo-900">{open}</span></h2>
          <p className="mt-1 max-w-3xl text-sm text-slate-600">Vérifiez l'établissement (enregistrement, accréditation, contact des admissions), créez sa fiche catalogue en brouillon, complétez-la puis publiez-la. Seules les fiches publiées et reliées à une demande « Partenaire actif » apparaissent dans la vitrine.</p>
        </div>
        <label className="text-xs font-semibold text-slate-700">Statut<select className={selectClass} value={filter} onChange={(event) => setFilter(event.target.value as UniversityRequestStatus | "")}><option value="">Tous</option>{UNIVERSITY_REQUEST_STATUSES.map((status) => <option key={status} value={status}>{UNIVERSITY_REQUEST_STATUS_LABELS[status].fr}</option>)}</select></label>
      </div>
      {list.error ? <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900" role="alert">{list.error.message}</p> : null}
      <ul className="space-y-3">
        {rows.map((row) => <RequestRow key={row.id} sessionToken={sessionToken} row={row} onChanged={refresh} />)}
        {!list.isLoading && rows.length === 0 ? <li className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">Aucune demande {filter ? "à ce statut" : "pour le moment"}.</li> : null}
      </ul>
    </section>
  );
}

function RequestRow({ sessionToken, row, onChanged }: { sessionToken: string; row: Requests[number]; onChanged: () => void }) {
  const [status, setStatus] = useState<UniversityRequestStatus>(row.status);
  const [note, setNote] = useState(row.adminNote ?? "");
  const fail = (title: string) => (error: { message: string }) => toast.error(title, { description: error.message });
  const save = trpc.universityPartnership.adminUpdate.useMutation({ onSuccess: (result) => { toast.success(result.agencyRelation === "partner" ? "Enregistré : la fiche reliée est marquée partenaire" : "Demande mise à jour"); onChanged(); }, onError: fail("Mise à jour impossible") });
  const draft = trpc.universityPartnership.adminCreateInstitutionDraft.useMutation({ onSuccess: (result) => { toast.success(result.created ? `Fiche catalogue n° ${result.institutionId} créée en brouillon` : "Fiche déjà reliée"); onChanged(); }, onError: fail("Création impossible") });
  return (
    <li className="rounded-xl border border-slate-200 p-4 text-sm" data-testid={`admin-university-request-${row.id}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-black text-slate-950">{row.institutionName} <span className="font-normal text-slate-500">· {row.reference}</span></p>
          <p className="text-xs text-slate-600">{[UNIVERSITY_INSTITUTION_KIND_LABELS[row.institutionKind as UniversityInstitutionKind]?.fr, row.publicPrivate === "public" ? "Public" : row.publicPrivate === "private" ? "Privé" : null, row.city, row.countryName].filter(Boolean).join(" · ")}{row.website ? <> · <a href={row.website} target="_blank" rel="noopener noreferrer" className="underline">site</a></> : null}</p>
          <p className="text-xs text-slate-600">{row.contactName}{row.contactRole ? ` (${row.contactRole})` : ""} · {row.email}{row.phone ? ` · ${row.phone}` : ""} · reçue le {day(row.createdAt)} · {row.locale === "en" ? "anglais" : "français"}</p>
        </div>
        <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-xs font-bold text-indigo-900">{row.statusLabel}</span>
      </div>
      <p className="mt-2 text-xs text-slate-700"><strong>Collaboration :</strong> {row.interestLabels.join(" · ")}</p>
      {row.programs ? <p className="mt-1 whitespace-pre-line text-xs text-slate-700"><strong>Programmes :</strong> {row.programs}</p> : null}
      {row.intakes ? <p className="mt-1 text-xs text-slate-700"><strong>Rentrées :</strong> {row.intakes}</p> : null}
      {row.message ? <p className="mt-1 whitespace-pre-line text-xs italic text-slate-600">« {row.message} »</p> : null}
      <p className="mt-1 text-xs text-slate-600">Présentation aux candidats autorisée : <strong>{row.displayConsent ? "oui" : "non (la fiche restera « référencée »)"}</strong></p>
      <div className="mt-3 grid gap-2 sm:grid-cols-[200px_1fr_auto] sm:items-end">
        <label className="text-xs font-semibold text-slate-700">Statut<select className={selectClass} value={status} onChange={(event) => setStatus(event.target.value as UniversityRequestStatus)}>{UNIVERSITY_REQUEST_STATUSES.map((item) => <option key={item} value={item}>{UNIVERSITY_REQUEST_STATUS_LABELS[item].fr}</option>)}</select></label>
        <label className="text-xs font-semibold text-slate-700">Note interne<Input className="mt-1" maxLength={2000} value={note} onChange={(event) => setNote(event.target.value)} /></label>
        <Button type="button" size="sm" disabled={save.isPending} onClick={() => save.mutate({ sessionToken, id: row.id, status, adminNote: note || null, linkedInstitutionId: row.linkedInstitutionId })}><Save className="mr-1 h-4 w-4" aria-hidden="true" />Enregistrer</Button>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-600">
        {row.linkedInstitutionId
          ? <span>Fiche catalogue reliée : n° {row.linkedInstitutionId} (onglet « Écoles, rentrées et candidatures études », pays {row.countryName}).</span>
          : <Button type="button" size="sm" variant="outline" disabled={draft.isPending} onClick={() => draft.mutate({ sessionToken, id: row.id })}><Plus className="mr-1 h-4 w-4" aria-hidden="true" />Créer la fiche catalogue (brouillon)</Button>}
      </div>
      <AdminUniversityPartnerLink sessionToken={sessionToken} requestId={row.id} eligible={Boolean(row.linkedInstitutionId) && (row.status === "agreement_in_progress" || row.status === "active")} />
    </li>
  );
}

/** Demandes d'admission envoyées sans compte depuis la vitrine : fiches candidat ouvertes dans le tableau des évaluations. */
export function AdminDirectAdmissionRequests({ sessionToken }: { sessionToken: string }) {
  const utils = trpc.useUtils();
  const list = trpc.studyCatalog.adminDirectAdmissionRequests.useQuery({ sessionToken }, { enabled: Boolean(sessionToken), retry: false });
  const rows = (list.data ?? []) as DirectRequests;
  const convert = trpc.studyCatalog.adminConvertAdmissionRequest.useMutation({
    onSuccess: (result) => {
      toast.success(result.alreadyTracked ? "Cette demande était déjà suivie" : "Candidature suivie ouverte", { description: result.alreadyTracked ? undefined : result.candidateEmailed ? "Le candidat est prévenu dans son espace et par e-mail." : "Le candidat est prévenu dans son espace (e-mail non envoyé)." });
      void utils.studyCatalog.adminDirectAdmissionRequests.invalidate();
      void utils.studyCatalog.adminApplications.invalidate();
    },
    onError: (error) => toast.error("Conversion impossible", { description: error.message }),
  });
  return (
    <div data-testid="admin-direct-admission-requests">
      <h3 className="text-base font-black text-slate-950">Demandes d'admission sans compte <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-xs text-indigo-900">{rows.length}</span></h3>
      <p className="mt-1 text-xs text-slate-600">Chaque demande ouvre une fiche candidat (évaluation « études ») : vérifiez les pièces, puis invitez le candidat à créer son compte avec la même adresse e-mail. Dès que le compte existe, « Ouvrir la candidature suivie » la fait entrer dans la file des candidatures : étapes visibles dans son espace et e-mail à chaque changement.</p>
      {list.error ? <p className="mt-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900" role="alert">{list.error.message}</p> : null}
      <ul className="mt-3 space-y-2">
        {rows.map((row) => (
          <li key={row.evaluationId} className="rounded-lg border border-slate-200 p-3 text-sm">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-semibold text-slate-900">{row.fullName} <span className="font-normal text-slate-500">· {row.dossierCode}</span></p>
                <p className="text-xs text-slate-600">{row.target}</p>
                <p className="text-xs text-slate-500">{[row.educationLevel, row.city, row.email, row.phone].filter(Boolean).join(" · ")} · {day(row.createdAt)}</p>
              </div>
              <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-bold text-slate-700">{row.documentTypes.length ? `Pièces : ${row.documentTypes.join(", ")}` : "Aucune pièce jointe"}</span>
              {row.missingRequired?.length ? <span className="rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-xs font-bold text-amber-950" data-testid={`direct-request-missing-${row.evaluationId}`}>Pièces exigées manquantes : {row.missingRequired.join(", ")}</span> : null}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs" data-testid={`direct-request-tracking-${row.evaluationId}`}>
              {row.trackedApplication ? (
                <span className="rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-0.5 font-bold text-emerald-900">Candidature suivie n° {row.trackedApplication.id} · {row.trackedApplication.statusLabel}</span>
              ) : row.accountCandidateId ? (
                <Button type="button" size="sm" variant="outline" disabled={convert.isPending} onClick={() => convert.mutate({ sessionToken, evaluationId: row.evaluationId })} data-testid={`direct-request-convert-${row.evaluationId}`}>Ouvrir la candidature suivie</Button>
              ) : (
                <span className="text-slate-600">Pas encore de compte avec cette adresse : invitez le candidat à créer son espace pour suivre sa candidature.</span>
              )}
            </div>
          </li>
        ))}
        {!list.isLoading && rows.length === 0 ? <li className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">Aucune demande sans compte pour le moment.</li> : null}
      </ul>
    </div>
  );
}
