import { scrollBehavior } from "@/lib/motion";
import React, { useEffect, useState } from "react";
import { lazyWithTimeout } from "@/lib/lazyWithTimeout";
import { DeferredSection } from "@/components/DeferredSection";
import { motion } from "framer-motion";
import {
  Plane,
  CheckCircle, ArrowRight,
  Clock, Shield, ChevronUp, Info, MapPin, FileCheck, BookOpen, LayoutDashboard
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
const FlightBookingFAQ = lazyWithTimeout(() => import("@/components/FlightBookingFAQ").then((module) => ({ default: module.FlightBookingFAQ })));

const EvaluationFormModal = lazyWithTimeout(() => import("@/components/EvaluationFormModal").then((module) => ({ default: module.EvaluationFormModal })));
import ProfileVerificationModule from "@/components/ProfileVerificationModule";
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
  hidden: { opacity: 0, y: 20 },
  visible: (i = 0) => ({
    opacity: 1, y: 0,
    transition: { duration: 0.4, delay: i * 0.07, ease: "easeOut" as const },
  }),
};

// Apparition commune des blocs de la page d'accueil (une seule durée, une seule courbe).
const sectionReveal = {
  initial: { opacity: 0, y: 18 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, amount: 0.12 },
  transition: { duration: 0.48, ease: "easeOut" as const },
};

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
        className="fixed inset-x-0 top-0 z-[70] h-1 bg-white/20"
        role="progressbar"
        aria-label="Progression du défilement de la page"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(scrollProgress)}
        data-testid="mobile-scroll-progress"
      >
        <div className="h-full origin-left bg-gradient-to-r from-[#d5a84b] via-[#f3c969] to-[#165dff] transition-[width] duration-150 ease-out" style={{ width: `${scrollProgress}%` }} />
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
        <a href="#quick-actions-title" className="touch-target inline-flex shrink-0 items-center rounded-full bg-blue-900 px-4 text-xs font-bold text-white transition-transform active:scale-[0.97]">
          {t("Démarrer", "Start")}
        </a>
        <a href="#approved-reviews-title" className="touch-target inline-flex shrink-0 items-center rounded-full border border-slate-200 bg-white px-4 text-xs font-bold text-slate-700 transition-colors hover:border-blue-300 hover:text-blue-800">
          {t("Avis clients", "Reviews")}
        </a>
        <a href="#home-search" className="touch-target inline-flex shrink-0 items-center rounded-full border border-slate-200 bg-white px-4 text-xs font-bold text-slate-700 transition-colors hover:border-blue-300 hover:text-blue-800">
          {t("Rechercher", "Search")}
        </a>
        <a href="/procedures" className="touch-target inline-flex shrink-0 items-center rounded-full border border-slate-200 bg-white px-4 text-xs font-bold text-slate-700 transition-colors hover:border-blue-300 hover:text-blue-800">
          {t("Procédures", "Procedures")}
        </a>
      </nav>

      {/* Trois parcours prioritaires — orientation rapide avant le reste. */}
      <motion.div {...sectionReveal} className="mobile-section-transition">
        <HomePrimaryPathsSection />
      </motion.div>

      {/* Bandeaux défilants : actualités, procédures accompagnées, visas et dossiers obtenus (preuves masquées). */}
      <HomeLiveStrips />

      {/* Preuves + avis tôt : confiance avant le détail B2B. */}
      <motion.div {...sectionReveal} className="mobile-section-transition">
        <DeferredSection minHeight={247} minHeightMobile={300}><ProofGallerySection /></DeferredSection>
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
        className="section-pad-tight border-y border-indigo-100 bg-gradient-to-br from-[#071b3d] via-[#0b2f6f] to-[#1463ff]"
        data-testid="home-talent-corridor"
      >
        <div className="mx-auto max-w-6xl px-4">
          <p className="font-[Georgia,Cambria,'Times_New_Roman',serif] text-2xl font-normal tracking-tight text-amber-200 sm:text-3xl">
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
            <a href="/verifier-une-agence" className="standalone-link font-bold underline-offset-2 hover:underline">
              {t("Comment nous vérifions une agence ou un employeur →", "How we verify an agency or employer →")}
            </a>
          </p>
          <div className="mt-5 grid gap-3 sm:grid-cols-3">
            <a href={CORRIDOR_ROUTES.partnersHub} className="group card-lift rounded-2xl border border-white/20 bg-white/95 p-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300">
              <p className="text-base font-black text-slate-950">{t("Entreprises & partenaires", "Companies & partners")}</p>
              <p className="mt-1 text-sm text-slate-600">{t("Candidat, admin 3M, agences et employeurs — un corridor traçable.", "Candidate, 3M admin, agencies and employers — one traceable corridor.")}</p>
              <span className="mt-3 inline-flex items-center text-sm font-bold text-indigo-700">{t("Voir le corridor →", "View the corridor →")}</span>
            </a>
            <a href={CORRIDOR_ROUTES.agencies} className="group card-lift rounded-2xl border border-white/20 bg-white/95 p-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300">
              <p className="text-base font-black text-slate-950">{t("Agences de placement", "Placement agencies")}</p>
              <p className="mt-1 text-sm text-slate-600">{t("Canal documenté : recevoir des profils consentants après contrôle 3M.", "Documented channel: receive consenting profiles after a 3M check.")}</p>
              <span className="mt-3 inline-flex items-center text-sm font-bold text-indigo-700">{t("Portail agence →", "Agency portal →")}</span>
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
          className="section-pad-tight border-y border-amber-100 bg-gradient-to-b from-slate-50 to-white"
          data-testid="home-employer-b2b"
          aria-labelledby="home-employer-deliverables-title"
        >
          <div className="mx-auto max-w-6xl px-4">
            <div
              className="min-w-0 rounded-2xl border border-amber-200/70 bg-white p-4 shadow-sm sm:p-6 md:p-8"
              data-testid="home-employer-deliverables"
            >
              <p className="text-xs font-black uppercase tracking-[0.16em] text-amber-700">{t("Pour les employeurs", "For employers")}</p>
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
              className="mt-6 min-w-0 rounded-2xl border border-indigo-100 bg-indigo-50/40 p-4 sm:mt-8 sm:p-6 md:p-8"
              data-testid="home-presentation-journey"
              aria-labelledby="home-presentation-journey-title"
            >
              <p className="text-xs font-black uppercase tracking-[0.16em] text-indigo-700">{PRESENTATION_JOURNEY_INTRO.badge[lang]}</p>
              <h3 id="home-presentation-journey-title" className="mt-2 text-xl font-black text-slate-950 md:text-2xl">
                {PRESENTATION_JOURNEY_INTRO.title[lang]}
              </h3>
              <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">{PRESENTATION_JOURNEY_INTRO.lead[lang]}</p>
              <ol className="journey-connectors mt-5 grid gap-3 sm:mt-6 sm:grid-cols-2 lg:grid-cols-5">
                {PRESENTATION_JOURNEY_STEPS.map((step) => (
                  <li key={step.id} className="min-w-0 rounded-xl border border-white bg-white p-3.5 shadow-sm sm:p-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-indigo-700 text-xs font-black text-white">{step.n}</span>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <button
                            type="button"
                            className="relative z-[2] inline-flex min-h-11 min-w-11 items-center justify-center rounded-full bg-white text-indigo-700 transition hover:bg-indigo-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600"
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

      <ProfileVerificationModule />

      {/* ─── NOS SERVICES : mobilité internationale, travel et services administratifs/numériques ── */}
      <ServicesOverviewSection />

      {/* ─── PROCÉDURES LES PLUS DEMANDÉES : liens directs vers les pages de service dédiées ── */}
      <section aria-label="Procédures les plus demandées" className="section-pad-tight bg-white">
        <div className="max-w-5xl mx-auto px-4">
          <h2 className="text-xl md:text-2xl font-black text-slate-950 text-center mb-2">Depuis l’Afrique vers le monde — parcours les plus demandés</h2>
          <p className="premium-section-lead mx-auto mb-6 text-center">Candidats de tous les pays africains : commencez par la destination qui correspond à votre projet. Chaque fiche détaille les étapes et les documents à préparer.</p>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
            {[
              { href: "/procedures/canada-travail", flag: "🇨🇦", label: "Canada — Travail" },
              { href: "/procedures/canada-etudes", flag: "🇨🇦", label: "Canada — Études" },
              { href: "/procedures/france-etudes", flag: "🇫🇷", label: "Études en France" },
              { href: "/procedures/allemagne-travail", flag: "🇩🇪", label: "Allemagne — Travail" },
              { href: "/evisas", flag: "🌍", label: "e-Visa" },
            ].map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="card-lift flex flex-col items-center gap-1.5 rounded-2xl border border-slate-200 bg-slate-50 px-3 py-4 text-center hover:border-blue-300 hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                <span className="text-2xl" aria-hidden="true">{item.flag}</span>
                <span className="text-xs font-bold text-slate-800">{item.label}</span>
              </a>
            ))}
          </div>
          <p className="mt-4 text-center">
            <a href="/procedures" className="text-sm font-bold text-blue-700 hover:text-blue-900">Consulter le catalogue des procédures documentées →</a>
          </p>
          <p className="mt-2 text-center text-sm text-slate-700" data-testid="home-central-africa-link">
            Vous êtes au Cameroun, au Gabon, au Congo, en RDC ou au Tchad ? <a href="/afrique-centrale" className="font-bold text-blue-700 underline underline-offset-4 hover:text-blue-900">Découvrez notre accompagnement depuis l’Afrique centrale →</a>
          </p>
        </div>
      </section>

      {/* ─── NOS DESTINATIONS : grille des 23 pays de formation/emploi qualifie ── */}
      <DestinationsShowcaseSection />

      {/* ─── ÉVALUATION MULTI-PROJETS : ACTION PRINCIPALE ──────────────────── */}
      <section id="evaluation-multi" className="section-pad scroll-mt-24 bg-gradient-to-b from-white to-blue-50">
        <div className="max-w-4xl mx-auto px-4">
          <motion.div initial="hidden" whileInView="visible" viewport={{ once: true }} variants={fadeUp} className="section-head">
            <p className="section-eyebrow mb-2">Gratuit · compte candidat requis pour envoyer · réponse sous 24 h ouvrées</p>
            <h2 className="text-3xl md:text-4xl font-extrabold text-gray-900 mb-4">Évaluez votre projet avant d’avancer</h2>
            <p className="text-gray-600 max-w-2xl mx-auto" data-testid="evaluation-response-sla">
              Indiquez votre objectif (travail, études ou tourisme) : un conseiller 3M oriente la procédure et les pièces utiles.
              Délai indicatif de réponse : <strong>sous 24 heures ouvrées</strong> après envoi. Compte ensuite pour le suivi dans Mon espace.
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
        className="section-pad-tight border-y border-slate-200 bg-slate-50"
        aria-labelledby="home-quick-access-title"
      >
        <div className="mx-auto max-w-6xl px-4">
          <div className="mb-6 flex flex-col gap-2 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="text-xs font-black uppercase tracking-[0.18em] text-blue-700">Pour aller plus loin</p>
              <h2 id="home-quick-access-title" className="mt-1 text-2xl font-black text-slate-950 md:text-3xl">Choisissez votre prochaine étape</h2>
            </div>
            <a href="/procedures" className="inline-flex items-center gap-2 text-sm font-bold text-blue-700 hover:text-blue-900">
              Voir toutes les procédures <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </a>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <a href="/canada#simulateur-crs-canada" className="group card-lift rounded-xl border border-blue-200 bg-white p-4 hover:border-blue-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600">
              <p className="text-sm font-black text-slate-950">Canada · Simulateur CRS</p>
              <p className="premium-copy mt-1.5 text-sm">Score indicatif et estimation rapide — sans remplacer l’évaluation guidée.</p>
              <span className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-blue-700">Ouvrir le simulateur CRS Canada <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" /></span>
            </a>
            <a href="/procedures" className="group card-lift rounded-xl border border-slate-200 bg-white p-4 hover:border-blue-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600">
              <p className="text-sm font-black text-slate-950">Procédures par destination</p>
              <p className="premium-copy mt-1.5 text-sm">Comparer les pays, visas et sources officielles.</p>
              <span className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-blue-700">Explorer les destinations <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" /></span>
            </a>
            <a href="/guide-procedures" className="group card-lift rounded-xl border border-slate-200 bg-white p-4 hover:border-blue-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600" data-testid="home-guide-procedures">
              <p className="text-sm font-black text-slate-950">Guide PDF des procédures</p>
              <p className="premium-copy mt-1.5 text-sm">Bibliothèque travail / études / visiteur — même source que le traitement admin.</p>
              <span className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-blue-700">Ouvrir le guide des procédures <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" /></span>
            </a>
            <a href="/contact" className="group card-lift rounded-xl border border-slate-200 bg-white p-4 hover:border-blue-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600">
              <p className="text-sm font-black text-slate-950">Services et accompagnement</p>
              <p className="premium-copy mt-1.5 text-sm">Parler à l’agence pour un besoin précis.</p>
              <span className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-blue-700">Nous contacter <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" /></span>
            </a>
          </div>
        </div>
      </motion.section>

      {/* ─── POURQUOI 3M : preuves concrètes, pas de slogans vides ─────────── */}
      <section aria-labelledby="why-3m-title" className="section-pad bg-white" data-testid="why-3m-section">
        <div className="mx-auto max-w-6xl px-4">
          <div className="mb-10 text-center md:mb-12">
            <p className="mb-2 text-sm font-bold uppercase tracking-widest text-[#2563eb]">Pourquoi 3M TRAVEL AGENCY</p>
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
            <p className="text-xs font-black uppercase tracking-[0.16em] text-blue-700">Preuve d’enregistrement vérifiable</p>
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
                <dd className="mt-0.5 font-mono font-bold text-slate-900">{COMPANY_PROFILE.legalIdentifiers.registration}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">NIU</dt>
                <dd className="mt-0.5 font-mono font-bold text-slate-900">{COMPANY_PROFILE.legalIdentifiers.taxpayerId}</dd>
              </div>
            </dl>
            <p className="mt-4 text-xs leading-5 text-slate-600">
              Vérifiez ces identifiants sur le portail RCCM-OHADA Cameroun (recherche par n° RCCM ou dénomination).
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
                color: "text-[#1e3a8a] bg-[#dbeafe]",
              },
              {
                icon: FileCheck,
                title: "Dossiers réellement traités",
                desc: "Extraits de dossiers publiés avec données masquées et accord des candidats — pour juger sur du concret.",
                href: "#proof-gallery-title",
                linkLabel: "Voir les preuves",
                color: "text-[#2563eb] bg-[#eff6ff]",
              },
              {
                icon: BookOpen,
                title: "Sources officielles",
                desc: "Chaque procédure s’appuie sur les portails institutionnels : vous savez d’où viennent les exigences.",
                href: "/sources-officielles",
                linkLabel: "Consulter les sources",
                color: "text-[#0369a1] bg-[#e0f2fe]",
              },
              {
                icon: LayoutDashboard,
                title: "Suivi dans votre espace",
                desc: "Étapes, pièces à fournir et messages de l’équipe visibles dans votre espace client sécurisé.",
                href: "/login",
                linkLabel: "Accéder à mon espace",
                color: "text-[#0f766e] bg-[#ccfbf1]",
              },
            ].map((item, i) => (
              <motion.article
                key={item.title}
                initial="hidden"
                whileInView="visible"
                viewport={{ once: true }}
                custom={i}
                variants={fadeUp}
                className="flex h-full flex-col rounded-2xl border border-slate-200 bg-slate-50/80 p-6 text-left transition-colors hover:border-blue-200 hover:bg-white"
              >
                <div className={`flex h-12 w-12 items-center justify-center rounded-2xl ${item.color}`} aria-hidden="true">
                  <item.icon className="h-6 w-6" />
                </div>
                <h3 className="mt-4 text-base font-black text-slate-950">{item.title}</h3>
                <p className="premium-copy mt-2 flex-1 text-[0.95rem]">{item.desc}</p>
                <a
                  href={item.href}
                  className="mt-4 inline-flex items-center gap-1.5 text-sm font-bold text-blue-700 hover:text-blue-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                >
                  {item.linkLabel} <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              </motion.article>
            ))}
          </div>
          <p className="premium-copy mx-auto mt-8 max-w-2xl text-center text-base">
            Besoin d’échanger avant de démarrer ?{" "}
            <a href={`https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent("Bonjour 3M TRAVEL AGENCY, je souhaite en savoir plus sur votre accompagnement.")}`} target="_blank" rel="noopener noreferrer" className="font-bold text-blue-700 underline-offset-4 hover:underline">
              Écrire sur WhatsApp
            </a>
            {" · "}
            <a href="#evaluation-multi" className="font-bold text-blue-700 underline-offset-4 hover:underline">
              Évaluer mon projet gratuitement
            </a>
          </p>
        </div>
      </section>
      <PublicFAQ />

      <PricingSection />

      <DeferredSection minHeight={1450} minHeightMobile={1870}><FlightBookingFAQ /></DeferredSection>

      <section className="section-pad relative overflow-hidden" style={{ background: "linear-gradient(135deg, #061a36 0%, #0a3264 48%, #165dff 100%)" }} data-testid="home-final-cta" aria-labelledby="home-final-cta-title">
        <div className="fx-aurora" aria-hidden="true" />
        <div className="relative z-10 mx-auto max-w-4xl px-4 text-center">
          <p className="font-[Georgia,Cambria,'Times_New_Roman',serif] text-2xl font-normal tracking-tight text-amber-200 sm:text-3xl">
            {INTERNATIONAL_BRAND.publicName}
          </p>
          <p className="mt-2 text-[11px] font-bold uppercase tracking-[0.2em] text-blue-100/90">{INTERNATIONAL_BRAND.corridor}</p>
          <h2 id="home-final-cta-title" className="mt-4 text-3xl font-extrabold text-white md:text-4xl">Prêt à structurer votre projet international ?</h2>
          <p className="premium-copy-on-dark mx-auto mt-4 max-w-2xl text-lg md:text-xl">
            {t(INTERNATIONAL_BRAND.heroSupport.fr, INTERNATIONAL_BRAND.heroSupport.en)}
          </p>
          <div className="mt-8 flex w-full flex-col items-center justify-center gap-3 sm:flex-row sm:gap-4">
            <a href="#evaluation-multi" data-magnetic className="w-full max-w-[22rem] sm:w-auto">
              <Button size="lg" className="min-h-12 w-full bg-white px-8 font-bold text-[#1e3a8a] shadow-xl transition-transform hover:bg-[#dbeafe] active:scale-[0.97]">
                {t(INTERNATIONAL_BRAND.cta.evaluate.fr, INTERNATIONAL_BRAND.cta.evaluate.en)} <ArrowRight className="ml-2 h-5 w-5" aria-hidden="true" />
              </Button>
            </a>
            <a
              href={`https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent("Bonjour 3M TRAVEL AGENCY, je souhaite parler à un conseiller.")}`}
              target="_blank"
              rel="noopener noreferrer"
              data-magnetic
              className="w-full max-w-[22rem] sm:w-auto"
            >
              <Button size="lg" variant="outline" className="min-h-12 w-full border-white px-8 font-semibold text-white transition-transform hover:bg-white/10 active:scale-[0.97]">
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
              className="touch-target inline-flex min-h-11 flex-1 items-center justify-center rounded-xl bg-gradient-to-r from-orange-500 to-orange-600 px-3 text-center text-sm font-black text-white shadow-md shadow-orange-900/20 transition active:scale-[0.98]"
            >
              {t("Évaluer mon projet — gratuit", "Evaluate my project — free")}
            </a>
            <p className="px-1 text-center text-[11px] leading-4 text-slate-600">
              {t("Compte requis avant l’évaluation complète", "An account is required before the full evaluation")}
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
      subtitle: "Traitement accéléré",
      color: "from-[#1e3a8a] to-[#2563eb]",
      borderColor: "border-[#2563eb]/30",
      badgeBg: "",
      textAccent: "text-[#7cb9e8]",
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
      badge: "Le plus choisi",
      title: "Échelonné Flexible",
      subtitle: "4 à 5 mois",
      color: "from-[#2563eb] to-[#1d4ed8]",
      borderColor: "border-[#2563eb]",
      badgeBg: "bg-yellow-400 text-yellow-900",
      textAccent: "text-yellow-300",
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
      color: "from-[#059669] to-[#047857]",
      borderColor: "border-emerald-500/40",
      badgeBg: "bg-emerald-400 text-emerald-900",
      textAccent: "text-emerald-300",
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
    <section id="tarifs" className="section-pad bg-gradient-to-b from-white to-[#f0f6ff]">
      <div className="max-w-7xl mx-auto px-4">
        {/* En-tête */}
        <div className="section-head">
          <motion.p
            initial={{ opacity: 0, y: 10 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            className="section-eyebrow mb-2"
          >
            Nos formules
          </motion.p>
          <motion.h2
            initial={{ opacity: 0, y: 15 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ delay: 0.1 }}
            className="premium-section-title mb-4 text-3xl md:text-4xl text-[#1e3a8a]"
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

        {/* Cards */}
        <div className="grid md:grid-cols-3 gap-6 items-stretch">
          {plans.map((plan, i) => (
            <motion.div
              key={plan.id}
              initial={{ opacity: 0, y: 30 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: i * 0.12, duration: 0.5 }}
              className={`relative rounded-3xl border-2 ${plan.borderColor} flex flex-col overflow-hidden shadow-lg ${plan.highlight ? "shadow-2xl ring-2 ring-[#2563eb]/40 md:scale-[1.03]" : ""}`}
            >
              {/* Badge */}
              {plan.badge && (
                <div className={`absolute top-4 right-4 text-xs font-bold px-3 py-1 rounded-full ${plan.badgeBg}`}>
                  {plan.badge}
                </div>
              )}

              {/* Header coloré */}
              <div className={`bg-gradient-to-br ${plan.color} p-7 text-white`}>
                <div className="w-12 h-12 rounded-2xl bg-white/15 flex items-center justify-center mb-4">
                  {plan.icon}
                </div>
                <h3 className="text-xl font-extrabold mb-1">{plan.title}</h3>
                <p className={`text-sm font-semibold ${plan.textAccent}`}>{plan.subtitle}</p>
              </div>

              {/* Corps */}
              <div className="bg-white flex flex-col flex-1 p-7">
                <p className="premium-copy mb-6 text-[0.95rem]">{plan.description}</p>

                {/* Features */}
                <ul className="space-y-3 mb-8 flex-1">
                  {plan.features.map((f) => (
                    <li key={f} className="flex items-start gap-2 text-sm text-gray-700">
                      <CheckCircle className="w-4 h-4 text-[#2563eb] flex-shrink-0 mt-0.5" />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>

                {/* CTA */}
                <a
                  href={`https://wa.me/${phoneNumber}?text=${encodeURIComponent(`Bonjour 3M TRAVEL AGENCY ! Je suis intéressé(e) par la formule "${plan.title}". Pouvez-vous me donner plus d'informations ?`)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`w-full py-3 rounded-xl font-bold text-sm text-center transition-all active:scale-[0.97] block ${
                    plan.highlight
                      ? "bg-[#2563eb] hover:bg-[#1d4ed8] text-white shadow-lg shadow-blue-200"
                      : plan.id === "differe"
                      ? "bg-emerald-700 hover:bg-emerald-800 text-white"
                      : "bg-[#1e3a8a] hover:bg-[#1e40af] text-white"
                  }`}
                >
                  {plan.cta} →
                </a>
              </div>
            </motion.div>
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
          <a href="/conditions-utilisation" className="font-semibold text-blue-700 underline-offset-2 hover:underline">CGU</a>
          ). La décision de visa n’appartient qu’aux autorités.{" "}
          <a href="/tarifs" className="font-semibold text-blue-700 underline-offset-2 hover:underline">Page tarifs</a>
        </motion.p>
      </div>
    </section>
  );
}
