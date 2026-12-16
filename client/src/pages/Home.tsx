import { scrollBehavior } from "@/lib/motion";
import React, { useEffect, useState } from "react";
import { lazyWithTimeout } from "@/lib/lazyWithTimeout";
import { DeferredSection } from "@/components/DeferredSection";
import { motion } from "framer-motion";
import {
  Plane,
  CheckCircle, ArrowRight,
  Clock, Shield, ChevronUp, Info, MapPin, FileCheck, BookOpen, LayoutDashboard, Copy
} from "lucide-react";
import { Button } from "@/components/ui/button";
import MobileFold from "@/components/MobileFold";
import { COMPANY_FOUNDER, COMPANY_PROFILE, GROUP_LEGAL_NAME } from "@/lib/companyContacts";
import { INTERNATIONAL_BRAND } from "@/data/internationalBrand";

import HeroSectionVIP from "@/components/HeroSectionVIP";
import HomeSearchBar from "@/components/HomeSearchBar";
import { PublicFAQ } from "@/components/PublicFAQ";
const ApprovedReviewsSection = lazyWithTimeout(() => import("@/components/ApprovedReviewsSection"));
import { ReviewsErrorBoundary } from "@/components/ReviewsErrorBoundary";
const ProofGallerySection = lazyWithTimeout(() => import("@/components/ProofGallerySection"));
import HomeLiveStrips from "@/components/HomeLiveStrips";
import ServicesOverviewSection from "@/components/ServicesOverviewSection";
import QuickActionsSection from "@/components/QuickActionsSection";
import HomePrimaryPathsSection from "@/components/HomePrimaryPathsSection";
import DestinationsShowcaseSection from "@/components/DestinationsShowcaseSection";
const SimpleMultiProjectForm = lazyWithTimeout(() => import("@/components/SimpleMultiProjectForm").then((module) => ({ default: module.SimpleMultiProjectForm })));

const EvaluationFormModal = lazyWithTimeout(() => import("@/components/EvaluationFormModal").then((module) => ({ default: module.EvaluationFormModal })));
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useLanguage } from "@/contexts/LanguageContext";
import { CORRIDOR_ROUTES } from "@shared/talentCorridor";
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

const registrationYear = COMPANY_PROFILE.legalIdentifiers.registration.match(/\b(19|20)\d{2}\b/)?.[0];
const yaoundeOffice = COMPANY_PROFILE.offices.cameroon;

const WHATSAPP_NUMBER = "237698104832";


const fadeUp = {
  hidden: { opacity: 0, y: 10 },
  visible: (i = 0) => ({
    opacity: 1, y: 0,
    transition: { duration: 0.32, delay: Math.min(i, 4) * 0.05, ease: "easeOut" as const },
  }),
};

// Apparition commune des blocs de la page d'accueil (une seule durée, une seule courbe).
const sectionReveal = {
  initial: { opacity: 0, y: 10 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, amount: 0.12 },
  transition: { duration: 0.36, ease: "easeOut" as const },
};

/** Copie un identifiant officiel (RCCM, NIU) pour le coller dans la recherche du registre ; retour « Copié » pendant 2 s. */
function CopyIdentifierButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);
  return (
    <button
      type="button"
      className="copy-chip font-sans"
      data-copied={copied ? "true" : "false"}
      data-testid="copy-legal-identifier"
      aria-label={`Copier le ${label}`}
      onClick={() => {
        void navigator.clipboard?.writeText(value).then(() => setCopied(true), () => setCopied(false));
      }}
    >
      {copied ? <CheckCircle className="h-3.5 w-3.5" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5" aria-hidden="true" />}
      <span aria-live="polite">{copied ? "Copié" : "Copier"}</span>
    </button>
  );
}

