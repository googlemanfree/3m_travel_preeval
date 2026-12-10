import { useRef, useState, type FormEvent } from "react";
import { CheckCircle2, FileUp } from "lucide-react";
import { ADMISSION_REQUEST_CONSENT_TEXT, STUDY_EDUCATION_LEVELS } from "@shared/universityPartnership";
import { uploadTargetFor, type ProgramDocumentView } from "@shared/studyProgramDocuments";
import { trpc } from "@/lib/trpc";
import { trackEvent } from "@/lib/analytics";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const fieldClass = "mt-1 block min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-base text-slate-900 focus:border-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-200";
const LANGUAGE_LEVELS = ["Débutant (A1-A2)", "Intermédiaire (B1)", "Avancé (B2)", "Courant (C1-C2)", "Langue maternelle"];
const ALLOWED_TYPES = ["application/pdf", "image/jpeg", "image/png"];
const MAX_BYTES = 10 * 1024 * 1024;

function acquisitionSourceFromUrl(): "facebook" | "whatsapp" | "direct" | "other" {
  if (typeof window === "undefined") return "direct";
  const params = new URLSearchParams(window.location.search);
  const value = (params.get("source") ?? params.get("utm_source") ?? "").toLowerCase();
  if (value.includes("facebook") || value === "fb") return "facebook";
  if (value.includes("whatsapp") || value === "wa") return "whatsapp";
  return value ? "other" : "direct";
}

const readFileAsDataUrl = (file: File) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result));
  reader.onerror = () => reject(new Error("Lecture du fichier impossible"));
  reader.readAsDataURL(file);
});

type Target = { intakeId: number; label: string; documents?: ProgramDocumentView[] } | null;
type Done = { dossierCode: string; duplicate: boolean; files: { sent: number; failed: number } };
const EMPTY = { fullName: "", email: "", whatsappPhone: "", nationality: "", currentCity: "", educationLevel: "", lastDiploma: "", fieldOfStudy: "", frenchLevel: "", englishLevel: "", note: "", consent: false, website: "" };

/**
 * Demande d'admission SANS compte depuis la vitrine des universités partenaires : quelques champs et les pièces.
 * Si 3M a saisi les pièces exigées par le programme, le formulaire propose un envoi par pièce (toutes facultatives à ce
 * stade) ; sinon, CV et dernier diplôme. Une fiche candidat s'ouvre chez 3M ; le conseiller vérifie les pièces avant
 * tout dépôt auprès de l'établissement, et la fiche 360 signale celles qui manquent.
 */
