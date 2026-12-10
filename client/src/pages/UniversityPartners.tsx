import { useEffect, useState, type FormEvent } from "react";
import { Building2, CheckCircle2, FileCheck2, GraduationCap, Languages, ShieldCheck, UsersRound } from "lucide-react";
import { ServicePageShell, ServiceSection } from "@/components/ServicePageShell";
import { StudyOpportunities } from "@/components/StudyOpportunities";
import { useLanguage } from "@/contexts/LanguageContext";
import { getServiceVisual } from "@/data/premiumVisuals";
import { setPageSeo } from "@/lib/pageSeo";
import { trackEvent } from "@/lib/analytics";
import { trpc } from "@/lib/trpc";
import { buildFreeEvaluationHref } from "@/components/PublicEvaluationCTA";
import {
  ADMISSION_CORRIDOR_STEPS,
  ADMISSION_TYPICAL_DOCUMENTS,
  UNIVERSITY_DISPLAY_CONSENT_TEXT,
  UNIVERSITY_FIELD_LIMITS,
  UNIVERSITY_INSTITUTION_KINDS,
  UNIVERSITY_INSTITUTION_KIND_LABELS,
  UNIVERSITY_INTERESTS,
  UNIVERSITY_INTEREST_LABELS,
  UNIVERSITY_PAGE_PATHS,
  UNIVERSITY_PAGE_SEO,
  UNIVERSITY_PARTNERSHIP_FORM_ANCHOR,
  UNIVERSITY_PRIVACY_CONSENT_TEXT,
  type UniversityInstitutionKind,
  type UniversityInterest,
} from "@shared/universityPartnership";
import { WORLD_COUNTRY_ROWS } from "@shared/worldCountries";

const fieldClass = "mt-1 block min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-base text-slate-900 focus:border-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-200";

/**
 * Corridor d'admission. Côté candidat : vitrine des établissements partenaires PUBLIÉS par l'administration et demande
 * d'admission avec ou sans compte. Côté établissement (texte bilingue) : ce que fait 3M, la vérification, la demande de partenariat.
 * Aucun nom, logo, chiffre ou témoignage n'est écrit en dur : la vitrine lit uniquement le catalogue études.
 */
