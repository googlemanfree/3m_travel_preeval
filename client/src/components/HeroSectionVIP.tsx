import { CORRIDOR_ROUTES } from "@shared/talentCorridor";
import { motion, useReducedMotion } from "framer-motion";
import { EASE_OUT } from "@/lib/motionTokens";
import { useAnimationPreferences } from "@/contexts/AnimationPreferencesContext";
import { ChevronDown } from "lucide-react";
import { useRef } from "react";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/contexts/LanguageContext";
import { INTERNATIONAL_BRAND } from "@/data/internationalBrand";
import { BRAND_OWNERSHIP_EN, BRAND_OWNERSHIP_FR } from "@shared/legalIdentity";

interface HeroSectionVIPProps {
  onEvalClick?: () => void;
  logoUrl?: string;
  whatsappNumber?: string;
}

const heroButtonSize = "w-full max-w-[22rem] min-h-14 sm:w-[300px]";

export default function HeroSectionVIP({
  logoUrl = "/logo-3m-hd.webp",
  whatsappNumber = "237694292843",
}: HeroSectionVIPProps) {
  const { t, language } = useLanguage();
  const heroRef = useRef<HTMLElement | null>(null);
  const prefersReducedMotion = useReducedMotion();
  // Économie de données : la photo légère du téléphone sert aussi sur grand écran.
  const { dataSaver } = useAnimationPreferences();

  const fadeIn = {
    hidden: {
      opacity: prefersReducedMotion ? 1 : 0,
      y: prefersReducedMotion ? 0 : 8,
    },
    visible: (i = 0) => ({
      opacity: 1,
      y: 0,
      transition: prefersReducedMotion
        ? { duration: 0 }
        : {
            duration: 0.3,
            delay: 0.04 + i * 0.05,
            ease: EASE_OUT,
          },
    }),
  };
  // Le titre est l'élément le plus grand de l'écran d'arrivée (LCP) : il glisse à peine mais reste visible dès la
  // première image, sans fondu depuis l'invisible.
  const titleRise = {
    hidden: { opacity: 1, y: prefersReducedMotion ? 0 : 8 },
    visible: fadeIn.visible,
  };

  const advisorWhatsApp = `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(
    t(
      "Bonjour 3M TRAVEL AGENCY, je souhaite échanger avec un conseiller au sujet de mon projet.",
      "Hello 3M TRAVEL AGENCY, I would like to speak with an advisor about my project.",
    ),
  )}`;

  return (
    <section
      key={language}
      ref={heroRef}
      className="relative flex min-h-[min(86svh,50rem)] items-center justify-center overflow-hidden px-4 py-8 text-center sm:px-6 sm:py-10 md:py-12"
      style={{
        background: "radial-gradient(circle at center, #1e3a8a 0%, #07162c 70%)",
      }}
      data-testid="home-hero"
    >
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <picture className="absolute inset-0 block">
          <source
            media={dataSaver ? "all" : "(max-width: 767px)"}
            srcSet="/photos-accueil/3m-hero-duo-portrait-mobile_f0342cfc.webp"
            type="image/webp"
          />
          <source
            srcSet="/photos-accueil/3m-hero-real-woman-man_f9790b0e.webp"
            type="image/webp"
          />
          <img
            src="/manus-storage/agency_hero_real_woman_man_88aca943.png"
            alt={t(
              "Voyageurs préparant un projet de mobilité internationale avec 3M TRAVEL AGENCY",
              "Travellers preparing an international mobility project with 3M TRAVEL AGENCY",
            )}
            loading="eager"
            decoding="async"
            fetchPriority="high"
            className="absolute inset-0 h-full w-full object-cover object-[50%_38%] opacity-100 brightness-[1.08] contrast-[1.03] sm:object-center"
            data-testid="hero-background-image"
          />
        </picture>
        {/* Voile discret : la photo reste dominante ; le texte garde un contraste lisible. */}
        <div className="absolute inset-0 bg-gradient-to-b from-[#07162c]/28 via-[#0a1d3a]/18 to-[#07162c]/55" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(7,22,44,.42)_0%,rgba(7,22,44,.18)_50%,transparent_82%)]" />
        {/* Pied du hero : un trajet pointillé doré (signature « itinéraire » de 3M), statique et décoratif. */}
        <div className="absolute inset-x-0 bottom-0 h-px bg-[repeating-linear-gradient(90deg,rgba(226,194,122,0.7)_0_8px,transparent_8px_14px)]" aria-hidden="true" />
      </div>

      <div className="relative z-10 mx-auto w-full max-w-5xl px-4 pb-14 pt-4 text-white sm:px-10 sm:pb-16 sm:pt-6 md:px-14">
        <motion.div
          initial="hidden"
          animate="visible"
          variants={fadeIn}
          custom={0}
          className="mb-4 flex justify-center sm:mb-5"
        >
          <div className="h-[6.5rem] w-[6.5rem] overflow-hidden rounded-full border-[3px] border-amber-200/80 bg-white shadow-[0_10px_30px_rgba(0,0,0,0.4)] sm:h-[7.5rem] sm:w-[7.5rem] md:h-[8.5rem] md:w-[8.5rem] lg:h-[9.5rem] lg:w-[9.5rem]">
            <img
              src={logoUrl}
              srcSet="/logo-3m.webp 480w, /logo-3m-hd.webp 1024w"
              sizes="(min-width: 1024px) 152px, (min-width: 768px) 136px, 104px"
              alt="3M TRAVEL AGENCY"
              width={152}
              height={152}
              decoding="async"
              fetchPriority="high"
              className="h-full w-full scale-[1.08] object-contain motion-reduce:scale-100"
              data-testid="hero-logo"
            />
          </div>
        </motion.div>

        <motion.h1
          initial="hidden"
          animate="visible"
          variants={titleRise}
          custom={0.5}
          className="font-[family-name:var(--font-display)] text-5xl font-semibold uppercase tracking-[0.02em] text-white drop-shadow-[0_3px_16px_rgba(0,0,0,0.55)] [text-wrap:balance] sm:text-6xl md:text-7xl xl:text-8xl"
          data-testid="hero-title"
        >
          {INTERNATIONAL_BRAND.publicName}
        </motion.h1>

        <motion.p
          initial="hidden"
          animate="visible"
          variants={fadeIn}
          custom={0.7}
          className="hero-ownership mt-3 max-w-xl text-sm font-medium text-amber-100/95 drop-shadow-[0_2px_8px_rgba(0,0,0,0.45)] sm:text-base"
          data-testid="hero-ownership"
        >
          {t(BRAND_OWNERSHIP_FR, BRAND_OWNERSHIP_EN)}
        </motion.p>

        <motion.p
          initial="hidden"
          animate="visible"
          variants={fadeIn}
          custom={1}
          className="hero-tagline mt-3 font-[family-name:var(--font-display)] text-3xl font-medium tracking-tight text-amber-200 drop-shadow-[0_3px_12px_rgba(0,0,0,0.5)] sm:text-4xl md:text-5xl"
          data-testid="hero-tagline"
        >
          {t(INTERNATIONAL_BRAND.slogan.fr, INTERNATIONAL_BRAND.slogan.en)}
        </motion.p>

        <motion.p
          initial="hidden"
          animate="visible"
          variants={fadeIn}
          custom={1.5}
          className="mt-2 text-xl font-bold tracking-tight text-white drop-shadow-[0_2px_8px_rgba(0,0,0,0.45)] sm:text-2xl md:text-3xl"
          data-testid="hero-support"
        >
          {t(INTERNATIONAL_BRAND.headline.fr, INTERNATIONAL_BRAND.headline.en)}
        </motion.p>

        <motion.p
          initial="hidden"
          animate="visible"
          variants={fadeIn}
          custom={2}
          className="mt-5 text-xs font-bold uppercase tracking-[0.14em] text-white/95 drop-shadow-[0_2px_6px_rgba(0,0,0,0.55)] sm:text-sm md:text-base"
          data-testid="hero-corridor"
        >
          {t(INTERNATIONAL_BRAND.categories.fr, INTERNATIONAL_BRAND.categories.en)}
        </motion.p>

        <motion.div
          initial="hidden"
          animate="visible"
          variants={fadeIn}
          custom={3}
          className="mt-6 flex flex-col items-center justify-center gap-3 sm:flex-row sm:items-start sm:gap-4"
          data-testid="hero-cta-group"
        >
          <div className="flex w-full max-w-xl flex-col items-center gap-1.5">
            <a
              href="/#evaluation-multi"
              aria-label={t("Évaluer mon projet gratuitement", "Evaluate my project for free")}
              data-testid="hero-eval-cta"
              className={`relative ${heroButtonSize} flex w-full items-center justify-center rounded-xl bg-orange-700 px-6 py-4 text-center font-bold uppercase tracking-wide text-white shadow-md shadow-black/20 transition-[transform,background-color] duration-150 ease-out hover:-translate-y-px hover:bg-orange-800 focus-visible:ring-2 focus-visible:ring-orange-300 focus-visible:ring-offset-2 active:translate-y-0 motion-reduce:transition-none sm:w-auto`}
            >
              <span className="relative z-10 text-sm sm:text-base">
                {t(INTERNATIONAL_BRAND.cta.evaluate.fr, INTERNATIONAL_BRAND.cta.evaluate.en)}
              </span>
            </a>
            <p className="max-w-md text-center text-xs leading-5 text-white/90 drop-shadow-[0_2px_6px_rgba(0,0,0,0.55)] sm:text-sm" data-testid="hero-eval-hint">
              {t(INTERNATIONAL_BRAND.cta.evaluateHint.fr, INTERNATIONAL_BRAND.cta.evaluateHint.en)}
              {" "}
              {t("Vous choisissez ensuite : visa travail, études ou visiteur.", "You then choose: work, study or visitor visa.")}
            </p>
          </div>
          <Button
            asChild
            variant="outline"
            className={`relative ${heroButtonSize} flex items-center justify-center rounded-xl border border-white bg-white px-6 py-4 text-center font-bold uppercase tracking-wide text-slate-900 shadow-sm transition-[transform,background-color] duration-150 ease-out hover:-translate-y-px hover:bg-[#faf8f3] focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2 active:translate-y-0 motion-reduce:transition-none`}
          >
            <a href={advisorWhatsApp} target="_blank" rel="noopener noreferrer">
              <span className="relative z-10 text-sm sm:text-base">
                {t(INTERNATIONAL_BRAND.cta.advisor.fr, INTERNATIONAL_BRAND.cta.advisor.en)}
              </span>
            </a>
          </Button>
        </motion.div>

        {/* Deuxième entrée nette : employeurs, cabinets et agences de placement (parcours partenaires). */}
        <motion.p
          initial="hidden"
          animate="visible"
          variants={fadeIn}
          custom={3.2}
          className="mt-4 flex justify-center"
          data-testid="hero-partner-entry"
        >
          <a
            href={CORRIDOR_ROUTES.partnersHub}
            className="inline-flex min-h-11 max-w-[20.5rem] items-center justify-center gap-2 rounded-full border border-amber-200/70 bg-[#071b3d]/55 px-4 py-2 text-center text-xs font-bold leading-5 text-amber-100 backdrop-blur-sm transition-colors hover:bg-[#071b3d]/80 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-200 sm:max-w-none sm:text-sm"
          >
            {t("Employeur ou agence de placement ? Devenir partenaire", "Employer or placement agency? Become a partner")}
            <span aria-hidden="true">→</span>
          </a>
        </motion.p>

        <motion.p
          initial="hidden"
          animate="visible"
          variants={fadeIn}
          custom={3.5}
          className="mx-auto mt-6 max-w-3xl text-base leading-7 text-white/95 drop-shadow-[0_2px_6px_rgba(0,0,0,0.55)] sm:text-lg sm:leading-8"
          data-testid="hero-body"
        >
          {t(INTERNATIONAL_BRAND.heroBody.fr, INTERNATIONAL_BRAND.heroBody.en)}
        </motion.p>

        <motion.p
          initial="hidden"
          animate="visible"
          variants={fadeIn}
          custom={4}
          className="mx-auto mt-4 max-w-xl text-xs leading-5 text-white/90 drop-shadow-[0_2px_6px_rgba(0,0,0,0.55)] sm:text-sm"
          data-testid="hero-trust"
        >
          {t(INTERNATIONAL_BRAND.heroTrust.fr, INTERNATIONAL_BRAND.heroTrust.en)}
        </motion.p>
      </div>

      <motion.a
        href="#home-talent-corridor"
        initial="hidden"
        animate="visible"
        variants={fadeIn}
        custom={4}
        className="absolute bottom-6 left-1/2 z-20 flex -translate-x-1/2 flex-col items-center gap-1 rounded-full px-3 py-2 text-white/80 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-300 sm:bottom-10"
        aria-label={t("Défiler vers la suite de la page", "Scroll to the rest of the page")}
        data-testid="hero-scroll-cue"
      >
        <span className="text-[10px] font-semibold uppercase tracking-[0.2em]">{t("Découvrir", "Discover")}</span>
        <ChevronDown
          className="scroll-cue-nudge h-5 w-5"
          aria-hidden="true"
        />
      </motion.a>
    </section>
  );
}
