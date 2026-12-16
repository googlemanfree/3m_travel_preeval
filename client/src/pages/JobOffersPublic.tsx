import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Briefcase, CalendarClock, CheckCircle2, FileUp, Globe2, Languages, MapPin, ShieldCheck, Wallet } from "lucide-react";
import { Link, useRoute } from "wouter";
import { trpc } from "@/lib/trpc";
import { trackEvent } from "@/lib/analytics";
import { setPageSeo } from "@/lib/pageSeo";
import { ServicePageShell, ServiceSection } from "@/components/ServicePageShell";
import { JobOfferQuestionFields, missingRequiredAnswers } from "@/components/JobOfferQuestions";
import { getServiceVisual } from "@/data/premiumVisuals";
import {
  DIRECT_APPLICATION_CONSENT_TEXT,
  PUBLIC_JOB_OFFERS_PATH,
  jobOfferLocationLabel,
  jobOfferSeoDescription,
  jobOfferSeoTitle,
  referenceFromJobOfferSlug,
  type PublicJobOffer,
} from "@shared/publicJobOffers";

const SITE = "3M TRAVEL AGENCY";
const LIST_TITLE = `Offres d'emploi à l'international | ${SITE}`;
const LIST_DESCRIPTION = "Postes vérifiés par 3M TRAVEL AGENCY en Europe et au Canada pour les candidats d'Afrique. Candidature directe et gratuite, sans création de compte.";
const NO_FEES_NOTICE = "Postuler est gratuit. Aucun employeur ni intermédiaire ne peut vous demander d'argent pour obtenir un poste : signalez-nous toute demande de ce type.";

const fieldClass = "mt-1 block min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-base text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-200";
const LANGUAGE_LEVELS = ["Débutant (A1-A2)", "Intermédiaire (B1)", "Avancé (B2)", "Courant (C1-C2)", "Langue maternelle"];
const EDUCATION_LEVELS = ["Sans diplôme", "BEPC / CAP", "Probatoire / Baccalauréat", "BTS / DUT / Licence", "Master", "Doctorat", "Formation professionnelle"];

function formatDay(value: string | null) {
  if (!value) return null;
  const date = new Date(`${value.slice(0, 10)}T12:00:00Z`);
  return Number.isNaN(date.getTime()) ? null : date.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
}

function acquisitionSourceFromUrl(): "facebook" | "whatsapp" | "direct" | "other" {
  if (typeof window === "undefined") return "direct";
  const value = (new URLSearchParams(window.location.search).get("source") ?? new URLSearchParams(window.location.search).get("utm_source") ?? "").toLowerCase();
  if (value.includes("facebook") || value === "fb") return "facebook";
  if (value.includes("whatsapp") || value === "wa") return "whatsapp";
  return value ? "other" : "direct";
}

function Fact({ icon, label, value }: { icon: ReactNode; label: string; value: string | null | undefined }) {
  if (!value) return null;
  return (
    <div className="flex items-start gap-2 text-sm">
      <span className="mt-0.5 text-teal-700" aria-hidden="true">{icon}</span>
      <span><span className="block text-xs font-bold uppercase tracking-wide text-slate-500">{label}</span><span className="text-slate-900">{value}</span></span>
    </div>
  );
}

