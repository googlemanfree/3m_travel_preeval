import { ArrowRight, BriefcaseBusiness, Building2, CheckCircle, Download, Globe2, Info, ShieldCheck, UsersRound } from "lucide-react";
import { FaqSection } from "@/components/PageEnrichment";
import { PARTNERS_FAQ } from "@/data/pageEnrichment";

import { useLanguage } from "@/contexts/LanguageContext";
import { CORRIDOR_REGIONS, CORRIDOR_ROUTES } from "@shared/talentCorridor";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { PremiumCoverImage } from "@/components/PremiumCoverImage";
import { getServiceVisual } from "@/data/premiumVisuals";
import { INTERNATIONAL_BRAND } from "@/data/internationalBrand";
import { useEffect } from "react";
import { PARTNERS_HERO, PARTNERS_SEO } from "@/data/partnersJourney";
import { setPageSeo } from "@/lib/pageSeo";
import { PartnersJourneySections } from "@/components/PartnersJourneySections";
import { PARTNER_CATEGORIES, PARTNER_CATEGORY_LABELS, PARTNER_ROUTES } from "@shared/partnerModule";
import { PRESENTATION_JOURNEY_INTRO, PRESENTATION_JOURNEY_STEPS } from "@shared/presentationJourney";

const EMPLOYER_PROFILE_DELIVERABLES = [
  { fr: "Un CV actualisé.", en: "An updated CV." },
  { fr: "Une synthèse de l’expérience pertinente pour votre poste.", en: "A summary of experience relevant to your role." },
  { fr: "Les qualifications et justificatifs disponibles.", en: "Available qualifications and supporting documents." },
  { fr: "L’état des vérifications effectuées.", en: "The status of checks already completed." },
  { fr: "Les points restant à confirmer.", en: "Points still to be confirmed." },
  { fr: "La disponibilité du candidat.", en: "The candidate’s availability." },
  { fr: "Un interlocuteur 3M pour organiser les échanges et les entretiens.", en: "A 3M contact to organise exchanges and interviews." },
] as const;

/**
 * Hub public des 4 interfaces — porte d’entrée internationale pour recruteurs
 * et orientation claire vers client / agences / employeurs.
 */
