import { CORRIDOR_ROUTES } from "@shared/talentCorridor";
import { motion, useReducedMotion } from "framer-motion";
import { useAnimationPreferences } from "@/contexts/AnimationPreferencesContext";
import { ChevronDown } from "lucide-react";
import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/contexts/LanguageContext";
import { INTERNATIONAL_BRAND } from "@/data/internationalBrand";

interface HeroSectionVIPProps {
  onEvalClick?: () => void;
  logoUrl?: string;
  whatsappNumber?: string;
}

const heroButtonSize = "w-full max-w-[22rem] min-h-14 sm:w-[300px]";

export default function HeroSectionVIP({
  logoUrl = "/logo-3m-hd.webp",
  whatsappNumber = "237698104832",
}: HeroSectionVIPProps) {
  const { t, language } = useLanguage();
  const heroRef = useRef<HTMLElement | null>(null);
  const backgroundRef = useRef<HTMLImageElement | null>(null);
  const prefersReducedMotion = useReducedMotion();
  // Économie de données : la photo légère du téléphone sert aussi sur grand écran.
  const { dataSaver } = useAnimationPreferences();

  useEffect(() => {
    const hero = heroRef.current;
    const background = backgroundRef.current;
    if (!hero || !background || typeof window === "undefined") return;

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;

    const updateParallax = () => {
      frame = 0;
      const rect = hero.getBoundingClientRect();
      const viewportCenter = window.innerHeight / 2;
      const heroCenter = rect.top + rect.height / 2;
      const progress = Math.max(
        -1,
        Math.min(1, (viewportCenter - heroCenter) / (window.innerHeight + rect.height)),
      );
      const strength = window.innerWidth < 768 ? 10 : 24;

      background.style.transform = reduceMotion.matches
        ? "scale(1.04)"
        : `translate3d(0, ${progress * strength}px, 0) scale(1.08)`;
    };

    const requestUpdate = () => {
      if (frame === 0) frame = window.requestAnimationFrame(updateParallax);
    };

    const handleMotionPreference = () => requestUpdate();
    reduceMotion.addEventListener?.("change", handleMotionPreference);
    window.addEventListener("scroll", requestUpdate, { passive: true });
    window.addEventListener("resize", requestUpdate, { passive: true });
    requestUpdate();

    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      reduceMotion.removeEventListener?.("change", handleMotionPreference);
      window.removeEventListener("scroll", requestUpdate);
      window.removeEventListener("resize", requestUpdate);
    };
  }, []);

  const fadeIn = {
    hidden: {
      opacity: prefersReducedMotion ? 1 : 0,
      y: prefersReducedMotion ? 0 : 16,
      scale: prefersReducedMotion ? 1 : 0.98,
    },
    visible: (i = 0) => ({
      opacity: 1,
      y: 0,
      scale: 1,
      transition: prefersReducedMotion
        ? { duration: 0 }
        : {
            duration: 0.34,
            delay: 0.06 + i * 0.08,
            ease: [0.22, 1, 0.36, 1] as const,
          },
    }),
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
            ref={backgroundRef}
            loading="eager"
            decoding="async"
            fetchPriority="high"
            className="absolute -inset-[4%] h-[108%] w-[108%] object-cover object-[50%_38%] opacity-100 brightness-[1.12] contrast-[1.04] saturate-[1.12] will-change-transform sm:object-center"
            style={{ transform: "translate3d(0, 0, 0) scale(1.08)" }}
            data-testid="hero-background-image"
          />
        </picture>
        {/* Voile discret : la photo reste dominante ; le texte garde un contraste lisible. */}
        <div className="absolute inset-0 bg-gradient-to-b from-[#07162c]/28 via-[#0a1d3a]/18 to-[#07162c]/55" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(7,22,44,.42)_0%,rgba(7,22,44,.18)_50%,transparent_82%)]" />
        <div className="fx-aurora" aria-hidden="true" data-testid="hero-aurora" />
      </div>

      <div className="group relative z-10 mx-auto w-full max-w-5xl px-4 pb-14 pt-4 text-white sm:px-10 sm:pb-16 sm:pt-6 md:px-14">
        <motion.div
          initial="hidden"
          animate="visible"
          variants={fadeIn}
          custom={0}
          className="mb-4 flex justify-center sm:mb-5"
        >
          <div className="fx-float h-[6.5rem] w-[6.5rem] overflow-hidden rounded-full border-[3px] border-amber-200/80 bg-white shadow-[0_16px_48px_rgba(0,0,0,0.5)] ring-2 ring-white/40 transition-transform duration-200 ease-out group-hover:scale-[1.04] group-hover:rotate-1 motion-reduce:transition-none sm:h-[7.5rem] sm:w-[7.5rem] md:h-[8.5rem] md:w-[8.5rem] lg:h-[9.5rem] lg:w-[9.5rem]">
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
          variants={fadeIn}
          custom={0.5}
          className="text-5xl font-extrabold uppercase tracking-tight text-white drop-shadow-[0_3px_16px_rgba(0,0,0,0.55)] [text-wrap:balance] sm:text-6xl md:text-7xl xl:text-8xl"
          data-testid="hero-title"
        >
          {INTERNATIONAL_BRAND.publicName}
        </motion.h1>

        <motion.p
          initial="hidden"
          animate="visible"
          variants={fadeIn}
          custom={1}
          className="mt-3 text-3xl font-black tracking-tight text-amber-200 drop-shadow-[0_3px_12px_rgba(0,0,0,0.5)] sm:text-4xl md:text-5xl"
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
              data-testid="hero-eval-cta" data-magnetic
              className={`group/cta relative ${heroButtonSize} flex w-full items-center justify-center overflow-hidden rounded-xl bg-gradient-to-r from-orange-400 via-orange-500 to-orange-600 px-6 py-4 text-center font-bold uppercase tracking-wide text-white shadow-lg shadow-orange-950/20 transition-[transform,box-shadow,background-color] duration-200 ease-out hover:-translate-y-0.5 hover:scale-[1.03] hover:from-orange-300 hover:via-orange-500 hover:to-amber-400 hover:shadow-[0_14px_32px_-10px_rgba(249,115,22,0.5)] hover:ring-2 hover:ring-orange-200/70 focus-visible:ring-2 focus-visible:ring-orange-300 focus-visible:ring-offset-2 active:scale-[0.98] motion-reduce:transition-none sm:w-auto`}
            >
              <span
                className="absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/40 to-transparent transition-transform duration-500 ease-out group-hover/cta:translate-x-full motion-reduce:transition-none"
                aria-hidden="true"
              />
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
            data-magnetic
            className={`group/cta relative ${heroButtonSize} flex items-center justify-center overflow-hidden rounded-xl border border-slate-300 bg-white px-6 py-4 text-center font-bold uppercase tracking-wide text-slate-900 shadow-sm transition-[transform,box-shadow,border-color,background-color] duration-200 ease-out hover:-translate-y-0.5 hover:scale-[1.03] hover:border-slate-400 hover:bg-slate-50 hover:ring-2 hover:ring-slate-200 focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2 active:scale-[0.98] motion-reduce:transition-none`}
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
            className="inline-flex min-h-11 items-center gap-2 rounded-full border border-amber-200/70 bg-[#071b3d]/55 px-4 py-2 text-xs font-bold text-amber-100 backdrop-blur-sm transition-colors hover:bg-[#071b3d]/80 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-200 sm:text-sm"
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
          className="h-5 w-5 animate-bounce motion-reduce:animate-none"
          aria-hidden="true"
        />
      </motion.a>
    </section>
  );
}