function OfferCard({ offer }: { offer: PublicJobOffer }) {
  return (
    <li className="route-ticket" data-testid={`public-job-offer-${offer.reference}`}>
      <div className="route-ticket__stub bg-[#071a36]">
        <span className="route-ticket__code" aria-hidden="true">{offer.countryCode.toUpperCase()}</span>
        <span className="text-right text-[11px] font-bold uppercase tracking-[0.14em] text-[#efd38a]">{offer.contractLabel}<span className="block font-semibold normal-case tracking-normal text-white/80">{jobOfferLocationLabel(offer)}</span></span>
      </div>
      <div className="route-ticket__perforation" aria-hidden="true" />
      <div className="flex flex-1 flex-col p-5">
        <p className="sr-only">{offer.contractLabel} · {jobOfferLocationLabel(offer)}</p>
        <h3 className="text-lg font-black text-slate-950">
          <Link href={offer.path} onClick={() => trackEvent("job_offer_click", { offer_reference: offer.reference, country: offer.countryCode, page_path: PUBLIC_JOB_OFFERS_PATH })} className="hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600">{offer.title}</Link>
        </h3>
        <p className="mt-1 text-sm text-slate-600">{offer.employer} · {offer.visaLabel}</p>
        {offer.salaryLabel ? <p className="mt-1 text-sm font-semibold text-slate-800">{offer.salaryLabel}</p> : null}
        <p className="mt-2 line-clamp-3 flex-1 text-sm text-slate-700">{offer.description}</p>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Link href={offer.path} onClick={() => trackEvent("job_offer_click", { offer_reference: offer.reference, country: offer.countryCode, page_path: PUBLIC_JOB_OFFERS_PATH })} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-blue-800 px-4 text-sm font-black text-white hover:bg-blue-900">Voir le poste et postuler<span className="route-dash" aria-hidden="true" /></Link>
          {offer.applicationDeadline ? <span className="text-xs text-slate-500">Candidatures jusqu'au {formatDay(offer.applicationDeadline)}</span> : null}
        </div>
      </div>
    </li>
  );
}

/** Liste publique des offres publiées : indexable, sans compte. */
export default function JobOffersPublic() {
  const [country, setCountry] = useState("");
  const offers = trpc.jobOffers.publicList.useQuery(undefined, { staleTime: 60_000, retry: 1 });
  useEffect(() => { setPageSeo({ title: LIST_TITLE, description: LIST_DESCRIPTION }); }, []);
  const rows = offers.data ?? [];
  const countries = useMemo(() => Array.from(new Map(rows.map((offer) => [offer.countryCode, offer.countryName])).entries()).sort((a, b) => a[1].localeCompare(b[1], "fr")), [rows]);
  const shown = country ? rows.filter((offer) => offer.countryCode === country) : rows;

  return (
    <ServicePageShell
      eyebrow="Offres d'emploi"
      title="Postes à pourvoir à l'international"
      introduction="Des postes vérifiés par 3M TRAVEL AGENCY auprès des employeurs et agences de placement. Choisissez un poste et envoyez votre candidature en deux minutes, sans créer de compte : un conseiller l'examine et vous recontacte."
      primaryHref="#offres"
      primaryLabel="Voir les postes"
      secondaryHref="/?project=travail#evaluation-multi"
      secondaryLabel="Aucun poste pour moi : faire évaluer mon profil"
      notice={NO_FEES_NOTICE}
      heroVisual={getServiceVisual("travail")}
    >
      <ServiceSection title="Postes ouverts">
        <div id="offres" className="scroll-mt-24">
          {countries.length > 1 ? (
            <label className="block max-w-xs text-sm font-semibold text-slate-800">Pays
              <select className={fieldClass} value={country} onChange={(event) => { setCountry(event.target.value); trackEvent("job_offers_filter", { country: event.target.value || "all" }); }}>
                <option value="">Tous les pays</option>
                {countries.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
              </select>
            </label>
          ) : null}
          {offers.isLoading ? <p className="mt-4 text-sm text-slate-600" aria-live="polite">Chargement des offres…</p> : null}
          {offers.error ? <p className="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900" role="alert">Les offres ne peuvent pas être affichées pour le moment. Réessayez dans quelques instants ou écrivez-nous sur WhatsApp.</p> : null}
          {!offers.isLoading && !offers.error && shown.length === 0 ? (
            <div className="field-note mt-4 rounded-xl p-4 text-sm text-slate-700" data-testid="job-offers-empty">
              <p className="font-semibold text-slate-900">Aucun poste ouvert pour le moment.</p>
              <p className="mt-1">De nouveaux postes sont publiés après vérification de chaque employeur. En attendant, faites évaluer votre profil : votre conseiller vous propose les postes qui vous correspondent dès leur ouverture.</p>
              <a href="/?project=travail#evaluation-multi" className="mt-3 inline-flex min-h-11 items-center rounded-xl bg-blue-800 px-4 text-sm font-black text-white hover:bg-blue-900">Faire évaluer mon profil gratuitement</a>
            </div>
          ) : null}
          <ul className="mt-4 grid gap-4 md:grid-cols-2">
            {shown.map((offer) => <OfferCard key={offer.reference} offer={offer} />)}
          </ul>
        </div>
      </ServiceSection>
      <ServiceSection title="Comment ça se passe">
        <ol className="carnet-steps text-sm text-slate-700">
          <li><span>Vous choisissez un poste et remplissez le court formulaire (nom, WhatsApp, métier, expérience), avec votre CV si vous l'avez.</span></li>
          <li><span>Votre candidature arrive chez un conseiller 3M, qui vérifie votre profil au regard du poste et vous recontacte.</span></li>
          <li><span>Si votre profil correspond, 3M le présente à l'employeur sans vos coordonnées, puis organise la suite avec vous (entretien, pièces, visa).</span></li>
        </ol>
      </ServiceSection>
    </ServicePageShell>
  );
}

function DirectApplicationForm({ offer }: { offer: PublicJobOffer }) {
  const [form, setForm] = useState({ fullName: "", email: "", whatsappPhone: "", nationality: "", currentCity: "", currentJobTitle: "", yearsOfExperience: "", educationLevel: "", frenchLevel: "", englishLevel: "", coverNote: "", consent: false, website: "" });
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const questions = offer.questions ?? [];
  const [cv, setCv] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ dossierCode: string; duplicate: boolean; cv: "sent" | "failed" | "none" } | null>(null);
  const started = useRef(false);
  const apply = trpc.jobOffers.applyDirect.useMutation();
  const upload = trpc.evaluation.uploadSupportingDocument.useMutation();
  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => {
    if (!started.current) {
      started.current = true;
      trackEvent("job_apply_start", { offer_reference: offer.reference, country: offer.countryCode });
    }
    setForm((current) => ({ ...current, [key]: value }));
  };

  const readFileAsDataUrl = (file: File) => new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = () => reject(new Error("Lecture du fichier impossible")); reader.readAsDataURL(file); });

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    const missing = missingRequiredAnswers(questions, answers);
    if (missing.length) { setError(`Répondez à la question « ${missing[0].label} ».`); return; }
    if (!form.consent) { setError("Cochez la case d'accord pour envoyer votre candidature."); return; }
    if (cv && cv.size > 10 * 1024 * 1024) { setError("Le CV dépasse 10 Mo : envoyez une version plus légère (PDF de préférence)."); return; }
    if (cv && !["application/pdf", "image/jpeg", "image/png"].includes(cv.type)) { setError("Le CV doit être un PDF, un JPG ou un PNG."); return; }
    try {
      const created = await apply.mutateAsync({
        reference: offer.reference,
        fullName: form.fullName,
        email: form.email,
        whatsappPhone: form.whatsappPhone,
        nationality: form.nationality || undefined,
        currentCity: form.currentCity || undefined,
        currentJobTitle: form.currentJobTitle,
        yearsOfExperience: Number(form.yearsOfExperience || 0),
        educationLevel: form.educationLevel || undefined,
        frenchLevel: form.frenchLevel || undefined,
        englishLevel: form.englishLevel || undefined,
        coverNote: form.coverNote || undefined,
        answers: questions.length ? answers : undefined,
        consent: form.consent,
        acquisitionSource: acquisitionSourceFromUrl(),
        website: form.website || undefined,
      });
      let cvState: "sent" | "failed" | "none" = "none";
      if (cv && created.evaluationId && created.documentUploadToken) {
        try {
          await upload.mutateAsync({ evaluationId: created.evaluationId, email: form.email.trim().toLowerCase(), uploadToken: created.documentUploadToken, documentType: "cv", fileName: cv.name, mimeType: cv.type as "application/pdf" | "image/jpeg" | "image/png", sizeBytes: cv.size, fileBase64: await readFileAsDataUrl(cv) });
          cvState = "sent";
          trackEvent("job_application_cv_uploaded", { offer_reference: offer.reference });
        } catch {
          cvState = "failed";
        }
      }
      trackEvent("job_application_submitted", { offer_reference: offer.reference, country: offer.countryCode, method: "direct_no_account", with_cv: cvState === "sent", questions_answered: Object.values(answers).filter((value) => value.trim()).length });
      trackEvent("form_submitted", { page_path: window.location.pathname, form_name: "job_direct_application", event_category: "job_offer" });
      setDone({ dossierCode: created.dossierCode, duplicate: created.duplicate, cv: cvState });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "L'envoi a échoué. Réessayez dans quelques instants.");
    }
  };

  if (done) {
    return (
      <div className="rounded-2xl border border-emerald-300 bg-emerald-50 p-5" role="status" data-testid="job-direct-application-done">
        <p className="flex items-center gap-2 text-lg font-black text-emerald-950"><CheckCircle2 className="h-5 w-5" aria-hidden="true" />{done.duplicate ? "Votre candidature à ce poste était déjà enregistrée" : "Candidature envoyée"}</p>
        <p className="mt-2 text-sm text-emerald-950">Un conseiller 3M examine votre profil pour le poste « {offer.title} » et vous recontacte sur WhatsApp ou par e-mail.{done.dossierCode ? <> Votre référence : <strong>{done.dossierCode}</strong>.</> : null}</p>
        {done.cv === "failed" ? <p className="mt-2 text-sm text-amber-900">Votre CV n'a pas pu être joint. Envoyez-le sur WhatsApp en rappelant votre référence.</p> : null}
        {done.cv === "none" ? <p className="mt-2 text-sm text-emerald-950">Pensez à envoyer votre CV sur WhatsApp avec votre référence : il accélère l'examen.</p> : null}
        <p className="mt-3 text-sm text-emerald-950">Créer un compte est facultatif : il vous permet de suivre votre dossier en ligne.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <a href="/register" className="inline-flex min-h-11 items-center rounded-xl border border-emerald-700 bg-white px-4 text-sm font-bold text-emerald-900">Créer mon compte (facultatif)</a>
          <Link href={PUBLIC_JOB_OFFERS_PATH} className="inline-flex min-h-11 items-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-bold text-slate-800">Voir les autres postes</Link>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2" aria-labelledby="postuler-titre" data-testid="job-direct-application-form" noValidate>
      <label className="text-sm font-semibold text-slate-800">Nom et prénom *<input className={fieldClass} autoComplete="name" required maxLength={255} value={form.fullName} onChange={(event) => set("fullName", event.target.value)} /></label>
      <label className="text-sm font-semibold text-slate-800">Numéro WhatsApp *<input className={fieldClass} type="tel" inputMode="tel" autoComplete="tel" required maxLength={50} placeholder="+237 6XX XX XX XX" value={form.whatsappPhone} onChange={(event) => set("whatsappPhone", event.target.value)} /></label>
      <label className="text-sm font-semibold text-slate-800">E-mail *<input className={fieldClass} type="email" inputMode="email" autoComplete="email" required maxLength={320} value={form.email} onChange={(event) => set("email", event.target.value)} /></label>
      <label className="text-sm font-semibold text-slate-800">Ville de résidence<input className={fieldClass} autoComplete="address-level2" maxLength={100} value={form.currentCity} onChange={(event) => set("currentCity", event.target.value)} /></label>
      <label className="text-sm font-semibold text-slate-800">Métier actuel *<input className={fieldClass} required maxLength={150} value={form.currentJobTitle} onChange={(event) => set("currentJobTitle", event.target.value)} /></label>
      <label className="text-sm font-semibold text-slate-800">Années d'expérience dans ce métier *<input className={fieldClass} inputMode="numeric" required value={form.yearsOfExperience} onChange={(event) => set("yearsOfExperience", event.target.value.replace(/\D/g, "").slice(0, 2))} /></label>
      <label className="text-sm font-semibold text-slate-800">Niveau d'études<select className={fieldClass} value={form.educationLevel} onChange={(event) => set("educationLevel", event.target.value)}><option value="">Choisir…</option>{EDUCATION_LEVELS.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
      <label className="text-sm font-semibold text-slate-800">Nationalité<input className={fieldClass} maxLength={100} value={form.nationality} onChange={(event) => set("nationality", event.target.value)} /></label>
      <label className="text-sm font-semibold text-slate-800">Français<select className={fieldClass} value={form.frenchLevel} onChange={(event) => set("frenchLevel", event.target.value)}><option value="">Choisir…</option>{LANGUAGE_LEVELS.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
      <label className="text-sm font-semibold text-slate-800">Anglais<select className={fieldClass} value={form.englishLevel} onChange={(event) => set("englishLevel", event.target.value)}><option value="">Choisir…</option>{LANGUAGE_LEVELS.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
      <JobOfferQuestionFields questions={questions} answers={answers} inputClass={fieldClass} onChange={(id, value) => { if (!started.current) { started.current = true; trackEvent("job_apply_start", { offer_reference: offer.reference, country: offer.countryCode }); } setAnswers((current) => ({ ...current, [id]: value })); }} />
      <label className="text-sm font-semibold text-slate-800 sm:col-span-2">Votre CV (PDF, JPG ou PNG, 10 Mo au plus, facultatif)
        <span className="mt-1 flex items-center gap-2"><FileUp className="h-4 w-4 text-slate-500" aria-hidden="true" /><input type="file" accept="application/pdf,image/jpeg,image/png" className="block w-full text-sm" onChange={(event) => { setCv(event.target.files?.[0] ?? null); if (!started.current) { started.current = true; trackEvent("job_apply_start", { offer_reference: offer.reference, country: offer.countryCode }); } }} /></span>
      </label>
      <label className="text-sm font-semibold text-slate-800 sm:col-span-2">Pourquoi ce poste ? (facultatif)<textarea className={`${fieldClass} min-h-24 py-2`} maxLength={1500} value={form.coverNote} onChange={(event) => set("coverNote", event.target.value)} /></label>
      {/* Champ piège invisible pour les robots. */}
      <div aria-hidden="true" className="absolute left-[-10000px] h-px w-px overflow-hidden"><label>Site web<input tabIndex={-1} autoComplete="off" value={form.website} onChange={(event) => setForm((current) => ({ ...current, website: event.target.value }))} /></label></div>
      <label className="flex items-start gap-2 text-sm text-slate-800 sm:col-span-2"><input type="checkbox" className="mt-1 h-5 w-5" checked={form.consent} onChange={(event) => set("consent", event.target.checked)} />{DIRECT_APPLICATION_CONSENT_TEXT}</label>
      {error ? <p className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-900 sm:col-span-2" role="alert">{error}</p> : null}
      <div className="sm:col-span-2">
        <button type="submit" disabled={apply.isPending || upload.isPending} className="inline-flex min-h-12 items-center rounded-xl bg-blue-800 px-6 text-base font-black text-white hover:bg-blue-900 disabled:opacity-60">{apply.isPending || upload.isPending ? "Envoi en cours…" : "Envoyer ma candidature"}</button>
        <p className="mt-2 text-xs text-slate-600">Sans compte et sans frais. Vos coordonnées ne sont jamais transmises à l'employeur sans votre accord.</p>
      </div>
    </form>
  );
}

/** Page publique d'un poste : description complète et candidature directe sans compte. */
export function JobOfferDetailPage() {
  const [, params] = useRoute<{ slug: string }>(`${PUBLIC_JOB_OFFERS_PATH}/:slug`);
  const reference = params?.slug ? referenceFromJobOfferSlug(params.slug) : null;
  const detail = trpc.jobOffers.publicDetail.useQuery({ reference: reference ?? "" }, { enabled: Boolean(reference), retry: false, staleTime: 60_000 });
  const offer = detail.data?.offer;
  const open = detail.data?.open ?? false;
  const viewed = useRef<string | null>(null);

  useEffect(() => {
    if (!offer) return;
    setPageSeo({ title: jobOfferSeoTitle(offer), description: jobOfferSeoDescription(offer), noindex: !open });
    if (viewed.current !== offer.reference) {
      viewed.current = offer.reference;
      trackEvent("job_offer_view", { offer_reference: offer.reference, country: offer.countryCode, open });
    }
  }, [offer, open]);

  if (!reference || detail.error) {
    return (
      <main className="mx-auto flex min-h-[60vh] max-w-2xl flex-col items-start justify-center gap-4 px-4 py-16">
        <h1 className="text-3xl font-black text-slate-900">Offre introuvable</h1>
        <p className="text-slate-700">Ce poste n'existe pas ou n'est plus en ligne. Consultez les postes ouverts ou faites évaluer votre profil.</p>
        <div className="flex flex-wrap gap-2"><Link href={PUBLIC_JOB_OFFERS_PATH} className="inline-flex min-h-11 items-center rounded-xl bg-blue-800 px-5 text-sm font-black text-white">Voir les postes ouverts</Link><a href="/?project=travail#evaluation-multi" className="inline-flex min-h-11 items-center rounded-xl border border-slate-300 px-5 text-sm font-bold text-slate-800">Faire évaluer mon profil</a></div>
      </main>
    );
  }
  if (!offer) return <main className="mx-auto min-h-[60vh] max-w-3xl px-4 py-16" aria-busy="true"><p className="text-slate-600">Chargement du poste…</p></main>;

  const languages = offer.languages.map((item) => `${item.lang} ${item.level}${item.required === false ? " (souhaité)" : ""}`).join(", ");

  return (
    <ServicePageShell
      eyebrow={`Offre d'emploi · ${jobOfferLocationLabel(offer)}`}
      title={offer.title}
      introduction={`${offer.contractLabel}${offer.contractMonths ? ` de ${offer.contractMonths} mois` : ""} chez ${offer.employer}. ${offer.visaLabel}.`}
      primaryHref={open ? "#postuler" : PUBLIC_JOB_OFFERS_PATH}
      primaryLabel={open ? "Postuler sans compte" : "Voir les postes ouverts"}
      secondaryHref={PUBLIC_JOB_OFFERS_PATH}
      secondaryLabel="Toutes les offres"
      notice={NO_FEES_NOTICE}
      heroVisual={getServiceVisual("travail")}
    >
      {!open ? <p className="mb-4 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm font-semibold text-amber-950" role="status">Ce poste est pourvu ou clôturé : il n'accepte plus de candidatures.</p> : null}
      <ServiceSection title="Le poste en bref">
        <div className="grid gap-3 sm:grid-cols-2">
          <Fact icon={<MapPin className="h-4 w-4" />} label="Lieu" value={jobOfferLocationLabel(offer)} />
          <Fact icon={<Briefcase className="h-4 w-4" />} label="Contrat" value={`${offer.contractLabel}${offer.contractMonths ? ` · ${offer.contractMonths} mois` : ""}${offer.positionsCount > 1 ? ` · ${offer.positionsCount} postes` : ""}`} />
          <Fact icon={<Globe2 className="h-4 w-4" />} label="Visa" value={offer.visaLabel} />
          <Fact icon={<Wallet className="h-4 w-4" />} label="Salaire" value={offer.salaryLabel} />
          <Fact icon={<Languages className="h-4 w-4" />} label="Langues" value={languages || null} />
          <Fact icon={<ShieldCheck className="h-4 w-4" />} label="Expérience" value={offer.experienceMinYears ? `${offer.experienceMinYears} an(s) au moins` : null} />
          <Fact icon={<CalendarClock className="h-4 w-4" />} label="Début" value={offer.startDate ? `${formatDay(offer.startDate)}${offer.startFlexible ? " (flexible)" : ""}` : offer.startFlexible ? "Flexible" : null} />
          <Fact icon={<CalendarClock className="h-4 w-4" />} label="Date limite" value={formatDay(offer.applicationDeadline)} />
        </div>
      </ServiceSection>
      <ServiceSection title="Description du poste">
        <p className="whitespace-pre-line text-sm leading-relaxed text-slate-800">{offer.description}</p>
        {offer.requirements ? <><h3 className="mt-4 text-base font-black text-slate-950">Profil recherché</h3><p className="whitespace-pre-line text-sm leading-relaxed text-slate-800">{offer.requirements}</p></> : null}
        {offer.diplomas.length ? <><h3 className="mt-4 text-base font-black text-slate-950">Diplômes</h3><ul className="list-disc pl-5 text-sm text-slate-800">{offer.diplomas.map((item) => <li key={`${item.level}-${item.field ?? ""}`}>{item.level}{item.field ? ` — ${item.field}` : ""}</li>)}</ul></> : null}
        {offer.benefits ? <><h3 className="mt-4 text-base font-black text-slate-950">Avantages</h3><p className="text-sm text-slate-800">{offer.benefits}</p></> : null}
        <p className="mt-4 text-xs text-slate-500">Référence {offer.reference}. La décision d'embauche appartient à l'employeur et la décision de visa aux autorités compétentes.</p>
      </ServiceSection>
      {open ? (
        <ServiceSection title="Postuler sans compte">
          <div id="postuler" className="scroll-mt-24">
            <h3 id="postuler-titre" className="sr-only">Formulaire de candidature au poste {offer.title}</h3>
            <DirectApplicationForm offer={offer} />
          </div>
        </ServiceSection>
      ) : null}
    </ServicePageShell>
  );
}