// ─── Composant principal ──────────────────────────────────────────────────────
export default function Home() {
  const { t, language } = useLanguage();
  const [showEvalModal, setShowEvalModal] = useState(false);
  const [showBackToTop, setShowBackToTop] = useState(false);
  const [showStickyCta, setShowStickyCta] = useState(false);
  const [scrollProgress, setScrollProgress] = useState(0);
  const lang = language === "en" ? "en" : "fr";

  useEffect(() => {
    // Identique au titre prérendu (HOME_TITLE dans server/publicPrerender.ts) : il ne change plus après le chargement.
    document.title = "3M TRAVEL AGENCY | Agence de voyage, visas et mobilité";
  }, []);

  useEffect(() => {
    const isNearSection = (id: string) => {
      const el = document.getElementById(id);
      if (!el) return false;
      const rect = el.getBoundingClientRect();
      // Masquer la barre si la section cible occupe déjà le viewport (évite le doublon).
      return rect.top < window.innerHeight * 0.72 && rect.bottom > window.innerHeight * 0.28;
    };

    const handleScroll = () => {
      setShowBackToTop(window.scrollY > 520);
      const pastHero = window.scrollY > Math.min(480, window.innerHeight * 0.55);
      const nearFormOrFinal = isNearSection("evaluation-multi") || isNearSection("home-final-cta");
      setShowStickyCta(pastHero && !nearFormOrFinal);
      const scrollableHeight = document.documentElement.scrollHeight - window.innerHeight;
      setScrollProgress(scrollableHeight > 0 ? Math.min(100, Math.max(0, (window.scrollY / scrollableHeight) * 100)) : 0);
    };
    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    window.addEventListener("resize", handleScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", handleScroll);
      window.removeEventListener("resize", handleScroll);
    };
  }, []);

  useEffect(() => {
    const hash = window.location.hash;
    // Ancien ancre #evaluation : rediriger vers le formulaire public unique.
    if (hash !== "#evaluation-multi" && hash !== "#evaluation") return;
    if (hash === "#evaluation") {
      window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}#evaluation-multi`);
    }
    // Arrivée par un lien d'ancre : les sections du dessus se chargent après coup et changent la hauteur de la page.
    // On recale donc la position tant que la page bouge encore (au plus 4 s) et on s'arrête dès que la personne fait défiler elle-même.
    const scrollToEvaluation = () => {
      const target = document.getElementById("evaluation-multi");
      if (!target) return;
      const wanted = parseFloat(getComputedStyle(target).scrollMarginTop) || 0;
      if (Math.abs(target.getBoundingClientRect().top - wanted) > 2) target.scrollIntoView({ behavior: "auto", block: "start" });
    };
    let stopped = false;
    const stop = () => {
      if (stopped) return;
      stopped = true;
      observer?.disconnect();
      window.removeEventListener("wheel", stop);
      window.removeEventListener("touchstart", stop);
      window.removeEventListener("keydown", stop);
      window.removeEventListener("pointerdown", stop);
    };
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(() => { if (!stopped) scrollToEvaluation(); }) : null;
    observer?.observe(document.body);
    window.addEventListener("wheel", stop, { passive: true });
    window.addEventListener("touchstart", stop, { passive: true });
    window.addEventListener("keydown", stop);
    window.addEventListener("pointerdown", stop);
    const frame = window.requestAnimationFrame(scrollToEvaluation);
    const retry = window.setTimeout(scrollToEvaluation, 420);
    const end = window.setTimeout(stop, 4000);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(retry);
      window.clearTimeout(end);
      stop();
    };
  }, []);

  return (
    <main className="premium-page-shell min-h-screen font-sans" data-railway-autodeploy-test="2026-11-10">
      <div
        className="fixed inset-x-0 top-0 z-[70] h-[3px] bg-transparent"
        role="progressbar"
        aria-label="Progression du défilement de la page"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(scrollProgress)}
        data-testid="mobile-scroll-progress"
      >
        <div className="h-full origin-left bg-[#b8892c] transition-[width] duration-150 ease-out" style={{ width: `${scrollProgress}%` }} />
      </div>

      {/* ─── HEADER ─────────────────────────────────────────────────────── */}

      {/* ─── HERO ────────────────────────────────────────────────────────── */}
      <HeroSectionVIP
        onEvalClick={() => setShowEvalModal(true)}
        logoUrl="/logo-3m-hd.webp"
        whatsappNumber={WHATSAPP_NUMBER}
      />

      <HomeSearchBar />

      <nav
        id="mobile-home-nav"
        aria-label={t("Accès rapides mobile", "Mobile quick links")}
        className="sticky top-0 z-30 flex gap-2 overflow-x-auto border-b border-slate-200 bg-white/95 px-4 py-2 shadow-sm backdrop-blur sm:hidden"
      >
        <a href="#quick-actions-title" className="touch-target inline-flex shrink-0 items-center rounded-full bg-[#0a2b5c] px-4 text-xs font-bold text-white transition-transform active:scale-[0.97]">
          {t("Démarrer", "Start")}
        </a>
        <a href="#approved-reviews-title" className="touch-target inline-flex shrink-0 items-center rounded-full border border-slate-200 bg-white px-4 text-xs font-bold text-slate-700 transition-colors hover:border-[#0a2b5c]/40 hover:text-[#0a2b5c]">
          {t("Avis clients", "Reviews")}
        </a>
        <a href="#home-search" className="touch-target inline-flex shrink-0 items-center rounded-full border border-slate-200 bg-white px-4 text-xs font-bold text-slate-700 transition-colors hover:border-[#0a2b5c]/40 hover:text-[#0a2b5c]">
          {t("Rechercher", "Search")}
        </a>
        <a href="/procedures" className="touch-target inline-flex shrink-0 items-center rounded-full border border-slate-200 bg-white px-4 text-xs font-bold text-slate-700 transition-colors hover:border-[#0a2b5c]/40 hover:text-[#0a2b5c]">
          {t("Procédures", "Procedures")}
        </a>
      </nav>

      {/* Trois parcours prioritaires — orientation rapide avant le reste. */}
      <motion.div {...sectionReveal} className="mobile-section-transition">
        <HomePrimaryPathsSection />
      </motion.div>

      {/* Bandeaux défilants : actualités et procédures accompagnées. Les preuves ne défilent pas ici : la galerie juste dessous
          les montre déjà en entier (un seul endroit, plus lisible, et moins d'images à charger sur mobile). */}
      <HomeLiveStrips bands={["news", "procedures"]} />

      {/* Preuves + avis tôt : confiance avant le détail B2B. */}
      <motion.div {...sectionReveal} className="mobile-section-transition">
        <DeferredSection minHeight={247} minHeightMobile={300}><ProofGallerySection kickerNo="02" /></DeferredSection>
      </motion.div>

      <motion.div {...sectionReveal} className="mobile-section-transition">
        <ReviewsErrorBoundary>
          <DeferredSection minHeight={1800} minHeightMobile={2500}><ApprovedReviewsSection /></DeferredSection>
        </ReviewsErrorBoundary>
      </motion.div>

      {/* Autres services (dossier, vols, assurance…) — après la triade et les preuves. */}
      <motion.div {...sectionReveal} className="mobile-section-transition">
        <QuickActionsSection />
      </motion.div>

      {/* Corridor B2B — après réassurance candidat, pas dans le premier viewport. */}
      <section
        id="home-talent-corridor"
        aria-labelledby="home-b2b-title"
        className="section-pad-tight bg-3m-chart border-y border-[#071a36]"
        data-testid="home-talent-corridor"
      >
        <div className="mx-auto max-w-6xl px-4">
          <p className="font-[family-name:var(--font-display)] text-2xl font-medium tracking-tight text-amber-200 sm:text-3xl">
            {INTERNATIONAL_BRAND.publicName}
          </p>
          <p className="mt-2 text-[11px] font-bold uppercase tracking-[0.2em] text-sky-200">{INTERNATIONAL_BRAND.corridor}</p>
          <h2 id="home-b2b-title" className="mt-3 text-2xl font-black text-white md:text-3xl">{t("3M prépare et suit — les partenaires recrutent", "3M prepares and follows — partners recruit")}</h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-sky-100">
            {t(
              "Dossiers préparés et suivis par 3M. Agences et employeurs passés au contrôle d’identité 3M avant accès — sans promesse d’emploi ni de visa.",
              "Files prepared and followed by 3M. Agencies and employers pass a 3M identity check before access — without promising a job or visa.",
            )}
          </p>
          <p className="mt-2 text-xs text-sky-200/90">
            <a href="/verifier-une-agence" className="standalone-link font-bold text-sky-100 underline underline-offset-2 hover:text-white">
              {t("Comment nous vérifions une agence ou un employeur →", "How we verify an agency or employer →")}
            </a>
          </p>
          <div className="mt-5 grid gap-3 sm:grid-cols-3">
            <a href={CORRIDOR_ROUTES.partnersHub} className="group card-lift rounded-2xl border border-white/20 bg-white/95 p-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300">
              <p className="text-base font-black text-slate-950">{t("Entreprises & partenaires", "Companies & partners")}</p>
              <p className="mt-1 text-sm text-slate-600">{t("Candidat, admin 3M, agences et employeurs — un corridor traçable.", "Candidate, 3M admin, agencies and employers — one traceable corridor.")}</p>
              <span className="mt-3 inline-flex items-center text-sm font-bold text-[#0a2b5c]">{t("Voir le corridor →", "View the corridor →")}</span>
            </a>
            <a href={CORRIDOR_ROUTES.agencies} className="group card-lift rounded-2xl border border-white/20 bg-white/95 p-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300">
              <p className="text-base font-black text-slate-950">{t("Agences de placement", "Placement agencies")}</p>
              <p className="mt-1 text-sm text-slate-600">{t("Canal documenté : recevoir des profils consentants après contrôle 3M.", "Documented channel: receive consenting profiles after a 3M check.")}</p>
              <span className="mt-3 inline-flex items-center text-sm font-bold text-[#0a2b5c]">{t("Portail agence →", "Agency portal →")}</span>
            </a>
            <a href={CORRIDOR_ROUTES.employers} className="group card-lift rounded-2xl border border-white/20 bg-white/95 p-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300">
              <p className="text-base font-black text-slate-950">{t("Employeurs internationaux", "International employers")}</p>
              <p className="mt-1 text-sm text-slate-600">{t("Sélectionner, décider, renvoyer le retour dans le bon dossier 3M.", "Select, decide, return feedback into the correct 3M file.")}</p>
              <span className="mt-3 inline-flex items-center text-sm font-bold text-amber-700">{t("Portail employeur →", "Employer portal →")}</span>
            </a>
          </div>
          <p className="mt-5 text-center sm:text-left">
            <a href="#home-employer-b2b" className="inline-flex items-center gap-1.5 text-sm font-bold text-amber-200 underline-offset-4 hover:text-white hover:underline">
              {t("Ce que les employeurs reçoivent →", "What employers receive →")}
            </a>
          </p>
        </div>
      </section>

      <MobileFold anchorId="home-employer-b2b" label="Employeur : ce que vous recevez pour chaque profil" testId="home-employer-fold">
        {/* B2B détaillé — après réassurance, sans saturer le premier écran. */}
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
                  className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-3 text-center text-sm font-black text-[#071b3d] transition hover:bg-amber-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 focus-visible:ring-offset-2 sm:w-auto sm:px-5"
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
      </MobileFold>

      {/* ─── NOS SERVICES : mobilité internationale, travel et services administratifs/numériques ── */}
      <ServicesOverviewSection />

      {/* ─── NOS DESTINATIONS : grille des 23 pays de formation/emploi qualifie ── */}
      <DestinationsShowcaseSection />

      {/* ─── ÉVALUATION MULTI-PROJETS : ACTION PRINCIPALE ──────────────────── */}
      <section id="evaluation-multi" className="section-pad scroll-mt-24 bg-white">
        <div className="max-w-4xl mx-auto px-4">
          <motion.div initial="hidden" whileInView="visible" viewport={{ once: true }} variants={fadeUp} className="section-head">
            <p className="section-eyebrow mb-2">Gratuit · sans compte obligatoire · réponse sous 24 h ouvrées</p>
            <h2 className="text-3xl md:text-4xl font-extrabold text-gray-900 mb-4">Évaluez votre projet avant d’avancer</h2>
            <p className="text-gray-600 max-w-2xl mx-auto" data-testid="evaluation-response-sla">
              Indiquez votre objectif (travail, études ou tourisme) : un conseiller 3M oriente la procédure et les pièces utiles.
              Délai indicatif de réponse : <strong>sous 24 heures ouvrées</strong> après envoi. Un compte gratuit, facultatif, permet ensuite de suivre le dossier dans Mon espace.
            </p>
          </motion.div>
          <DeferredSection minHeight={460} minHeightMobile={490} label="Chargement du formulaire"><SimpleMultiProjectForm /></DeferredSection>
        </div>
      </section>

      {/* ─── ACCÈS RAPIDES : les contenus détaillés restent sur leurs pages dédiées ─── */}
      <motion.section
        initial={{ opacity: 0, y: 18 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.2 }}
        transition={{ duration: 0.55, ease: "easeOut" }}
        className="section-pad-tight border-y border-[#ece6d8] bg-3m-paper"
        aria-labelledby="home-quick-access-title"
      >
        <div className="mx-auto max-w-6xl px-4">
          <div className="mb-6 flex flex-col gap-2 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="section-kicker">Pour aller plus loin</p>
              <h2 id="home-quick-access-title" className="mt-2 text-2xl font-black text-slate-950 md:text-3xl">Choisissez votre prochaine étape</h2>
            </div>
            <a href="/procedures" className="inline-flex items-center gap-2 text-sm font-bold text-[#0a2b5c] hover:text-[#061a36]">
              Voir toutes les procédures <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </a>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <a href="/canada#simulateur-crs-canada" className="group card-lift rounded-xl border border-[#b8892c]/40 bg-white p-4 hover:border-[#0a2b5c]/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0a2b5c]">
              <p className="text-sm font-black text-slate-950">Canada · Simulateur CRS</p>
              <p className="premium-copy mt-1.5 text-sm">Score indicatif et estimation rapide — sans remplacer l’évaluation guidée.</p>
              <span className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-[#0a2b5c]">Ouvrir le simulateur CRS Canada <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" /></span>
            </a>
            <a href="/procedures" className="group card-lift rounded-xl border border-slate-200 bg-white p-4 hover:border-[#0a2b5c]/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0a2b5c]">
              <p className="text-sm font-black text-slate-950">Procédures par destination</p>
              <p className="premium-copy mt-1.5 text-sm">Comparer les pays, visas et sources officielles.</p>
              <span className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-[#0a2b5c]">Explorer les destinations <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" /></span>
            </a>
            <a href="/guide-procedures" className="group card-lift rounded-xl border border-slate-200 bg-white p-4 hover:border-[#0a2b5c]/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0a2b5c]" data-testid="home-guide-procedures">
              <p className="text-sm font-black text-slate-950">Guide PDF des procédures</p>
              <p className="premium-copy mt-1.5 text-sm">Bibliothèque travail / études / visiteur — même source que le traitement admin.</p>
              <span className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-[#0a2b5c]">Ouvrir le guide des procédures <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" /></span>
            </a>
            <a href="/contact" className="group card-lift rounded-xl border border-slate-200 bg-white p-4 hover:border-[#0a2b5c]/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0a2b5c]">
              <p className="text-sm font-black text-slate-950">Services et accompagnement</p>
              <p className="premium-copy mt-1.5 text-sm">Parler à l’agence pour un besoin précis.</p>
              <span className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-[#0a2b5c]">Nous contacter <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" /></span>
            </a>
          </div>
        </div>
      </motion.section>

      {/* ─── POURQUOI 3M : preuves concrètes, pas de slogans vides ─────────── */}
      <section aria-labelledby="why-3m-title" className="section-pad bg-white" data-testid="why-3m-section">
        <div className="mx-auto max-w-6xl px-4">
          <div className="mb-10 text-center md:mb-12">
            <p className="section-kicker mb-2">Pourquoi 3M TRAVEL AGENCY</p>
            <div className="premium-gold-rule mx-auto" aria-hidden="true" />
            <h2 id="why-3m-title" className="premium-section-title mb-3 mt-4 text-3xl md:text-4xl">Des preuves concrètes, pas des promesses vagues</h2>
            <p className="premium-section-lead mx-auto text-center">
              Agence enregistrée à Yaoundé{registrationYear ? ` depuis ${registrationYear}` : ""} ({COMPANY_PROFILE.legalIdentifiers.registration}). Fondée et dirigée par{" "}
              <a href="/about#aureol-donfack" className="font-semibold text-[#1e3a8a] underline-offset-2 hover:underline">
                {COMPANY_FOUNDER.name}
              </a>
              , fondateur et PDG de {GROUP_LEGAL_NAME}. {INTERNATIONAL_BRAND.promiseLine.fr} Nous préparons et suivons votre dossier — la décision finale reste celle des autorités compétentes.
            </p>
          </div>
          <div role="group"
            className="mx-auto mb-10 max-w-3xl rounded-2xl border border-slate-200 bg-slate-50/90 p-5 text-left sm:p-6"
            data-testid="home-legal-registration-proof"
            aria-labelledby="home-legal-registration-title"
          >
            <p className="section-kicker">Preuve d’enregistrement vérifiable</p>
            <h3 id="home-legal-registration-title" className="mt-2 text-lg font-black text-slate-950">
              Identité légale — {COMPANY_PROFILE.legalName}
            </h3>
            <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">Pays</dt>
                <dd className="mt-0.5 font-bold text-slate-900">{COMPANY_PROFILE.legalIdentifiers.country}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">Registre</dt>
                <dd className="mt-0.5 font-bold text-slate-900">{COMPANY_PROFILE.legalIdentifiers.registryAuthority}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">N° RCCM</dt>
                <dd className="mt-0.5 flex flex-wrap items-center gap-2 font-mono font-bold text-slate-900">
                  {COMPANY_PROFILE.legalIdentifiers.registration}
                  <CopyIdentifierButton value={COMPANY_PROFILE.legalIdentifiers.registration} label="N° RCCM" />
                </dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">NIU</dt>
                <dd className="mt-0.5 flex flex-wrap items-center gap-2 font-mono font-bold text-slate-900">
                  {COMPANY_PROFILE.legalIdentifiers.taxpayerId}
                  <CopyIdentifierButton value={COMPANY_PROFILE.legalIdentifiers.taxpayerId} label="NIU" />
                </dd>
              </div>
            </dl>
            <p className="mt-4 text-xs leading-5 text-slate-600">
              Copiez le numéro puis collez-le dans la recherche du portail RCCM-OHADA Cameroun (recherche par n° RCCM ou dénomination).
            </p>
            <div className="mt-3 flex flex-wrap gap-3 text-sm font-bold">
              <a
                href={COMPANY_PROFILE.legalIdentifiers.registryPortalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-blue-800 underline-offset-2 hover:underline"
              >
                Portail RCCM Cameroun ↗
              </a>
              <a
                href={COMPANY_PROFILE.legalIdentifiers.registrySearchUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-blue-800 underline-offset-2 hover:underline"
              >
                Recherche au registre ↗
              </a>
              <a href="/about" className="text-slate-700 underline-offset-2 hover:underline">
                Page À propos
              </a>
            </div>
          </div>
          <ul className="mb-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4" aria-label="Piliers internationaux">
            {INTERNATIONAL_BRAND.trustPillars.map((pillar) => (
              <li key={pillar.title.fr} className="premium-surface rounded-2xl p-5 text-left">
                <div className="premium-gold-rule" aria-hidden="true" />
                <h3 className="mt-3 text-base font-black text-slate-950">{pillar.title[lang]}</h3>
                <p className="mt-2 text-sm leading-6 text-slate-600">{pillar.text[lang]}</p>
              </li>
            ))}
          </ul>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                icon: MapPin,
                title: "Bureaux + suivi à distance",
                desc: `Yaoundé (accueil) et Ottawa (coordination sur RDV). Canal principal : WhatsApp ${yaoundeOffice.whatsappDisplay} (messages) — fixe ${yaoundeOffice.phoneDisplay} pour les appels vocaux uniquement.`,
                href: "/contact",
                linkLabel: "Voir le contact",
              },
              {
                icon: FileCheck,
                title: "Dossiers réellement traités",
                desc: "Extraits de dossiers publiés avec données masquées et accord des candidats — pour juger sur du concret.",
                href: "#proof-gallery-title",
                linkLabel: "Voir les preuves",
              },
              {
                icon: BookOpen,
                title: "Sources officielles",
                desc: "Chaque procédure s’appuie sur les portails institutionnels : vous savez d’où viennent les exigences.",
                href: "/sources-officielles",
                linkLabel: "Consulter les sources",
              },
              {
                icon: LayoutDashboard,
                title: "Suivi dans votre espace",
                desc: "Étapes, pièces à fournir et messages de l’équipe visibles dans votre espace client sécurisé.",
                href: "/login",
                linkLabel: "Accéder à mon espace",
              },
            ].map((item, i) => (
              <motion.article
                key={item.title}
                initial="hidden"
                whileInView="visible"
                viewport={{ once: true }}
                custom={i}
                variants={fadeUp}
                className="flex h-full flex-col rounded-2xl border border-slate-200 bg-white p-6 text-left transition-colors hover:border-[#0a2b5c]/35"
              >
                <div className="flex items-center gap-3" aria-hidden="true">
                  <span className="font-[family-name:var(--font-display)] text-2xl font-semibold leading-none text-[#0a2b5c] [font-variant-numeric:lining-nums]">{String(i + 1).padStart(2, "0")}</span>
                  <span className="h-px flex-1 bg-[repeating-linear-gradient(90deg,#b8892c_0_4px,transparent_4px_7px)]" />
                  <item.icon className="h-5 w-5 text-slate-500" />
                </div>
                <h3 className="mt-4 text-base font-black text-slate-950">{item.title}</h3>
                <p className="premium-copy mt-2 flex-1 text-[0.95rem]">{item.desc}</p>
                <a
                  href={item.href}
                  className="mt-4 inline-flex items-center gap-1.5 text-sm font-bold text-[#0a2b5c] hover:text-[#061a36] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0a2b5c]"
                >
                  {item.linkLabel} <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              </motion.article>
            ))}
          </div>
          <p className="premium-copy mx-auto mt-8 max-w-2xl text-center text-base">
            Besoin d’échanger avant de démarrer ?{" "}
            <a href={`https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent("Bonjour 3M TRAVEL AGENCY, je souhaite en savoir plus sur votre accompagnement.")}`} target="_blank" rel="noopener noreferrer" className="font-bold text-[#0a2b5c] underline decoration-[#b8892c]/60 underline-offset-4 hover:decoration-[#0a2b5c]">
              Écrire sur WhatsApp
            </a>
            {" · "}
            <a href="#evaluation-multi" className="font-bold text-orange-800 underline decoration-orange-700/50 underline-offset-4 hover:decoration-orange-800">
              Évaluer mon projet gratuitement
            </a>
          </p>
        </div>
      </section>
      <PublicFAQ />

      <PricingSection />


      <section className="section-pad bg-3m-chart relative overflow-hidden" data-testid="home-final-cta" aria-labelledby="home-final-cta-title">
        <div className="relative z-10 mx-auto max-w-4xl px-4 text-center">
          <p className="font-[family-name:var(--font-display)] text-2xl font-medium tracking-tight text-amber-200 sm:text-3xl">
            {INTERNATIONAL_BRAND.publicName}
          </p>
          <p className="mt-2 text-[11px] font-bold uppercase tracking-[0.2em] text-blue-100/90">{INTERNATIONAL_BRAND.corridor}</p>
          <h2 id="home-final-cta-title" className="mt-4 text-3xl font-extrabold text-white md:text-4xl">Prêt à structurer votre projet international ?</h2>
          <p className="premium-copy-on-dark mx-auto mt-4 max-w-2xl text-lg md:text-xl">
            {t(INTERNATIONAL_BRAND.heroSupport.fr, INTERNATIONAL_BRAND.heroSupport.en)}
          </p>
          <div className="mt-8 flex w-full flex-col items-center justify-center gap-3 sm:flex-row sm:gap-4">
            <a href="#evaluation-multi" className="w-full max-w-[22rem] sm:w-auto">
              <Button size="lg" className="min-h-12 w-full bg-orange-700 px-8 font-bold text-white shadow-sm transition-colors hover:bg-orange-800 active:translate-y-px">
                {t(INTERNATIONAL_BRAND.cta.evaluate.fr, INTERNATIONAL_BRAND.cta.evaluate.en)} <ArrowRight className="ml-2 h-5 w-5" aria-hidden="true" />
              </Button>
            </a>
            <a
              href={`https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent("Bonjour 3M TRAVEL AGENCY, je souhaite parler à un conseiller.")}`}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full max-w-[22rem] sm:w-auto"
            >
              <Button size="lg" variant="outline" className="min-h-12 w-full border-white/80 bg-transparent px-8 font-semibold text-white transition-colors hover:bg-white/10 active:translate-y-px">
                WhatsApp conseiller
              </Button>
            </a>
          </div>
          <p className="mx-auto mt-5 max-w-lg text-xs leading-5 text-blue-100/90">{t(INTERNATIONAL_BRAND.disclaimer.fr, INTERNATIONAL_BRAND.disclaimer.en)}</p>
          <p className="mt-4 text-sm text-blue-50">
            <a href="/sources-officielles" className="standalone-link font-semibold underline-offset-4 hover:underline">Sources officielles</a>
            {" · "}
            <a href="/contact" className="standalone-link font-semibold underline-offset-4 hover:underline">Contact agence</a>
            {" · "}
            <a href="/tarifs" className="standalone-link font-semibold underline-offset-4 hover:underline">Comprendre les tarifs</a>
          </p>
        </div>
      </section>

      {showEvalModal && <DeferredSection minHeight={0}><EvaluationFormModal isOpen={showEvalModal} onClose={() => setShowEvalModal(false)} /></DeferredSection>}

      {showStickyCta && (
        <div
          className="safe-bottom-sticky-cta fixed inset-x-0 bottom-0 z-40 border-t border-blue-100 bg-white/95 px-3 pt-2 shadow-[0_-8px_30px_-12px_rgba(15,47,111,0.28)] backdrop-blur md:hidden"
          data-testid="home-sticky-cta"
          role="region"
          aria-label={t("Action rapide d’évaluation", "Quick evaluation action")}
        >
          <div className="mx-auto flex max-w-lg flex-col gap-1 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
            <a
              href="#evaluation-multi"
              className="touch-target inline-flex min-h-11 flex-1 items-center justify-center rounded-xl bg-orange-700 px-3 text-center text-sm font-black text-white shadow-sm transition active:scale-[0.98]"
            >
              {t("Évaluer mon projet — gratuit", "Evaluate my project — free")}
            </a>
            <p className="px-1 text-center text-[11px] leading-4 text-slate-600">
              {t("Gratuit, sans compte : réponse sous 24 h ouvrées", "Free, no account: reply within 24 business hours")}
            </p>
          </div>
        </div>
      )}

      {showBackToTop && (
        <button
          type="button"
          aria-label="Retour en haut de la page"
          title="Retour en haut"
          onClick={() => window.scrollTo({ top: 0, behavior: scrollBehavior() })}
          className={`fixed left-4 z-40 inline-flex h-12 w-12 items-center justify-center rounded-full border border-blue-200 bg-white/95 text-blue-800 shadow-lg backdrop-blur transition-all duration-300 hover:-translate-y-1 hover:bg-blue-700 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 active:scale-95 md:bottom-6 md:left-6 ${
            showStickyCta
              ? "bottom-[calc(4.25rem+env(safe-area-inset-bottom))] md:bottom-6"
              : "bottom-[max(1.5rem,env(safe-area-inset-bottom))]"
          }`}
        >
          <ChevronUp className="h-5 w-5" aria-hidden="true" />
        </button>
      )}
    </main>
  );
}

// ─── Section Tarifs & Garanties ───────────────────────────────────────────────
function PricingSection() {
  const plans = [
    {
      id: "integral",
      icon: <Plane className="w-7 h-7" />,
      badge: null,
      title: "Règlement Intégral",
      subtitle: "Honoraires en une fois",
      code: "INT",
      color: "bg-[#0a2b5c]",
      badgeBg: "",
      textAccent: "text-sky-100",
      description: "Honoraires d’agence réglés en une fois pour la préparation et le suivi. Prestations, échéance unique et éventuel remboursement en cas d’arrêt sont confirmés par écrit avant paiement.",
      features: [
        "Prestations incluses listées avant engagement",
        "Échéance unique des honoraires d’agence",
        "Arrêt du dossier : conditions de remboursement écrites",
        "Frais consulaires / médicaux / biométriques exclus",
        "Décision de visa hors de notre contrôle",
      ],
      cta: "Demander cette formule",
      highlight: false,
    },
    {
      id: "echelonne",
      icon: <Clock className="w-7 h-7" />,
      badge: "Paiement étalé",
      title: "Échelonné Flexible",
      subtitle: "4 à 5 mois",
      code: "ÉCH",
      color: "bg-[#071a36]",
      badgeBg: "border border-amber-200/70 bg-[#071a36] text-amber-100",
      textAccent: "text-amber-200",
      description: "Honoraires d’agence échelonnés (souvent 4 à 5 mois). Éligibilité, calendrier, prestations et conséquences d’un arrêt de dossier sont fixés dans le protocole avant le 1er paiement.",
      features: [
        "Échéancier écrit avant le 1er règlement",
        "Prestations et critères d’éligibilité précisés",
        "Retard / arrêt : clauses du protocole applicables",
        "Frais tiers (autorités) non inclus",
        "Décision de visa hors de notre contrôle",
      ],
      cta: "Demander cette formule",
      highlight: true,
    },
    {
      id: "differe",
      icon: <Shield className="w-7 h-7" />,
      badge: "Sur éligibilité",
      title: "Paiement Différé",
      subtitle: "Part des honoraires en fin de suivi",
      code: "DIF",
      color: "bg-[#14532d]",
      badgeBg: "border border-emerald-100/60 bg-[#14532d] text-emerald-50",
      textAccent: "text-emerald-100",
      description: "Sous réserve d’éligibilité écrite, une part des honoraires peut être différée en fin de suivi. Aucun résultat consulaire n’est promis.",
      features: [
        "Critères d’éligibilité validés avant proposition",
        "Part différée définie dans le contrat",
        "Remboursement / arrêt : selon le protocole signé",
        "Frais tiers exclus · décision de visa hors contrôle",
      ],
      cta: "Vérifier mon éligibilité",
      highlight: false,
    },
  ];

  const phoneNumber = "237698104832";

  return (
    <section id="tarifs" className="section-pad bg-3m-paper">
      <div className="max-w-7xl mx-auto px-4">
        {/* En-tête */}
        <div className="section-head">
          <motion.p
            initial={{ opacity: 0, y: 10 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            className="section-kicker mb-2"
          >
            Nos formules
          </motion.p>
          <motion.h2
            initial={{ opacity: 0, y: 15 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ delay: 0.1 }}
            className="premium-section-title mb-4 text-3xl md:text-4xl"
          >
            Honoraires d’agence — en toute clarté
          </motion.h2>
          <motion.p
            initial={{ opacity: 0, y: 15 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ delay: 0.2 }}
            className="premium-section-lead mx-auto text-center"
          >
            Ces formules concernent uniquement nos honoraires d’accompagnement. Les frais gouvernementaux, consulaires, médicaux ou biométriques sont distincts et dépendent des autorités.
          </motion.p>
        </div>

        {/* Formules en billets : talon de couleur avec un code à trois lettres (même langage que les parcours de l'accueil),
            perforation, puis le détail. La formule mise en avant est signalée par un liseré doré, sans agrandissement ni halo. */}
        <div className="grid items-stretch gap-6 md:grid-cols-3">
          {plans.map((plan, i) => (
            <motion.article
              key={plan.id}
              initial={{ opacity: 0, y: 12 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: i * 0.06, duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
              className={`route-ticket ${plan.highlight ? "formula-ticket--featured" : ""}`}
              data-testid={`home-formula-${plan.id}`}
            >
              <div className={`route-ticket__stub ${plan.color}`}>
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-white/70">Formule {String(i + 1).padStart(2, "0")}</p>
                  <h3 className="mt-1 text-xl font-extrabold tracking-tight text-white">{plan.title}</h3>
                  <p className={`mt-0.5 text-sm font-semibold ${plan.textAccent}`}>{plan.subtitle}</p>
                </div>
                <span className="route-ticket__code text-white/85" aria-hidden="true">{plan.code}</span>
              </div>
              {plan.badge && (
                <p className="px-5 pt-4">
                  <span className={`inline-flex rounded-full px-3 py-1 text-[11px] font-bold uppercase tracking-[0.12em] ${plan.badgeBg}`}>{plan.badge}</span>
                </p>
              )}
              <div className="flex flex-1 flex-col px-5 pb-5 pt-4">
                <p className="premium-copy text-[0.95rem]">{plan.description}</p>
                <ul className="mt-5 flex-1 space-y-2.5">
                  {plan.features.map((f) => (
                    <li key={f} className="flex items-start gap-2 text-sm text-slate-700">
                      <CheckCircle className="mt-0.5 h-4 w-4 flex-shrink-0 text-[#b8892c]" aria-hidden="true" />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="route-ticket__perforation" aria-hidden="true" />
              <div className="p-4">
                <a
                  href={`https://wa.me/${phoneNumber}?text=${encodeURIComponent(`Bonjour 3M TRAVEL AGENCY ! Je suis intéressé(e) par la formule "${plan.title}". Pouvez-vous me donner plus d'informations ?`)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`inline-flex min-h-12 w-full items-center justify-center gap-2.5 rounded-xl px-4 py-3 text-center text-sm font-black text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${
                    plan.id === "differe"
                      ? "bg-[#14532d] hover:bg-[#0f3d21] focus-visible:ring-emerald-700"
                      : "bg-[#0a2b5c] hover:bg-[#061a36] focus-visible:ring-[#0a2b5c]"
                  }`}
                >
                  {plan.cta}
                  <span className="route-dash" aria-hidden="true" />
                  <ArrowRight className="-ml-1.5 h-4 w-4" aria-hidden="true" />
                </a>
              </div>
            </motion.article>
          ))}
        </div>

        {/* Note légale */}
        <motion.p
          initial={{ opacity: 0 }}
          whileInView={{ opacity: 1 }}
          viewport={{ once: true }}
          transition={{ delay: 0.4 }}
          className="mx-auto mt-8 max-w-2xl text-center text-xs leading-5 text-slate-600"
        >
          <Info className="mr-1 inline h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
          Honoraires 3M = accompagnement et suivi. Frais tiers = autorités / prestataires externes. Montants, échéances, éligibilité, remboursement et arrêt de dossier : conditions écrites avant paiement (voir aussi{" "}
          <a href="/conditions-utilisation" className="font-semibold text-[#0a2b5c] underline-offset-2 hover:underline">CGU</a>
          ). La décision de visa n’appartient qu’aux autorités.{" "}
          <a href="/tarifs" className="font-semibold text-[#0a2b5c] underline-offset-2 hover:underline">Page tarifs</a>
        </motion.p>
      </div>
    </section>
  );
}
