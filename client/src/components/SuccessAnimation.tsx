import { Check } from 'lucide-react';

/**
 * Confirmation d'envoi : un « tampon » rond (comme un visa apposé) qui se pose une fois, puis reste immobile.
 * Pas de pluie de papiers colorés ni d'étoiles qui flottent : sobre, lisible, et rien ne bouge avec « réduire les animations ».
 */
export function SuccessAnimation() {
  return (
    <div className="pointer-events-none mb-6 flex justify-center" aria-hidden="true">
      <div className="success-stamp flex h-24 w-24 items-center justify-center rounded-full border-[3px] border-emerald-700/80 bg-white/90 text-emerald-700 shadow-sm">
        <div className="flex h-[4.6rem] w-[4.6rem] items-center justify-center rounded-full border border-dashed border-emerald-700/60">
          <Check className="h-10 w-10" strokeWidth={2.5} />
        </div>
      </div>
      <style>{`
        @media (prefers-reduced-motion: no-preference) {
          .success-stamp { animation: success-stamp-in 380ms cubic-bezier(0.23, 1, 0.32, 1) 120ms both; }
        }
        html.motion-disabled .success-stamp { animation: none !important; }
        @keyframes success-stamp-in {
          from { opacity: 0; transform: scale(1.18) rotate(-10deg); }
          to { opacity: 1; transform: scale(1) rotate(-6deg); }
        }
        .success-stamp { transform: rotate(-6deg); }
      `}</style>
    </div>
  );
}
