import { Suspense, lazy, useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { MessageCircleMore, X } from "lucide-react";
import { FloatingActionMenu } from "@/components/FloatingActionMenu";

// Assistants chargés à part : ils ne servent qu’après un geste du visiteur et
// n’ont pas à retarder le premier affichage (bundle initial plus léger sur mobile).
// Un module introuvable après un déploiement ne casse jamais la page : la pastille ne s’affiche simplement pas.
const Nothing = () => null;
const AiCopilotWidgetEnhanced = lazy(() => import("@/components/AiCopilotWidgetEnhanced").catch(() => ({ default: Nothing })));
const SmartFlightAssistant = lazy(() =>
  import("@/components/SmartFlightAssistant")
    .then((module) => ({ default: module.SmartFlightAssistant }))
    .catch(() => ({ default: Nothing })),
);

const DOCK_HINT_KEY = "3m-floating-dock-hint-seen-v2";
const COOKIE_BANNER_CLASS = "cookie-banner-open";
const COOKIE_BANNER_EVENT = "3m-cookie-banner-change";
// Boutons d'action principaux que le dock mobile ne doit jamais recouvrir.
const AVOID_SELECTOR = '[data-testid="hero-cta-group"], [data-floating-avoid]';

function persistHintSeen() {
  try {
    window.localStorage.setItem(DOCK_HINT_KEY, "1");
  } catch {
    /* ignore storage */
  }
}

/**
 * Sur mobile : un seul bouton ouvre/ferme la pile WhatsApp + Assistant virtuel 3M + vols.
 * Sur desktop : les trois pastilles restent toujours visibles.
 * L’infobulle mobile est courte, auto-fermée, et ne masque plus durablement les CTA.
 */
export function FloatingToolsDock() {
  const prefersReducedMotion = useReducedMotion();
  const [expanded, setExpanded] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const [cookieBannerOpen, setCookieBannerOpen] = useState(
    () => typeof document !== "undefined" && document.body.classList.contains(COOKIE_BANNER_CLASS),
  );

  // Tant que le bandeau de cookies est affiché, la bulle d'aide resterait au-dessus de lui et masquerait les champs de la page.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const sync = () => setCookieBannerOpen(document.body.classList.contains(COOKIE_BANNER_CLASS));
    sync();
    window.addEventListener(COOKIE_BANNER_EVENT, sync);
    return () => window.removeEventListener(COOKIE_BANNER_EVENT, sync);
  }, []);

  // Sur mobile, le bouton du dock se plaçait par-dessus le bouton « Évaluer mon
  // projet » du hero. Tant qu'un CTA principal passe dans la bande basse de
  // l'écran (là où vit le dock), le bouton s'efface puis revient au défilement.
  const [ctaUnderDock, setCtaUnderDock] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined" || typeof IntersectionObserver === "undefined") return;
    if (window.matchMedia("(min-width: 768px)").matches) return;
    const visible = new Set<Element>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) visible.add(entry.target);
          else visible.delete(entry.target);
        }
        setCtaUnderDock(visible.size > 0);
      },
      { rootMargin: "-82% 0px 0px 0px" },
    );
    const observeAll = () => document.querySelectorAll(AVOID_SELECTOR).forEach((el) => observer.observe(el));
    observeAll();
    // Le hero et les pages chargées à la demande arrivent après le dock.
    let frame = 0;
    const mutation = new MutationObserver(() => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        observeAll();
      });
    });
    mutation.observe(document.body, { childList: true, subtree: true });
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      observer.disconnect();
      mutation.disconnect();
    };
  }, []);
  const dockHidden = ctaUnderDock && !expanded;

  useEffect(() => {
    if (typeof document === "undefined") return;
    document.body.classList.toggle("floating-dock-expanded", expanded);
    document.body.classList.toggle("floating-dock-collapsed", !expanded);
    return () => {
      document.body.classList.remove("floating-dock-expanded", "floating-dock-collapsed");
    };
  }, [expanded]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const media = window.matchMedia("(min-width: 768px)");
    const sync = () => {
      if (media.matches) setExpanded(true);
    };
    sync();
    media.addEventListener?.("change", sync);
    return () => media.removeEventListener?.("change", sync);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.matchMedia("(min-width: 768px)").matches) return;
    try {
      if (window.localStorage.getItem(DOCK_HINT_KEY) === "1") return;
    } catch {
      /* ignore storage */
    }
    if (cookieBannerOpen) return;
    const showTimer = window.setTimeout(() => setShowHint(true), 1_200);
    return () => window.clearTimeout(showTimer);
  }, [cookieBannerOpen]);

  useEffect(() => {
    if (!showHint || typeof window === "undefined") return;
    const hide = () => {
      setShowHint(false);
      persistHintSeen();
    };
    const autoHide = window.setTimeout(hide, 3_200);
    window.addEventListener("scroll", hide, { passive: true, once: true });
    return () => {
      window.clearTimeout(autoHide);
      window.removeEventListener("scroll", hide);
    };
  }, [showHint]);

  const dismissHint = () => {
    setShowHint(false);
    persistHintSeen();
  };

  const toggleDock = () => {
    setExpanded((value) => !value);
    dismissHint();
  };

  return (
    <>
      <div
        className={`safe-bottom-floating fixed right-4 z-[46] transition-opacity duration-200 md:hidden ${dockHidden ? "pointer-events-none opacity-0" : "opacity-100"}`}
        data-testid="floating-tools-dock"
        data-cta-under-dock={dockHidden ? "true" : undefined}
        aria-hidden={dockHidden || undefined}
      >
        <AnimatePresence>
          {showHint && !expanded && !cookieBannerOpen && (
            <motion.div
              role="status"
              initial={prefersReducedMotion ? false : { opacity: 0, y: 6, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={prefersReducedMotion ? undefined : { opacity: 0, y: 4, scale: 0.97 }}
              transition={{ duration: prefersReducedMotion ? 0 : 0.24, ease: [0.22, 1, 0.36, 1] }}
              className="pointer-events-auto absolute bottom-full right-0 mb-2 w-[min(12.5rem,calc(100vw-5rem))] rounded-xl border border-blue-100 bg-white/95 px-2.5 py-2 text-left shadow-lg shadow-slate-900/10 backdrop-blur"
              data-testid="floating-tools-hint"
            >
              <p className="text-[11px] font-bold text-[#0b2f6f]">Assistants 3M</p>
              <p className="mt-0.5 text-[10px] leading-snug text-slate-600">
                Touchez ici pour afficher WhatsApp, l’Assistant virtuel 3M et l’assistant de vol — puis refermez pour libérer l’écran.
              </p>
              <button
                type="button"
                onClick={dismissHint}
                className="touch-target mt-1.5 text-xs font-semibold text-blue-700 underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              >
                Compris
              </button>
              <span
                aria-hidden="true"
                className="absolute -bottom-1 right-5 h-2 w-2 rotate-45 border-b border-r border-blue-100 bg-white"
              />
            </motion.div>
          )}
        </AnimatePresence>

        <motion.button
          type="button"
          aria-expanded={expanded}
          aria-controls="floating-tools-stack"
          aria-label={expanded ? "Masquer les assistants" : "Afficher WhatsApp, l’Assistant virtuel 3M et l’assistant de vol"}
          title={expanded ? "Masquer les assistants" : "Ouvrir WhatsApp, l’Assistant virtuel 3M et l’assistant de vol"}
          onClick={toggleDock}
          whileHover={prefersReducedMotion ? undefined : { scale: 1.06 }}
          whileTap={prefersReducedMotion ? undefined : { scale: 0.96 }}
          className="touch-target flex h-12 w-12 items-center justify-center rounded-full bg-gradient-to-br from-[#0b2f6f] to-[#1e4a9a] text-white shadow-lg shadow-blue-950/30 ring-2 ring-white/90 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-300 focus-visible:ring-offset-2"
          data-testid="floating-tools-toggle"
        >
          <AnimatePresence mode="wait" initial={false}>
            <motion.span
              key={expanded ? "close" : "open"}
              initial={prefersReducedMotion ? false : { opacity: 0, rotate: -40, scale: 0.8 }}
              animate={{ opacity: 1, rotate: 0, scale: 1 }}
              exit={prefersReducedMotion ? undefined : { opacity: 0, rotate: 40, scale: 0.8 }}
              transition={{ duration: prefersReducedMotion ? 0 : 0.22, ease: [0.22, 1, 0.36, 1] }}
              className="flex"
            >
              {expanded ? <X className="h-5 w-5" aria-hidden="true" /> : <MessageCircleMore className="h-5 w-5" aria-hidden="true" />}
            </motion.span>
          </AnimatePresence>
        </motion.button>
      </div>

      <div
        id="floating-tools-stack"
        data-testid="floating-tools-stack"
        data-expanded={expanded ? "true" : "false"}
        className="floating-tools-stack"
      >
        <FloatingActionMenu />
        <Suspense fallback={null}>
          <AiCopilotWidgetEnhanced />
          <SmartFlightAssistant />
        </Suspense>
      </div>
    </>
  );
}