export default function PartnersHub() {
  const { language } = useLanguage();
  const en = language === "en";
  const lang = en ? "en" : "fr";
  const t = (fr: string, english: string) => (en ? english : fr);
  const hero = PARTNERS_HERO[lang];
  useEffect(() => {
    setPageSeo(PARTNERS_SEO[lang]);
  }, [lang]);
  const visual = getServiceVisual("recrutement");

  const exportAnonymisedProfile = async () => {
    const { jsPDF } = await import("jspdf");
    const doc = new jsPDF({ unit: "mm", format: "a4" });
    doc.setFillColor(7, 27, 61);
    doc.rect(0, 0, 210, 28, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(16);
    doc.setFont("helvetica", "bold");
    doc.text("3M TRAVEL AGENCY", 18, 13);
    doc.setFontSize(9);
    doc.setFont("helvetica", "normal");
    doc.text(en ? "Anonymised partner profile — fictitious sample" : "Fiche partenaire anonymisée — exemple fictif", 18, 20);

    doc.setTextColor(15, 23, 42);
    doc.setFontSize(15);
    doc.setFont("helvetica", "bold");
    doc.text(en ? "Anonymised profile" : "Fiche anonymisée", 18, 43);
    doc.setFontSize(9);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(71, 85, 105);
    doc.text(en ? "Fictitious data shared only as a layout example." : "Données fictives présentées uniquement comme exemple de format.", 18, 50);

    const rows: Array<[string, string]> = en
      ? [["Code", "PRF-3M-4821"], ["Sector", "Healthcare — nursing"], ["Experience", "4–6 years"], ["Languages", "French · English B1"], ["Target region", "Europe"], ["Availability", "Within 3 months"]]
      : [["Code", "PRF-3M-4821"], ["Secteur", "Santé — soins infirmiers"], ["Expérience", "4–6 ans"], ["Langues", "Français · anglais B1"], ["Région cible", "Europe"], ["Disponibilité", "Sous 3 mois"]];
    let y = 66;
    rows.forEach(([label, value]) => {
      doc.setFillColor(241, 245, 249);
      doc.roundedRect(18, y - 6, 174, 12, 2, 2, "F");
      doc.setTextColor(100, 116, 139);
      doc.setFont("helvetica", "bold");
      doc.text(label.toUpperCase(), 24, y + 1);
      doc.setTextColor(15, 23, 42);
      doc.setFont("helvetica", "normal");
      doc.text(value, 82, y + 1);
      y += 16;
    });
    doc.setTextColor(71, 85, 105);
    doc.setFontSize(9);
    const privacy = en
      ? "Hidden by default: full name, phone, email, passport number, raw CV and address. Contact goes through 3M after candidate consent."
      : "Masqués par défaut : nom complet, téléphone, e-mail, passeport, CV brut et adresse. Le contact passe par 3M après consentement du candidat.";
    doc.text(doc.splitTextToSize(privacy, 174), 18, y + 8);
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(en ? "Illustrative document — not a candidate record." : "Document illustratif — ne constitue pas un dossier candidat.", 18, 280);
    doc.save("3m-fiche-anonymisee-exemple.pdf");
  };

  return (
    <main className="min-h-screen bg-[radial-gradient(circle_at_top_right,_rgba(135,185,255,0.25),_transparent_28rem),linear-gradient(160deg,_#071b3d_0%,_#0b2f6f_55%,_#1463ff_120%)]">
      <section className="relative mx-auto max-w-6xl overflow-hidden px-4 pb-10 pt-14 sm:pt-20" data-testid="partners-hub-hero">
        <PremiumCoverImage visual={visual} priority className="absolute inset-0" imgClassName="h-full w-full object-cover opacity-45" />
        <div className="absolute inset-0 bg-gradient-to-b from-[#071b3d]/70 via-[#0b2f6f]/80 to-[#0b2f6f]/95" />
        <div className="relative z-10">
        <p className="font-[family-name:var(--font-display)] text-2xl font-medium tracking-tight text-amber-200 sm:text-3xl">
          {INTERNATIONAL_BRAND.publicName}
        </p>
        <p className="mt-2 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.2em] text-sky-200">
          <Globe2 className="h-4 w-4" aria-hidden="true" />
          {en ? "Africa → Europe · Americas · Asia" : "Afrique → Europe · Amériques · Asie"}
        </p>
        <p className="mt-4 text-xs font-black uppercase tracking-[0.18em] text-amber-200">{hero.eyebrow}</p>
        <h1 className="carnet-title mt-2 max-w-4xl text-3xl tracking-tight text-white sm:text-4xl md:text-5xl">
          {hero.title}
        </h1>
        <p className="mt-5 max-w-3xl text-base leading-7 text-sky-100 sm:text-lg">
          {hero.lead}
        </p>
        <div className="mt-6 flex flex-wrap gap-2">
          {CORRIDOR_REGIONS.map((region) => (
            <span key={region.id} className="rounded-xl border border-white/25 bg-white/10 px-3 py-1.5 text-xs font-bold text-white">
              {en ? region.en : region.fr}
            </span>
          ))}
        </div>
        <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:flex-wrap" data-testid="partners-hero-ctas">
          <a href={PARTNER_ROUTES.register} data-testid="partners-hero-request" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-amber-300 px-5 py-3 text-sm font-black text-[#071b3d] hover:bg-amber-200">
            {hero.primary} <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </a>
          <a href={CORRIDOR_ROUTES.agenciesRegister} data-testid="partners-hero-agency" className="inline-flex min-h-12 items-center justify-center rounded-xl bg-white px-5 py-3 text-sm font-black text-blue-950 hover:bg-blue-50">
            {hero.agency}
          </a>
          <a href={PARTNER_ROUTES.login} data-testid="partners-hero-login" className="inline-flex min-h-12 items-center justify-center rounded-xl border border-white/40 bg-white/10 px-5 py-3 text-sm font-bold text-white hover:bg-white/20">
            {hero.login}
          </a>
        </div>
        <p className="mt-5 text-sm">
          <a href="/?project=travail#evaluation-multi" data-testid="partners-hero-candidate" className="font-semibold text-sky-100 underline underline-offset-4 hover:text-white">
            {hero.candidate}
          </a>
        </p>
        </div>
      </section>

      <PartnersJourneySections lang={lang} />

      <section className="mx-auto max-w-6xl px-4 pb-12" aria-labelledby="companies-partners-title" id="entreprises-partenaires" data-testid="companies-partners">
        <div className="rounded-3xl border border-white/20 bg-white/95 p-6 shadow-xl sm:p-8">
          <h2 id="companies-partners-title" className="text-2xl font-black text-[#071b3d] sm:text-3xl">{en ? "Companies & partners" : "Entreprises & partenaires"}</h2>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-700">
            {en
              ? "Employers, recruitment firms and placement agencies can join the platform, share their needs and work with our team. 3M TRAVEL AGENCY keeps the management of applications: we check each offer, confirm the candidate’s interest and coordinate the next steps."
              : "Employeurs, cabinets de recrutement et agences de placement peuvent rejoindre la plateforme, transmettre leurs besoins et collaborer avec notre équipe. 3M TRAVEL AGENCY conserve la gestion des candidatures : nous vérifions chaque offre, confirmons l’intérêt du candidat et coordonnons la suite."}
          </p>
          <ul className="mt-4 grid gap-3 sm:grid-cols-3" aria-label={en ? "Professional account types" : "Types de comptes professionnels"}>
            {PARTNER_CATEGORIES.map((category) => (
              <li key={category} className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                <p className="font-black text-slate-900">{en ? PARTNER_CATEGORY_LABELS[category].en : PARTNER_CATEGORY_LABELS[category].fr}</p>
                <p className="mt-1 text-sm text-slate-600">{en ? PARTNER_CATEGORY_LABELS[category].hintEn : PARTNER_CATEGORY_LABELS[category].hintFr}</p>
              </li>
            ))}
          </ul>
          <ol className="mt-5 grid gap-3 text-sm text-slate-700 sm:grid-cols-4" aria-label={en ? "How it works" : "Fonctionnement"}>
            {(en
              ? ["Request access with your company identification", "3M verifies your organisation and any required authorisation", "You activate your account through a personal secure link", "You see authorised profiles and submit needs; 3M coordinates"]
              : ["Vous demandez un accès avec l’identification de votre entreprise", "3M vérifie votre organisation et l’autorisation éventuellement requise", "Vous activez votre compte par un lien personnel sécurisé", "Vous consultez les profils autorisés et transmettez vos besoins ; 3M coordonne"]).map((step, index) => (
              <li key={step} className="flex gap-3 rounded-2xl border border-slate-200 p-3"><span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-blue-700 text-xs font-black text-white" aria-hidden="true">{index + 1}</span><span>{step}</span></li>
            ))}
          </ol>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <a href={PARTNER_ROUTES.register} data-testid="partners-cta-join" className="inline-flex min-h-12 items-center justify-center rounded-xl bg-blue-700 px-5 py-3 text-sm font-black text-white hover:bg-blue-800">{en ? "Become a partner" : "Devenir partenaire"}</a>
            <a href={PARTNER_ROUTES.registerNeed} data-testid="partners-cta-need" className="inline-flex min-h-12 items-center justify-center rounded-xl border border-blue-300 bg-blue-50 px-5 py-3 text-sm font-black text-blue-950 hover:bg-blue-100">{en ? "Submit a recruitment need" : "Transmettre un besoin de recrutement"}</a>
            <a href={PARTNER_ROUTES.login} data-testid="partners-cta-login" className="inline-flex min-h-12 items-center justify-center rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-black text-slate-900 hover:bg-slate-50">{en ? "Sign in" : "Se connecter"}</a>
          </div>
          <div className="mt-5 rounded-2xl border border-blue-200 bg-blue-50 p-4" data-testid="partners-partnership-card">
            <p className="font-black text-slate-900">{en ? "Travel agency or individual?" : "Agence de voyage ou particulier ?"}</p>
            <p className="mt-1 text-sm text-slate-700">{en ? "Refer clients to 3M under a written partnership agreement, with your commission set before you sign." : "Orientez des clients vers 3M dans le cadre d’un protocole d’accord écrit, avec votre commission fixée avant de signer."}</p>
            <a href="/partenariat" data-testid="partners-cta-partnership" className="mt-3 inline-flex min-h-11 items-center gap-2 text-sm font-black text-blue-800 underline underline-offset-2">{en ? "Become a partner" : "Devenir partenaire"} <ArrowRight className="h-4 w-4" aria-hidden="true" /></a>
          </div>
          <p className="mt-4 text-xs leading-5 text-slate-500">{en ? "Access is free of registration fees and subject to administrative validation. An inscription alone never makes a company an “official partner”; no name or logo is published without written authorisation." : "L’accès est sans frais d’inscription et soumis à validation administrative. Une simple inscription ne fait jamais d’une entreprise un « partenaire officiel » ; aucun nom ni logo n’est publié sans autorisation écrite."}</p>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 pb-16" aria-labelledby="four-interfaces-title">
        <h2 id="four-interfaces-title" className="text-sm font-black uppercase tracking-[0.18em] text-amber-200">
          {en ? "Four interfaces · one corridor" : "Quatre interfaces · un corridor"}
        </h2>
        <div className="mt-5 grid gap-4 md:grid-cols-2">
          <a href="/register" className="group rounded-2xl border border-white/20 bg-white/95 p-6 transition-[transform,box-shadow,background-color] duration-200 ease-out hover:-translate-y-1 hover:shadow-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 focus-visible:ring-offset-2 focus-visible:ring-offset-[#071b3d]" data-testid="partners-hub-client">
            <UsersRound className="h-8 w-8 text-[#0f2460]" aria-hidden="true" />
            <p className="mt-4 text-lg font-black text-slate-950">{en ? "1. Candidate space" : "1. Espace candidat"}</p>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              {en
                ? "Create an account, complete the assessment, consent to anonymised sharing, and become selectable."
                : "Créer un compte, compléter l’évaluation, consentir au partage anonymisé et devenir sélectionnable."}
            </p>
            <span className="mt-4 inline-flex items-center gap-2 text-sm font-bold text-[#1463ff]">
              {en ? "Register / sign in" : "S’inscrire / se connecter"} <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5" />
            </span>
          </a>

          <div className="rounded-2xl border border-white/20 bg-white/10 p-6 text-white transition-[transform,box-shadow,background-color] duration-200 ease-out hover:-translate-y-1 hover:bg-white/15 hover:shadow-2xl" data-testid="partners-hub-admin">
            <ShieldCheck className="h-8 w-8 text-amber-300" aria-hidden="true" />
            <p className="mt-4 text-lg font-black">{en ? "2. 3M operations" : "2. Pilotage 3M"}</p>
            <p className="mt-2 text-sm leading-6 text-sky-100">
              {en
                ? "Our team verifies organisations, prepares anonymised profiles and follows the administrative procedure after a selection — internal tools only."
                : "Notre équipe vérifie les organisations, prépare les profils anonymisés et suit la procédure administrative après une sélection — outils internes uniquement."}
            </p>
            <p className="mt-4 text-xs font-semibold uppercase tracking-wider text-sky-200">
              {en ? "Internal access only" : "Accès interne uniquement"}
            </p>
          </div>

          <div className="group rounded-2xl border border-white/20 bg-white/95 p-6 transition-[transform,box-shadow,background-color] duration-200 ease-out hover:-translate-y-1 hover:shadow-2xl" data-testid="partners-hub-agencies">
            <BriefcaseBusiness className="h-8 w-8 text-[#0f2460]" aria-hidden="true" />
            <p className="mt-4 text-lg font-black text-slate-950">{en ? "3. Placement agencies" : "3. Agences de placement"}</p>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              {en
                ? "Access eligible candidates from the 3M evaluation pipeline. Human verification before any credentials."
                : "Accéder aux candidats éligibles issus de l’évaluation 3M. Vérification humaine avant tout identifiant."}
            </p>
            <a href={CORRIDOR_ROUTES.agencies} className="mt-4 inline-flex items-center gap-2 text-sm font-bold text-[#1463ff] underline-offset-4 transition-[color,transform] duration-200 hover:text-[#0f2460] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1463ff] focus-visible:ring-offset-2">
              {en ? "Agency portal" : "Portail agences"} <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" />
            </a>
            <p className="mt-3 text-xs text-slate-500">
              <a href={CORRIDOR_ROUTES.agenciesLogin} className="font-semibold text-indigo-700 underline-offset-2 transition-colors duration-200 hover:text-[#0f2460] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-700 focus-visible:ring-offset-2">
                {en ? "Already verified? Sign in to the agency workspace" : "Déjà vérifié ? Ouvrir l’espace agence"}
              </a>
            </p>
          </div>

          <a href={CORRIDOR_ROUTES.employers} className="group rounded-2xl border border-white/20 bg-white/95 p-6 transition-[transform,box-shadow,background-color] duration-200 ease-out hover:-translate-y-1 hover:shadow-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 focus-visible:ring-offset-2 focus-visible:ring-offset-[#071b3d]" data-testid="partners-hub-employers">
            <Building2 className="h-8 w-8 text-[#0f2460]" aria-hidden="true" />
            <p className="mt-4 text-lg font-black text-slate-950">{en ? "4. Direct employers" : "4. Employeurs directs"}</p>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              {en
                ? "Review top anonymised profiles for Europe, the Americas and Asia. Select, then 3M handles admin follow-up."
                : "Examiner les meilleurs profils anonymisés pour l’Europe, les Amériques et l’Asie. Sélectionner, puis 3M gère le suivi admin."}
            </p>
            <span className="mt-4 inline-flex items-center gap-2 text-sm font-bold text-[#1463ff]">
              {en ? "Employer portal" : "Portail employeurs"} <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5" />
            </span>
          </a>
        </div>

        <div className="mt-8 rounded-2xl border border-white/20 bg-white/10 p-6 text-sky-50">
          <p className="font-black text-white">{en ? "Our sharing rules" : "Nos règles de partage"}</p>
          <ul className="mt-3 grid gap-2 text-sm leading-6 sm:grid-cols-2">
            <li>· {en ? "Organisation verification is mandatory" : "Vérification d’organisation obligatoire"}</li>
            <li>· {en ? "Candidate consent + anonymised profiles only" : "Consentement candidat + profils anonymisés uniquement"}</li>
            <li>· {en ? "No automatic access or hiring decision" : "Aucun accès automatique ni décision d’embauche"}</li>
            <li>· {en ? "Immigration outcome remains with authorities" : "La décision d’immigration reste aux autorités"}</li>
          </ul>
          <p className="mt-4 text-sm font-semibold text-amber-100" data-testid="partners-access-terms">
            {en
              ? "Partner access: no registration fee · manual verification within a few business days (confirmed in writing)."
              : "Accès partenaires : sans frais d’inscription · vérification manuelle sous quelques jours ouvrés (confirmée par écrit)."}
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Button asChild className="bg-white text-[#071b3d] hover:bg-sky-50">
              <a href="/?project=travail#evaluation-multi">{en ? "Candidate assessment" : "Évaluation candidat"}</a>
            </Button>
            <Button asChild variant="outline" className="border-white/40 bg-transparent text-white hover:bg-white/10 hover:text-white">
              <a href={CORRIDOR_ROUTES.agenciesRegister}>{en ? "Request agency access" : "Demander un accès agence"}</a>
            </Button>
            <Button asChild variant="outline" className="border-white/40 bg-transparent text-white hover:bg-white/10 hover:text-white">
              <a href={CORRIDOR_ROUTES.employersRegister}>{en ? "Request employer access" : "Demander un accès employeur"}</a>
            </Button>
          </div>
        </div>

        <aside className="mt-8 rounded-2xl border border-white/20 bg-white/95 p-6 text-slate-900" data-testid="anonymised-profile-sample" aria-labelledby="anonymised-sample-title">
          <h2 id="anonymised-sample-title" className="text-lg font-black text-slate-950">
            {en ? "Example of an anonymised profile" : "Exemple de fiche anonymisée"}
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            {en
              ? "Fictitious data — what a verified agency or employer sees before any contact through 3M."
              : "Données fictives — ce qu’une agence ou un employeur vérifié voit avant tout contact via 3M."}
          </p>
          <div className="mt-4 grid gap-4 sm:grid-cols-[7rem_1fr]">
            <div className="flex h-28 w-28 flex-col items-center justify-center rounded-2xl bg-gradient-to-br from-slate-200 to-slate-300 text-center text-xs font-bold uppercase tracking-wide text-slate-600" aria-hidden="true">
              <span>{en ? "Photo" : "Photo"}</span>
              <span>{en ? "hidden" : "masquée"}</span>
            </div>
            <dl className="grid gap-2 text-sm sm:grid-cols-2">
              <div><dt className="text-xs font-bold uppercase tracking-wide text-slate-500">{en ? "Code" : "Code"}</dt><dd className="font-semibold">PRF-3M-4821</dd></div>
              <div><dt className="text-xs font-bold uppercase tracking-wide text-slate-500">{en ? "Sector" : "Secteur"}</dt><dd className="font-semibold">{en ? "Healthcare — nursing" : "Santé — soins infirmiers"}</dd></div>
              <div><dt className="text-xs font-bold uppercase tracking-wide text-slate-500">{en ? "Experience" : "Expérience"}</dt><dd className="font-semibold">{en ? "4–6 years" : "4–6 ans"}</dd></div>
              <div><dt className="text-xs font-bold uppercase tracking-wide text-slate-500">{en ? "Languages" : "Langues"}</dt><dd className="font-semibold">{en ? "French · English B1" : "Français · anglais B1"}</dd></div>
              <div><dt className="text-xs font-bold uppercase tracking-wide text-slate-500">{en ? "Target region" : "Région cible"}</dt><dd className="font-semibold">{en ? "Europe" : "Europe"}</dd></div>
              <div><dt className="text-xs font-bold uppercase tracking-wide text-slate-500">{en ? "Availability" : "Disponibilité"}</dt><dd className="font-semibold">{en ? "Within 3 months" : "Sous 3 mois"}</dd></div>
            </dl>
          </div>
          <p className="mt-4 text-xs leading-5 text-slate-500">
            {en
              ? "Hidden by default: full name, phone, email, passport number, raw CV and address. Contact always goes through 3M after candidate consent."
              : "Masqués par défaut : nom complet, téléphone, e-mail, n° de passeport, CV brut et adresse. Le contact passe toujours par 3M après consentement du candidat."}
          </p>
          <Button
            type="button"
            variant="outline"
            onClick={exportAnonymisedProfile}
            className="mt-5 min-h-11 border-indigo-200 bg-white text-indigo-900 hover:bg-indigo-50"
            data-testid="export-anonymised-profile-pdf"
            aria-label={en ? "Download the anonymised profile example as PDF" : "Télécharger l’exemple de fiche anonymisée en PDF"}
          >
            <Download className="mr-2 h-4 w-4" aria-hidden="true" />
            {en ? "Download PDF example" : "Télécharger l’exemple PDF"}
          </Button>
        </aside>
      </section>
      <section
        id="home-employer-b2b"
        className="section-pad-tight border-y border-[#ece6d8] bg-3m-paper"
        data-testid="home-employer-b2b"
        aria-labelledby="home-employer-deliverables-title"
      >
        <div className="mx-auto max-w-6xl px-4">
          <div
            className="min-w-0 rounded-2xl border border-amber-200/70 bg-white p-4 shadow-sm sm:p-6 md:p-8"
            data-testid="home-employer-deliverables"
          >
            <p className="section-kicker">{t("Pour les employeurs", "For employers")}</p>
            <h2 id="home-employer-deliverables-title" className="mt-2 text-xl font-black text-slate-950 md:text-2xl">
              {t("Ce que vous recevez pour chaque profil", "What you receive for each profile")}
            </h2>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">
              {t(
                "Avant toute présentation, un administrateur 3M examine le dossier. Vous ne recevez que des profils préparés, consentants et alignés sur vos critères.",
                "Before any presentation, a 3M administrator reviews the file. You only receive prepared, consenting profiles aligned with your criteria.",
              )}
            </p>
            <ul className="mt-4 grid min-w-0 gap-2.5 sm:mt-5 sm:grid-cols-2">
              {EMPLOYER_PROFILE_DELIVERABLES.map((item) => (
                <li key={item.fr} className="flex items-start gap-2.5 text-sm font-medium leading-6 text-slate-800">
                  <CheckCircle className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                  <span>{item[lang]}</span>
                </li>
              ))}
            </ul>
            <p className="mt-5 max-w-3xl text-sm leading-6 text-slate-700">
              {t(
                "Transmettez-nous vos critères : notre équipe examine les profils correspondants avant toute présentation.",
                "Send us your criteria: our team reviews matching profiles before any presentation.",
              )}
            </p>
            <div className="mt-5 flex min-w-0 flex-col gap-3 sm:mt-6 sm:flex-row sm:flex-wrap sm:items-center">
              <a
                href={CORRIDOR_ROUTES.employersRegister}
                data-testid="home-employer-need-cta"
                className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#0a2b5c] px-4 py-3 text-center text-sm font-black text-white transition-colors hover:bg-[#071a36] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b8892c] focus-visible:ring-offset-2 sm:w-auto sm:px-5"
              >
                {t("Transmettre un besoin de recrutement", "Submit a recruitment need")}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </a>
              <a
                href={CORRIDOR_ROUTES.employersLogin}
                className="inline-flex min-h-12 w-full items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-3 text-center text-sm font-bold text-slate-800 transition hover:border-indigo-300 hover:text-indigo-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2 sm:w-auto sm:px-5"
              >
                {t("Déjà vérifié ? Accéder au portail", "Already verified? Open the portal")}
              </a>
            </div>
          </div>

          <div
            className="mt-6 min-w-0 rounded-2xl border border-[#ece6d8] bg-white p-4 sm:mt-8 sm:p-6 md:p-8"
            data-testid="home-presentation-journey"
            aria-labelledby="home-presentation-journey-title"
          >
            <p className="section-kicker">{PRESENTATION_JOURNEY_INTRO.badge[lang]}</p>
            <h3 id="home-presentation-journey-title" className="mt-2 text-xl font-black text-slate-950 md:text-2xl">
              {PRESENTATION_JOURNEY_INTRO.title[lang]}
            </h3>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">{PRESENTATION_JOURNEY_INTRO.lead[lang]}</p>
            <ol className="journey-connectors mt-5 grid gap-3 sm:mt-6 sm:grid-cols-2 lg:grid-cols-5">
              {PRESENTATION_JOURNEY_STEPS.map((step) => (
                <li key={step.id} className="min-w-0 rounded-xl border border-slate-200 bg-[#faf8f3] p-3.5 sm:p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-[family-name:var(--font-display)] text-2xl font-semibold leading-none text-[#0a2b5c] [font-variant-numeric:lining-nums]">{String(step.n).padStart(2, "0")}</span>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <button
                          type="button"
                          className="relative z-[2] inline-flex min-h-11 min-w-11 items-center justify-center rounded-full bg-white text-[#0a2b5c] transition hover:bg-[#faf8f3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                          aria-label={lang === "fr" ? `Explication : ${step.short.fr}` : `Explanation: ${step.short.en}`}
                        >
                          <Info className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </TooltipTrigger>
                      <TooltipContent side="top" sideOffset={8} className="max-w-[min(18rem,calc(100vw-2rem))]">
                        <span className="font-bold">{step.short[lang]}</span>
                        <span className="mt-1 block">{step.body[lang]}</span>
                      </TooltipContent>
                    </Tooltip>
                  </div>
                  <p className="mt-3 text-sm font-black text-slate-950">{step.title[lang]}</p>
                  <p className="mt-1.5 text-xs leading-5 text-slate-600">{step.body[lang]}</p>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>
      <FaqSection title={en ? "Frequently asked questions" : "Questions fréquentes"} introduction={en ? "How candidate profiles are shared, and who decides what." : "Comment les profils candidats sont partagés, et qui décide de quoi."} items={en ? PARTNERS_FAQ.en : PARTNERS_FAQ.fr} tone="slate" testId="partners-faq" />
    </main>
  );
}