export function AdmissionRequestDialog({ target, onClose }: { target: Target; onClose: () => void }) {
  const [form, setForm] = useState(EMPTY);
  const [cv, setCv] = useState<File | null>(null);
  const [diploma, setDiploma] = useState<File | null>(null);
  const [pieceFiles, setPieceFiles] = useState<Record<number, File | null>>({});
  const pieces = target?.documents ?? [];
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const started = useRef(false);
  const request = trpc.studyCatalog.requestAdmissionDirect.useMutation();
  const upload = trpc.evaluation.uploadSupportingDocument.useMutation();

  const set = <K extends keyof typeof EMPTY>(key: K, value: (typeof EMPTY)[K]) => {
    if (!started.current && target) {
      started.current = true;
      trackEvent("admission_request_start", { intake_id: target.intakeId });
    }
    setForm((current) => ({ ...current, [key]: value }));
  };
  const close = () => { setForm(EMPTY); setCv(null); setDiploma(null); setPieceFiles({}); setError(null); setDone(null); started.current = false; onClose(); };

  const fileProblem = (file: File | null, label: string) => {
    if (!file) return null;
    if (file.size > MAX_BYTES) return `${label} dépasse 10 Mo : envoyez une version plus légère (PDF de préférence).`;
    if (!ALLOWED_TYPES.includes(file.type)) return `${label} doit être un PDF, un JPG ou un PNG.`;
    return null;
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!target) return;
    setError(null);
    if (!form.consent) { setError("Cochez la case d'accord pour envoyer votre demande."); return; }
    const problem = pieces.length
      ? pieces.map((piece, index) => fileProblem(pieceFiles[index] ?? null, `« ${piece.label} »`)).find(Boolean) ?? null
      : fileProblem(cv, "Le CV") ?? fileProblem(diploma, "Le diplôme");
    if (problem) { setError(problem); return; }
    try {
      const created = await request.mutateAsync({
        intakeId: target.intakeId,
        fullName: form.fullName,
        email: form.email,
        whatsappPhone: form.whatsappPhone,
        nationality: form.nationality || undefined,
        currentCity: form.currentCity || undefined,
        educationLevel: form.educationLevel,
        lastDiploma: form.lastDiploma || undefined,
        fieldOfStudy: form.fieldOfStudy || undefined,
        frenchLevel: form.frenchLevel || undefined,
        englishLevel: form.englishLevel || undefined,
        note: form.note || undefined,
        consent: form.consent,
        acquisitionSource: acquisitionSourceFromUrl(),
        website: form.website || undefined,
      });
      const files = { sent: 0, failed: 0 };
      if (created.evaluationId && created.documentUploadToken) {
        const queue = pieces.length
          ? pieces.flatMap((piece, index) => { const file = pieceFiles[index]; return file ? [{ file, ...uploadTargetFor(piece, file.name) }] : []; })
          : ([[cv, "cv"], [diploma, "diploma"]] as const).flatMap(([file, documentType]) => (file ? [{ file, documentType, fileName: file.name }] : []));
        for (const { file, documentType, fileName } of queue) {
          try {
            await upload.mutateAsync({ evaluationId: created.evaluationId, email: form.email.trim().toLowerCase(), uploadToken: created.documentUploadToken, documentType, fileName, mimeType: file.type, sizeBytes: file.size, fileBase64: await readFileAsDataUrl(file) });
            files.sent += 1;
          } catch {
            files.failed += 1;
          }
        }
      }
      trackEvent("admission_request_submitted", { intake_id: target.intakeId, method: "direct_no_account", files: files.sent });
      trackEvent("form_submitted", { page_path: typeof window !== "undefined" ? window.location.pathname : "", form_name: "admission_request", event_category: "study" });
      setDone({ dossierCode: created.dossierCode, duplicate: created.duplicate, files });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "L'envoi a échoué. Réessayez dans quelques instants.");
    }
  };

  return (
    <Dialog open={Boolean(target)} onOpenChange={(open) => { if (!open) close(); }}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Demande d'admission</DialogTitle>
          <DialogDescription>{target?.label}</DialogDescription>
        </DialogHeader>
        {done ? (
          <div className="rounded-2xl border border-emerald-300 bg-emerald-50 p-5" role="status" data-testid="admission-request-done">
            <p className="flex items-center gap-2 text-lg font-black text-emerald-950"><CheckCircle2 className="h-5 w-5" aria-hidden="true" />{done.duplicate ? "Votre demande pour cette rentrée était déjà enregistrée" : "Demande envoyée"}</p>
            <p className="mt-2 text-sm text-emerald-950">Un conseiller 3M examine votre profil, vous recontacte sur WhatsApp ou par e-mail et vous indique les pièces à compléter avant le dépôt auprès de l'établissement.{done.dossierCode ? <> Votre référence : <strong>{done.dossierCode}</strong>.</> : null}</p>
            {done.files.failed > 0 ? <p className="mt-2 text-sm text-amber-900">Un fichier n'a pas pu être joint. Envoyez-le sur WhatsApp en rappelant votre référence.</p> : null}
            {pieces.some((piece, index) => piece.required && !pieceFiles[index]) ? (
              <div className="mt-2 rounded-lg border border-amber-200 bg-white p-3 text-sm text-amber-950" data-testid="admission-pieces-to-send">
                <p className="font-bold">Pièces exigées encore à envoyer</p>
                <ul className="mt-1 list-disc pl-5">{pieces.map((piece, index) => (piece.required && !pieceFiles[index] ? <li key={`${piece.kind}-${index}`}>{piece.label}</li> : null))}</ul>
                <p className="mt-1 text-xs">Préparez-les : votre conseiller vous indiquera comment les transmettre.</p>
              </div>
            ) : null}
            <p className="mt-3 text-sm text-emerald-950">Créer un compte est facultatif : il vous permet de suivre l'avancement de votre demande en ligne.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <a href="/register" className="inline-flex min-h-11 items-center rounded-xl border border-emerald-700 bg-white px-4 text-sm font-bold text-emerald-900">Créer mon compte (facultatif)</a>
              <button type="button" onClick={close} className="inline-flex min-h-11 items-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-bold text-slate-800">Fermer</button>
            </div>
          </div>
        ) : (
          <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2" data-testid="admission-request-form" noValidate>
            <label className="text-sm font-semibold text-slate-800">Nom et prénom *<input className={fieldClass} autoComplete="name" required maxLength={255} value={form.fullName} onChange={(event) => set("fullName", event.target.value)} /></label>
            <label className="text-sm font-semibold text-slate-800">Numéro WhatsApp *<input className={fieldClass} type="tel" inputMode="tel" autoComplete="tel" required maxLength={50} placeholder="+237 6XX XX XX XX" value={form.whatsappPhone} onChange={(event) => set("whatsappPhone", event.target.value)} /></label>
            <label className="text-sm font-semibold text-slate-800">E-mail *<input className={fieldClass} type="email" inputMode="email" autoComplete="email" required maxLength={320} value={form.email} onChange={(event) => set("email", event.target.value)} /></label>
            <label className="text-sm font-semibold text-slate-800">Niveau d'études atteint *<select className={fieldClass} required value={form.educationLevel} onChange={(event) => set("educationLevel", event.target.value)}><option value="">Choisir…</option>{STUDY_EDUCATION_LEVELS.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
            <label className="text-sm font-semibold text-slate-800">Dernier diplôme obtenu<input className={fieldClass} maxLength={255} placeholder="Ex. Licence en informatique (2025)" value={form.lastDiploma} onChange={(event) => set("lastDiploma", event.target.value)} /></label>
            <label className="text-sm font-semibold text-slate-800">Domaine d'études<input className={fieldClass} maxLength={255} value={form.fieldOfStudy} onChange={(event) => set("fieldOfStudy", event.target.value)} /></label>
            <label className="text-sm font-semibold text-slate-800">Ville de résidence<input className={fieldClass} autoComplete="address-level2" maxLength={100} value={form.currentCity} onChange={(event) => set("currentCity", event.target.value)} /></label>
            <label className="text-sm font-semibold text-slate-800">Nationalité<input className={fieldClass} maxLength={100} value={form.nationality} onChange={(event) => set("nationality", event.target.value)} /></label>
            <label className="text-sm font-semibold text-slate-800">Français<select className={fieldClass} value={form.frenchLevel} onChange={(event) => set("frenchLevel", event.target.value)}><option value="">Choisir…</option>{LANGUAGE_LEVELS.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
            <label className="text-sm font-semibold text-slate-800">Anglais<select className={fieldClass} value={form.englishLevel} onChange={(event) => set("englishLevel", event.target.value)}><option value="">Choisir…</option>{LANGUAGE_LEVELS.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
            {pieces.length ? (
              <fieldset className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-3 sm:col-span-2" data-testid="admission-required-documents">
                <legend className="px-1 text-sm font-black text-slate-950">Pièces exigées par l'établissement</legend>
                <p className="text-xs text-slate-600">Joignez ce que vous avez déjà (PDF, JPG ou PNG, 10 Mo au plus par fichier). Vous pourrez envoyer le reste plus tard : votre conseiller vous dira ce qui manque.</p>
                <ul className="mt-2 grid gap-2 sm:grid-cols-2">
                  {pieces.map((piece, index) => (
                    <li key={`${piece.kind}-${index}`}>
                      <label className="block text-sm font-semibold text-slate-800">{piece.label}{piece.required ? <span className="font-normal text-slate-600"> (exigée)</span> : <span className="font-normal text-slate-600"> (facultative)</span>}
                        {piece.note ? <span className="block text-xs font-normal text-slate-600">{piece.note}</span> : null}
                        <span className="mt-1 flex items-center gap-2"><FileUp className="h-4 w-4 text-slate-500" aria-hidden="true" /><input type="file" accept="application/pdf,image/jpeg,image/png" className="block w-full text-sm" onChange={(event) => setPieceFiles((current) => ({ ...current, [index]: event.target.files?.[0] ?? null }))} /></span>
                      </label>
                    </li>
                  ))}
                </ul>
              </fieldset>
            ) : (
              <>
                <label className="text-sm font-semibold text-slate-800">CV (facultatif)
                  <span className="mt-1 flex items-center gap-2"><FileUp className="h-4 w-4 text-slate-500" aria-hidden="true" /><input type="file" accept="application/pdf,image/jpeg,image/png" className="block w-full text-sm" onChange={(event) => setCv(event.target.files?.[0] ?? null)} /></span>
                </label>
                <label className="text-sm font-semibold text-slate-800">Dernier diplôme ou relevé (facultatif)
                  <span className="mt-1 flex items-center gap-2"><FileUp className="h-4 w-4 text-slate-500" aria-hidden="true" /><input type="file" accept="application/pdf,image/jpeg,image/png" className="block w-full text-sm" onChange={(event) => setDiploma(event.target.files?.[0] ?? null)} /></span>
                </label>
              </>
            )}
            <label className="text-sm font-semibold text-slate-800 sm:col-span-2">Un mot pour votre conseiller (facultatif)<textarea className={`${fieldClass} min-h-20 py-2`} maxLength={1500} value={form.note} onChange={(event) => set("note", event.target.value)} /></label>
            {/* Champ piège invisible pour les robots. */}
            <div aria-hidden="true" className="absolute left-[-10000px] h-px w-px overflow-hidden"><label>Site web<input tabIndex={-1} autoComplete="off" value={form.website} onChange={(event) => setForm((current) => ({ ...current, website: event.target.value }))} /></label></div>
            <label className="flex items-start gap-2 text-sm text-slate-800 sm:col-span-2"><input type="checkbox" className="mt-1 h-5 w-5" checked={form.consent} onChange={(event) => set("consent", event.target.checked)} />{ADMISSION_REQUEST_CONSENT_TEXT}</label>
            {error ? <p className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-900 sm:col-span-2" role="alert">{error}</p> : null}
            <div className="sm:col-span-2">
              <button type="submit" disabled={request.isPending || upload.isPending} className="inline-flex min-h-12 items-center rounded-xl bg-indigo-800 px-6 text-base font-black text-white hover:bg-indigo-900 disabled:opacity-60" data-testid="admission-request-submit">{request.isPending || upload.isPending ? "Envoi en cours…" : "Envoyer ma demande"}</button>
              <p className="mt-2 text-xs text-slate-600">Sans compte. Vos pièces sont vérifiées par 3M avant tout dépôt ; vos coordonnées ne sont transmises à l'établissement qu'avec votre accord, pour votre candidature.</p>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
