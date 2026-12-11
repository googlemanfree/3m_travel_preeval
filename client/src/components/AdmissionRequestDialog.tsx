import { useRef, useState, type FormEvent } from "react";
import { CheckCircle2, FileUp } from "lucide-react";
import { ADMISSION_REQUEST_CONSENT_TEXT, ADMISSION_REQUEST_CONSENT_TEXT_EN, STUDY_EDUCATION_LEVELS, STUDY_EDUCATION_LEVEL_LABELS_EN } from "@shared/universityPartnership";
import { useLanguage } from "@/contexts/LanguageContext";
import { uploadTargetFor, type ProgramDocumentView } from "@shared/studyProgramDocuments";
import { trpc } from "@/lib/trpc";
import { trackEvent } from "@/lib/analytics";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const fieldClass = "mt-1 block min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-base text-slate-900 focus:border-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-200";
const LANGUAGE_LEVELS = ["Débutant (A1-A2)", "Intermédiaire (B1)", "Avancé (B2)", "Courant (C1-C2)", "Langue maternelle"];
/** Libellés anglais des niveaux de langue : la valeur enregistrée reste la valeur française. */
const LANGUAGE_LEVEL_LABELS_EN: Record<string, string> = { "Débutant (A1-A2)": "Beginner (A1-A2)", "Intermédiaire (B1)": "Intermediate (B1)", "Avancé (B2)": "Upper intermediate (B2)", "Courant (C1-C2)": "Fluent (C1-C2)", "Langue maternelle": "Native language" };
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
  const { t, language } = useLanguage();
  const en = language === "en";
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
    if (file.size > MAX_BYTES) return t(`${label} dépasse 10 Mo : envoyez une version plus légère (PDF de préférence).`, `${label} is larger than 10 MB: send a lighter version (PDF preferred).`);
    if (!ALLOWED_TYPES.includes(file.type)) return t(`${label} doit être un PDF, un JPG ou un PNG.`, `${label} must be a PDF, JPG or PNG.`);
    return null;
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!target) return;
    setError(null);
    if (en && (form.fullName.trim().length < 2 || !/^\S+@\S+\.\S+$/.test(form.email.trim()) || form.whatsappPhone.trim().length < 8 || !form.educationLevel)) { setError("Please fill in your full name, a valid email, your WhatsApp number and your education level."); return; }
    if (!form.consent) { setError(t("Cochez la case d'accord pour envoyer votre demande.", "Tick the consent box to send your request.")); return; }
    const problem = pieces.length
      ? pieces.map((piece, index) => fileProblem(pieceFiles[index] ?? null, en ? `"${piece.label}"` : `« ${piece.label} »`)).find(Boolean) ?? null
      : fileProblem(cv, t("Le CV", "The CV")) ?? fileProblem(diploma, t("Le diplôme", "The diploma"));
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
      // Les messages du serveur sont en français : sur la page anglaise, une consigne générale en anglais.
      setError(en ? "Sending failed. Please check the fields marked * and try again shortly." : caught instanceof Error ? caught.message : "L'envoi a échoué. Réessayez dans quelques instants.");
    }
  };

  return (
    <Dialog open={Boolean(target)} onOpenChange={(open) => { if (!open) close(); }}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t("Demande d'admission", "Admission request")}</DialogTitle>
          <DialogDescription>{target?.label}</DialogDescription>
        </DialogHeader>
        {done ? (
          <div className="rounded-2xl border border-emerald-300 bg-emerald-50 p-5" role="status" data-testid="admission-request-done">
            <p className="flex items-center gap-2 text-lg font-black text-emerald-950"><CheckCircle2 className="h-5 w-5" aria-hidden="true" />{done.duplicate ? t("Votre demande pour cette rentrée était déjà enregistrée", "Your request for this intake was already on file") : t("Demande envoyée", "Request sent")}</p>
            <p className="mt-2 text-sm text-emerald-950">{t("Un conseiller 3M examine votre profil, vous recontacte sur WhatsApp ou par e-mail et vous indique les pièces à compléter avant le dépôt auprès de l'établissement.", "A 3M advisor reviews your profile, contacts you on WhatsApp or by email and tells you which documents to complete before submission to the institution.")}{done.dossierCode ? <> {t("Votre référence", "Your reference")} : <strong>{done.dossierCode}</strong>.</> : null}</p>
            {done.files.failed > 0 ? <p className="mt-2 text-sm text-amber-900">{t("Un fichier n'a pas pu être joint. Envoyez-le sur WhatsApp en rappelant votre référence.", "A file could not be attached. Send it on WhatsApp, quoting your reference.")}</p> : null}
            {pieces.some((piece, index) => piece.required && !pieceFiles[index]) ? (
              <div className="mt-2 rounded-lg border border-amber-200 bg-white p-3 text-sm text-amber-950" data-testid="admission-pieces-to-send">
                <p className="font-bold">{t("Pièces exigées encore à envoyer", "Required documents still to send")}</p>
                <ul className="mt-1 list-disc pl-5">{pieces.map((piece, index) => (piece.required && !pieceFiles[index] ? <li key={`${piece.kind}-${index}`}>{piece.label}</li> : null))}</ul>
                <p className="mt-1 text-xs">{t("Préparez-les : votre conseiller vous indiquera comment les transmettre.", "Get them ready: your advisor will tell you how to send them.")}</p>
              </div>
            ) : null}
            <p className="mt-3 text-sm text-emerald-950">{t("Créer un compte est facultatif : il vous permet de suivre l'avancement de votre demande en ligne.", "Creating an account is optional: it lets you follow your request online.")}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <a href="/register" className="inline-flex min-h-11 items-center rounded-xl border border-emerald-700 bg-white px-4 text-sm font-bold text-emerald-900">{t("Créer mon compte (facultatif)", "Create my account (optional)")}</a>
              <button type="button" onClick={close} className="inline-flex min-h-11 items-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-bold text-slate-800">{t("Fermer", "Close")}</button>
            </div>
          </div>
        ) : (
          <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2" data-testid="admission-request-form" noValidate>
            <label className="text-sm font-semibold text-slate-800">{t("Nom et prénom", "Full name")} *<input className={fieldClass} autoComplete="name" required maxLength={255} value={form.fullName} onChange={(event) => set("fullName", event.target.value)} /></label>
            <label className="text-sm font-semibold text-slate-800">{t("Numéro WhatsApp", "WhatsApp number")} *<input className={fieldClass} type="tel" inputMode="tel" autoComplete="tel" required maxLength={50} placeholder="+237 6XX XX XX XX" value={form.whatsappPhone} onChange={(event) => set("whatsappPhone", event.target.value)} /></label>
            <label className="text-sm font-semibold text-slate-800">{t("E-mail", "Email")} *<input className={fieldClass} type="email" inputMode="email" autoComplete="email" required maxLength={320} value={form.email} onChange={(event) => set("email", event.target.value)} /></label>
            <label className="text-sm font-semibold text-slate-800">{t("Niveau d'études atteint", "Highest level of education")} *<select className={fieldClass} required value={form.educationLevel} onChange={(event) => set("educationLevel", event.target.value)}><option value="">{t("Choisir…", "Choose…")}</option>{STUDY_EDUCATION_LEVELS.map((item) => <option key={item} value={item}>{en ? STUDY_EDUCATION_LEVEL_LABELS_EN[item] : item}</option>)}</select></label>
            <label className="text-sm font-semibold text-slate-800">{t("Dernier diplôme obtenu", "Latest diploma obtained")}<input className={fieldClass} maxLength={255} placeholder={t("Ex. Licence en informatique (2025)", "e.g. Bachelor in computer science (2025)")} value={form.lastDiploma} onChange={(event) => set("lastDiploma", event.target.value)} /></label>
            <label className="text-sm font-semibold text-slate-800">{t("Domaine d'études", "Field of study")}<input className={fieldClass} maxLength={255} value={form.fieldOfStudy} onChange={(event) => set("fieldOfStudy", event.target.value)} /></label>
            <label className="text-sm font-semibold text-slate-800">{t("Ville de résidence", "City of residence")}<input className={fieldClass} autoComplete="address-level2" maxLength={100} value={form.currentCity} onChange={(event) => set("currentCity", event.target.value)} /></label>
            <label className="text-sm font-semibold text-slate-800">{t("Nationalité", "Nationality")}<input className={fieldClass} maxLength={100} value={form.nationality} onChange={(event) => set("nationality", event.target.value)} /></label>
            <label className="text-sm font-semibold text-slate-800">{t("Français", "French")}<select className={fieldClass} value={form.frenchLevel} onChange={(event) => set("frenchLevel", event.target.value)}><option value="">{t("Choisir…", "Choose…")}</option>{LANGUAGE_LEVELS.map((item) => <option key={item} value={item}>{en ? LANGUAGE_LEVEL_LABELS_EN[item] : item}</option>)}</select></label>
            <label className="text-sm font-semibold text-slate-800">{t("Anglais", "English")}<select className={fieldClass} value={form.englishLevel} onChange={(event) => set("englishLevel", event.target.value)}><option value="">{t("Choisir…", "Choose…")}</option>{LANGUAGE_LEVELS.map((item) => <option key={item} value={item}>{en ? LANGUAGE_LEVEL_LABELS_EN[item] : item}</option>)}</select></label>
            {pieces.length ? (
              <fieldset className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-3 sm:col-span-2" data-testid="admission-required-documents">
                <legend className="px-1 text-sm font-black text-slate-950">{t("Pièces exigées par l'établissement", "Documents required by the institution")}</legend>
                <p className="text-xs text-slate-600">{t("Joignez ce que vous avez déjà (PDF, JPG ou PNG, 10 Mo au plus par fichier). Vous pourrez envoyer le reste plus tard : votre conseiller vous dira ce qui manque.", "Attach what you already have (PDF, JPG or PNG, 10 MB max per file). You can send the rest later: your advisor will tell you what is missing.")}</p>
                <ul className="mt-2 grid gap-2 sm:grid-cols-2">
                  {pieces.map((piece, index) => (
                    <li key={`${piece.kind}-${index}`}>
                      <label className="block text-sm font-semibold text-slate-800">{piece.label}{piece.required ? <span className="font-normal text-slate-600">{t(" (exigée)", " (required)")}</span> : <span className="font-normal text-slate-600">{t(" (facultative)", " (optional)")}</span>}
                        {piece.note ? <span className="block text-xs font-normal text-slate-600">{piece.note}</span> : null}
                        <span className="mt-1 flex items-center gap-2"><FileUp className="h-4 w-4 text-slate-500" aria-hidden="true" /><input type="file" accept="application/pdf,image/jpeg,image/png" className="block w-full text-sm" onChange={(event) => setPieceFiles((current) => ({ ...current, [index]: event.target.files?.[0] ?? null }))} /></span>
                      </label>
                    </li>
                  ))}
                </ul>
              </fieldset>
            ) : (
              <>
                <label className="text-sm font-semibold text-slate-800">{t("CV (facultatif)", "CV (optional)")}
                  <span className="mt-1 flex items-center gap-2"><FileUp className="h-4 w-4 text-slate-500" aria-hidden="true" /><input type="file" accept="application/pdf,image/jpeg,image/png" className="block w-full text-sm" onChange={(event) => setCv(event.target.files?.[0] ?? null)} /></span>
                </label>
                <label className="text-sm font-semibold text-slate-800">{t("Dernier diplôme ou relevé (facultatif)", "Latest diploma or transcript (optional)")}
                  <span className="mt-1 flex items-center gap-2"><FileUp className="h-4 w-4 text-slate-500" aria-hidden="true" /><input type="file" accept="application/pdf,image/jpeg,image/png" className="block w-full text-sm" onChange={(event) => setDiploma(event.target.files?.[0] ?? null)} /></span>
                </label>
              </>
            )}
            <label className="text-sm font-semibold text-slate-800 sm:col-span-2">{t("Un mot pour votre conseiller (facultatif)", "A note for your advisor (optional)")}<textarea className={`${fieldClass} min-h-20 py-2`} maxLength={1500} value={form.note} onChange={(event) => set("note", event.target.value)} /></label>
            {/* Champ piège invisible pour les robots. */}
            <div aria-hidden="true" className="absolute left-[-10000px] h-px w-px overflow-hidden"><label>Site web<input tabIndex={-1} autoComplete="off" value={form.website} onChange={(event) => setForm((current) => ({ ...current, website: event.target.value }))} /></label></div>
            <label className="flex items-start gap-2 text-sm text-slate-800 sm:col-span-2"><input type="checkbox" className="mt-1 h-5 w-5" checked={form.consent} onChange={(event) => set("consent", event.target.checked)} />{en ? ADMISSION_REQUEST_CONSENT_TEXT_EN : ADMISSION_REQUEST_CONSENT_TEXT}</label>
            {error ? <p className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-900 sm:col-span-2" role="alert">{error}</p> : null}
            <div className="sm:col-span-2">
              <button type="submit" disabled={request.isPending || upload.isPending} className="inline-flex min-h-12 items-center rounded-xl bg-indigo-800 px-6 text-base font-black text-white hover:bg-indigo-900 disabled:opacity-60" data-testid="admission-request-submit">{request.isPending || upload.isPending ? t("Envoi en cours…", "Sending…") : t("Envoyer ma demande", "Send my request")}</button>
              <p className="mt-2 text-xs text-slate-600">{t("Sans compte. Vos pièces sont vérifiées par 3M avant tout dépôt ; vos coordonnées ne sont transmises à l'établissement qu'avec votre accord, pour votre candidature.", "No account needed. Your documents are checked by 3M before any submission; your contact details are only shared with the institution with your agreement, for your application.")}</p>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
