import { useEffect, useRef } from "react";
import { useLocation } from "wouter";
import { useMotionAllowed } from "@/hooks/useMotionAllowed";
import { isRevealRoute } from "@/lib/scrollReveal";

/**
 * Itinéraire de lecture en haut de l'écran (pages publiques seulement) : un trait bleu nuit avance avec la lecture, une
 * escale dorée en tête (série 32 ; auparavant une barre en dégradé doré).
 * Purement décorative (aria-hidden, aucun clic) ; une seule `transform` mise à jour par image, sans relayout.
 * Absente quand le mouvement est réduit (système ou réglage « Animations : Désactivé »).
 */
export default function ReadingProgress() {
  const [location] = useLocation();
  const motionAllowed = useMotionAllowed();
  const barRef = useRef<HTMLDivElement | null>(null);
  const stopRef = useRef<HTMLDivElement | null>(null);
  const enabled = motionAllowed && isRevealRoute(location);

  useEffect(() => {
    if (!enabled || typeof window === "undefined") return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const bar = barRef.current;
      if (!bar) return;
      const doc = document.documentElement;
      const max = doc.scrollHeight - window.innerHeight;
      const ratio = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
      bar.style.transform = `scaleX(${ratio})`;
      bar.style.opacity = ratio > 0.004 ? "1" : "0";
      const stop = stopRef.current;
      if (stop) {
        stop.style.transform = `translateX(${(ratio * 100).toFixed(2)}%)`;
        stop.style.opacity = bar.style.opacity;
      }
    };
    const request = () => {
      if (frame === 0) frame = window.requestAnimationFrame(update);
    };
    window.addEventListener("scroll", request, { passive: true });
    window.addEventListener("resize", request, { passive: true });
    request();
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      window.removeEventListener("scroll", request);
      window.removeEventListener("resize", request);
    };
  }, [enabled, location]);

  if (!enabled) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-[70] h-[3px]" aria-hidden="true" data-testid="reading-progress" data-no-reveal>
      <div
        ref={barRef}
        className="reading-progress__line h-full origin-left opacity-0 transition-opacity duration-200"
        style={{ transform: "scaleX(0)" }}
      />
      <div ref={stopRef} className="reading-progress__stop-track opacity-0 transition-opacity duration-200" style={{ transform: "translateX(0%)" }}>
        <span className="reading-progress__stop" />
      </div>
    </div>
  );
}