export default function UniversityPartners() {
  const { t, language } = useLanguage();
  const en = language === "en";
  // Page anglaise dédiée (/en/partner-universities) pour les établissements du monde entier ; titres partagés avec le rendu serveur.
  useEffect(() => { setPageSeo({ title: UNIVERSITY_PAGE_SEO[en ? "en" : "fr"].title, description: UNIVERSITY_PAGE_SEO[en ? "en" : "fr"].description }); }, [en]);

  const institutionPromises = en
    ? [
      { icon: UsersRound, title: "Motivated candidates from Central Africa", text: "Cameroon and neighbouring countries: students and professionals who come to us for a study project, with a free assessment of their profile." },
      { icon: FileCheck2, title: "Documents checked before you receive them", text: "Passport, diplomas, transcripts and language tests are checked for legibility, consistency and authenticity before any submission. Translations are tracked and validated by our team." },
      { icon: ShieldCheck, title: "No mass applications", text: "Each candidate holds at most three active applications, chosen with an advisor, with written consent. You receive complete, targeted files." },
      { icon: Languages, title: "Follow-up up to enrolment", text: "We relay your conditions, deposit and admission letter to the candidate, then prepare the study visa file with them." },
    ]
    : [
      { icon: UsersRound, title: "Des candidats motivés d'Afrique centrale", text: "Cameroun et pays voisins : étudiants et professionnels qui nous confient un projet d'études, après une évaluation gratuite de leur profil." },
      { icon: FileCheck2, title: "Des pièces vérifiées avant de vous parvenir", text: "Passeport, diplômes, relevés et tests de langue sont contrôlés (lisibilité, cohérence, authenticité) avant tout dépôt. Les traductions sont suivies et validées par notre équipe." },
      { icon: ShieldCheck, title: "Aucun envoi en masse", text: "Chaque candidat a trois candidatures actives au plus, choisies avec un conseiller et avec son accord écrit. Vous recevez des dossiers complets et ciblés." },
      { icon: Languages, title: "Un suivi jusqu'à l'inscription", text: "Nous relayons vos conditions, l'acompte et la lettre d'admission au candidat, puis préparons avec lui le dossier de visa études." },
    ];

  const verificationSteps = en
    ? ["You send the request below", "3M verifies the institution: official registration, accreditation, international admissions contact", "We agree in writing on the terms (programmes, intakes, documents required, any representation agreement)", "Your programmes and intakes are published on this page; candidates apply and 3M forwards complete files"]
    : ["Vous envoyez la demande ci-dessous", "3M vérifie l'établissement : enregistrement officiel, accréditation, contact des admissions internationales", "Nous convenons par écrit des modalités (programmes, rentrées, pièces exigées, convention de représentation éventuelle)", "Vos programmes et rentrées sont publiés sur cette page ; les candidats postulent et 3M vous transmet des dossiers complets"];

  return (
    <ServicePageShell
      eyebrow={t("Études · Universités partenaires", "Study · Partner universities")}
      title={t("Votre admission dans une université partenaire, accompagnée de bout en bout", "Your admission to a partner university, supported end to end")}
      introduction={t(
        "Choisissez un établissement, un programme et une rentrée. 3M TRAVEL AGENCY vérifie vos pièces, dépose un dossier complet auprès de l'établissement et vous suit jusqu'au visa études. L'admission reste décidée par l'établissement.",
        "Choose an institution, a programme and an intake. 3M TRAVEL AGENCY checks your documents, submits a complete file to the institution and follows you up to the study visa. Admission is always decided by the institution.",
      )}
      primaryHref="#vitrine"
      primaryLabel={t("Voir les programmes ouverts", "See open programmes")}
      secondaryHref={`#${UNIVERSITY_PARTNERSHIP_FORM_ANCHOR}`}
      secondaryLabel={t("Université : devenir partenaire", "University: become a partner")}
      notice={t(
        "Seuls les établissements dont la collaboration a été confirmée par écrit et dont les programmes ont été vérifiés par 3M figurent sur cette page. Aucune admission ni aucun visa n'est garanti.",
        "Only institutions whose collaboration has been confirmed in writing and whose programmes have been verified by 3M appear on this page. No admission or visa is guaranteed.",
      )}
      heroVisual={getServiceVisual("visa-etudes")}
      lang={en ? "en" : "fr"}
    >
      <div id="vitrine" className="scroll-mt-24">
        <ServiceSection title={t("Établissements partenaires et rentrées ouvertes", "Partner institutions and open intakes")} introduction={t("Demandez votre admission en quelques minutes, sans compte si vous préférez. Avec un compte, vous suivez chaque étape dans votre espace.", "Request admission in a few minutes, without an account if you prefer. With an account, you follow every step in your space.")}>
          <StudyOpportunities showcase />
        </ServiceSection>
      </div>

      <ServiceSection tone="slate" title={t("Comment se passe votre demande", "How your request works")}>
        <ol className="grid gap-4 md:grid-cols-4" data-testid="admission-corridor-steps">
          {ADMISSION_CORRIDOR_STEPS.map((step, index) => (
            <li key={step.fr} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-indigo-700 text-sm font-black text-white" aria-hidden="true">{index + 1}</span>
              <p className="mt-3 text-sm leading-6 text-slate-800">{en ? step.en : step.fr}</p>
            </li>
          ))}
        </ol>
        <div className="mt-8 grid gap-6 lg:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h3 className="flex items-center gap-2 text-lg font-black text-slate-950"><FileCheck2 className="h-5 w-5 text-indigo-700" aria-hidden="true" />{t("Pièces généralement demandées", "Documents usually required")}</h3>
            <ul className="mt-3 space-y-2 text-sm text-slate-700">
              {ADMISSION_TYPICAL_DOCUMENTS.map((item) => <li key={item.fr} className="flex gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />{en ? item.en : item.fr}</li>)}
            </ul>
            <p className="mt-3 text-xs text-slate-500">{t("La liste exacte dépend de l'établissement et du programme : votre conseiller la confirme pour chaque demande.", "The exact list depends on the institution and programme: your advisor confirms it for each request.")}</p>
          </div>
          <div className="rounded-2xl border border-indigo-200 bg-indigo-50 p-5">
            <h3 className="flex items-center gap-2 text-lg font-black text-slate-950"><GraduationCap className="h-5 w-5 text-indigo-700" aria-hidden="true" />{t("Vous ne trouvez pas votre établissement ?", "Can't find your institution?")}</h3>
            <p className="mt-2 text-sm leading-6 text-slate-700">{t("Faites évaluer gratuitement votre projet d'études : un conseiller vous oriente vers des établissements et des rentrées adaptés à votre profil et à votre budget.", "Get a free assessment of your study project: an advisor suggests institutions and intakes suited to your profile and budget.")}</p>
            <a href={buildFreeEvaluationHref("etudes")} className="mt-4 inline-flex min-h-11 items-center rounded-xl bg-indigo-800 px-4 text-sm font-black text-white hover:bg-indigo-900">{t("Évaluer mon projet d'études", "Assess my study project")}</a>
          </div>
        </div>
      </ServiceSection>

      <div id="etablissements" className="scroll-mt-24">
        <ServiceSection tone="blue" title={t("Établissements d'enseignement : recrutez en Afrique centrale avec 3M", "Higher-education institutions: recruit in Central Africa with 3M")} introduction={t("Universités publiques et privées, écoles et instituts du monde entier : 3M TRAVEL AGENCY, basée à Yaoundé (Cameroun) avec un bureau à Ottawa (Canada), présente vos programmes à des candidats non européens et vous transmet des dossiers vérifiés.", "Public and private universities, schools and institutes worldwide: 3M TRAVEL AGENCY, based in Yaoundé (Cameroon) with an office in Ottawa (Canada), presents your programmes to non-EU candidates and forwards verified files to you.")}>
          <ul className="grid gap-4 md:grid-cols-2" data-testid="university-promises">
            {institutionPromises.map(({ icon: Icon, title, text }) => (
              <li key={title} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <Icon className="h-6 w-6 text-indigo-700" aria-hidden="true" />
                <p className="mt-3 font-black text-slate-950">{title}</p>
                <p className="mt-1 text-sm leading-6 text-slate-700">{text}</p>
              </li>
            ))}
          </ul>
          <h3 className="mt-10 text-lg font-black text-slate-950">{t("Notre vérification avant toute mise en avant", "Our verification before any listing")}</h3>
          <ol className="mt-3 grid gap-3 sm:grid-cols-4" data-testid="university-verification-steps">
            {verificationSteps.map((step, index) => (
              <li key={step} className="flex gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-800"><span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-indigo-700 text-xs font-black text-white" aria-hidden="true">{index + 1}</span><span>{step}</span></li>
            ))}
          </ol>
          <p className="mt-6 text-sm text-slate-700" data-testid="university-language-switch">{en ? <a className="font-bold text-indigo-800 underline" href={UNIVERSITY_PAGE_PATHS.fr} hrefLang="fr">Version française de cette page</a> : <a className="font-bold text-indigo-800 underline" href={UNIVERSITY_PAGE_PATHS.en} hrefLang="en">English version for institutions</a>}</p>
          <p className="mt-4 text-sm text-slate-700">{t("Une demande ne fait pas d'un établissement un partenaire : votre nom n'apparaît qu'après accord écrit et vérification de vos programmes. Les décisions d'admission restent les vôtres.", "A request does not make an institution a partner: your name only appears after written agreement and verification of your programmes. Admission decisions remain yours.")}</p>
        </ServiceSection>
      </div>

      <div id={UNIVERSITY_PARTNERSHIP_FORM_ANCHOR} className="scroll-mt-24">
        <ServiceSection title={t("Demande de partenariat", "Partnership request")} introduction={t("Réservé aux établissements d'enseignement. Nous répondons par e-mail après vérification.", "For higher-education institutions only. We reply by email after verification.")}>
          <UniversityPartnershipForm />
        </ServiceSection>
      </div>
    </ServicePageShell>
  );
}

type FormState = {
  institutionName: string; countryCode: string; city: string; website: string; institutionKind: UniversityInstitutionKind; publicPrivate: "" | "public" | "private";
  contactName: string; contactRole: string; email: string; phone: string; programs: string; intakes: string; interests: UniversityInterest[]; message: string;
  displayConsent: boolean; privacyConsent: boolean; hp: string;
};
const EMPTY: FormState = { institutionName: "", countryCode: "", city: "", website: "", institutionKind: "university", publicPrivate: "", contactName: "", contactRole: "", email: "", phone: "", programs: "", intakes: "", interests: [], message: "", displayConsent: false, privacyConsent: false, hp: "" };

export function UniversityPartnershipForm() {
  const { t, language } = useLanguage();
  const en = language === "en";
  const [form, setForm] = useState<FormState>(EMPTY);
  const [error, setError] = useState("");
  const [done, setDone] = useState<{ reference: string; alreadyReceived: boolean } | null>(null);
  const submit = trpc.universityPartnership.submit.useMutation();
  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((current) => ({ ...current, [key]: value }));
  const L = UNIVERSITY_FIELD_LIMITS;

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    if (!form.interests.length) { setError(t("Cochez au moins un type de collaboration.", "Tick at least one type of collaboration.")); return; }
    if (!form.privacyConsent) { setError(t("Votre accord est nécessaire pour envoyer la demande.", "Your consent is required to send the request.")); return; }
    try {
      const result = await submit.mutateAsync({
        institutionName: form.institutionName, countryCode: form.countryCode, city: form.city || null, website: form.website || null,
        institutionKind: form.institutionKind, publicPrivate: form.publicPrivate || null, contactName: form.contactName, contactRole: form.contactRole || null,
        email: form.email, phone: form.phone || null, programs: form.programs || null, intakes: form.intakes || null, interests: form.interests,
        message: form.message || null, displayConsent: form.displayConsent, privacyConsent: form.privacyConsent, locale: en ? "en" : "fr", hp: form.hp || undefined,
      });
      trackEvent("university_partnership_submitted", { country: form.countryCode, kind: form.institutionKind });
      trackEvent("form_submitted", { page_path: window.location.pathname, form_name: "university_partnership", event_category: "partnership" });
      setDone(result);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t("L'envoi a échoué. Réessayez dans quelques instants.", "Sending failed. Please try again shortly."));
    }
  };

  if (done) {
    return (
      <div className="rounded-2xl border border-emerald-300 bg-emerald-50 p-6" role="status" data-testid="university-partnership-done">
        <p className="flex items-center gap-2 text-lg font-black text-emerald-950"><CheckCircle2 className="h-5 w-5" aria-hidden="true" />{done.alreadyReceived ? t("Votre demande est déjà enregistrée", "Your request is already on file") : t("Demande envoyée", "Request sent")}</p>
        <p className="mt-2 text-sm text-emerald-950">{t("Référence", "Reference")} : <strong>{done.reference}</strong>. {t("Notre équipe vérifie l'établissement puis vous répond par e-mail.", "Our team verifies the institution and then replies by email.")}</p>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:grid-cols-2 sm:p-6" data-testid="university-partnership-form" noValidate>
      <label className="text-sm font-semibold text-slate-800 sm:col-span-2">{t("Nom officiel de l'établissement", "Official name of the institution")} *<input className={fieldClass} required maxLength={L.institutionName} value={form.institutionName} onChange={(event) => set("institutionName", event.target.value)} /></label>
      <label className="text-sm font-semibold text-slate-800">{t("Pays", "Country")} *<select className={fieldClass} required value={form.countryCode} onChange={(event) => set("countryCode", event.target.value)}><option value="">{t("Choisir…", "Choose…")}</option>{WORLD_COUNTRY_ROWS.map((row) => <option key={row[0]} value={row[0]}>{row[1]}</option>)}</select></label>
      <label className="text-sm font-semibold text-slate-800">{t("Ville", "City")}<input className={fieldClass} maxLength={L.city} value={form.city} onChange={(event) => set("city", event.target.value)} /></label>
      <label className="text-sm font-semibold text-slate-800">{t("Type d'établissement", "Type of institution")} *<select className={fieldClass} value={form.institutionKind} onChange={(event) => set("institutionKind", event.target.value as UniversityInstitutionKind)}>{UNIVERSITY_INSTITUTION_KINDS.map((kind) => <option key={kind} value={kind}>{en ? UNIVERSITY_INSTITUTION_KIND_LABELS[kind].en : UNIVERSITY_INSTITUTION_KIND_LABELS[kind].fr}</option>)}</select></label>
      <label className="text-sm font-semibold text-slate-800">{t("Statut", "Status")}<select className={fieldClass} value={form.publicPrivate} onChange={(event) => set("publicPrivate", event.target.value as FormState["publicPrivate"])}><option value="">{t("Choisir…", "Choose…")}</option><option value="public">{t("Public", "Public")}</option><option value="private">{t("Privé", "Private")}</option></select></label>
      <label className="text-sm font-semibold text-slate-800 sm:col-span-2">{t("Site officiel", "Official website")}<input className={fieldClass} inputMode="url" maxLength={L.website} placeholder="www.example.edu" value={form.website} onChange={(event) => set("website", event.target.value)} /></label>
      <label className="text-sm font-semibold text-slate-800">{t("Personne à contacter", "Contact person")} *<input className={fieldClass} autoComplete="name" required maxLength={L.contactName} value={form.contactName} onChange={(event) => set("contactName", event.target.value)} /></label>
      <label className="text-sm font-semibold text-slate-800">{t("Fonction", "Role")}<input className={fieldClass} maxLength={L.contactRole} placeholder={t("Ex. Responsable des admissions internationales", "e.g. International admissions manager")} value={form.contactRole} onChange={(event) => set("contactRole", event.target.value)} /></label>
      <label className="text-sm font-semibold text-slate-800">{t("E-mail professionnel", "Work email")} *<input className={fieldClass} type="email" autoComplete="email" required maxLength={L.email} value={form.email} onChange={(event) => set("email", event.target.value)} /></label>
      <label className="text-sm font-semibold text-slate-800">{t("Téléphone / WhatsApp", "Phone / WhatsApp")}<input className={fieldClass} type="tel" autoComplete="tel" maxLength={L.phone} value={form.phone} onChange={(event) => set("phone", event.target.value)} /></label>
      <label className="text-sm font-semibold text-slate-800 sm:col-span-2">{t("Programmes ouverts aux candidats internationaux", "Programmes open to international candidates")}<textarea className={`${fieldClass} min-h-20 py-2`} maxLength={L.programs} placeholder={t("Niveaux, domaines, langue d'enseignement…", "Levels, fields, teaching language…")} value={form.programs} onChange={(event) => set("programs", event.target.value)} /></label>
      <label className="text-sm font-semibold text-slate-800 sm:col-span-2">{t("Rentrées et dates limites habituelles", "Usual intakes and deadlines")}<input className={fieldClass} maxLength={L.intakes} placeholder={t("Ex. septembre (limite 30 avril), janvier", "e.g. September (deadline 30 April), January")} value={form.intakes} onChange={(event) => set("intakes", event.target.value)} /></label>
      <fieldset className="sm:col-span-2">
        <legend className="text-sm font-semibold text-slate-800">{t("Collaboration souhaitée", "Collaboration you are interested in")} *</legend>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {UNIVERSITY_INTERESTS.map((interest) => (
            <label key={interest} className="flex items-start gap-2 rounded-lg border border-slate-200 p-3 text-sm text-slate-800">
              <input type="checkbox" className="mt-0.5 h-5 w-5" checked={form.interests.includes(interest)} onChange={(event) => set("interests", event.target.checked ? [...form.interests, interest] : form.interests.filter((item) => item !== interest))} />
              {en ? UNIVERSITY_INTEREST_LABELS[interest].en : UNIVERSITY_INTEREST_LABELS[interest].fr}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="text-sm font-semibold text-slate-800 sm:col-span-2">{t("Message (facultatif)", "Message (optional)")}<textarea className={`${fieldClass} min-h-24 py-2`} maxLength={L.message} value={form.message} onChange={(event) => set("message", event.target.value)} /></label>
      <div aria-hidden="true" className="absolute left-[-10000px] h-px w-px overflow-hidden"><label>Website<input tabIndex={-1} autoComplete="off" value={form.hp} onChange={(event) => set("hp", event.target.value)} /></label></div>
      <label className="flex items-start gap-2 text-sm text-slate-800 sm:col-span-2"><input type="checkbox" className="mt-1 h-5 w-5" checked={form.displayConsent} onChange={(event) => set("displayConsent", event.target.checked)} />{en ? UNIVERSITY_DISPLAY_CONSENT_TEXT.en : UNIVERSITY_DISPLAY_CONSENT_TEXT.fr}</label>
      <label className="flex items-start gap-2 text-sm text-slate-800 sm:col-span-2"><input type="checkbox" className="mt-1 h-5 w-5" checked={form.privacyConsent} onChange={(event) => set("privacyConsent", event.target.checked)} />{en ? UNIVERSITY_PRIVACY_CONSENT_TEXT.en : UNIVERSITY_PRIVACY_CONSENT_TEXT.fr} *</label>
      {error ? <p className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-900 sm:col-span-2" role="alert">{error}</p> : null}
      <div className="sm:col-span-2">
        <button type="submit" disabled={submit.isPending} className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-indigo-800 px-6 text-base font-black text-white hover:bg-indigo-900 disabled:opacity-60" data-testid="university-partnership-submit"><Building2 className="h-5 w-5" aria-hidden="true" />{submit.isPending ? t("Envoi…", "Sending…") : t("Envoyer la demande", "Send the request")}</button>
        <p className="mt-2 text-xs text-slate-600">{t("Sans frais. Une demande ne vaut ni accord ni publication.", "Free of charge. A request is neither an agreement nor a listing.")}</p>
      </div>
    </form>
  );
}
