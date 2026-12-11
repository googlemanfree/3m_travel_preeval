import type { ReactNode } from "react";
import { PremiumCoverImage } from "@/components/PremiumCoverImage";
import type { VisualSources } from "@/data/premiumVisuals";

type Props = {
  children: ReactNode;
  /** Image de fond très atténuée (optionnel). */
  washVisual?: VisualSources | null;
  className?: string;
  /** Intensité du wash image (0–100). */
  washOpacity?: number;
};

/**
 * Fond de page : papier ivoire uni (identité 3M) + photo réelle très atténuée en option.
 * Pas de lueurs colorées en arrière-plan : elles faisaient « gabarit générique ».
 */
export function PremiumAtmosphere({
  children,
  washVisual = null,
  className = "",
  washOpacity = 18,
}: Props) {
  return (
    <div
      className={`relative isolate min-h-screen overflow-x-hidden bg-3m-paper text-slate-900 ${className}`}
      data-testid="premium-atmosphere"
    >
      {washVisual ? (
        <div className="pointer-events-none absolute inset-x-0 top-0 h-[70vh] overflow-hidden" aria-hidden="true">
          <PremiumCoverImage
            visual={washVisual}
            className="absolute inset-0"
            imgClassName="h-full w-full object-cover object-center"
          />
          <div
            className="absolute inset-0 bg-[#faf8f3]/80"
            style={{ opacity: Math.min(1, Math.max(0.4, 1 - washOpacity / 100)) }}
          />
          <div className="absolute inset-0 bg-gradient-to-b from-transparent via-[#faf8f3]/70 to-[#faf8f3]" />
        </div>
      ) : null}
      <div className="relative z-10">{children}</div>
    </div>
  );
}
