import React from 'react';

interface SessionLoaderProps {
  isLoading: boolean;
}

/**
 * Écran affiché pendant la restauration de la session (premier écran de chaque visite).
 * Papier ivoire, logo, et l'indicateur « trajet » de la marque. Pas de particules ni de squelettes qui clignotent,
 * et aucune dépendance d'animation JavaScript : tout est en CSS, immobile avec « réduire les animations ».
 */
export const SessionLoader: React.FC<SessionLoaderProps> = ({ isLoading }) => {
  if (!isLoading) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--brand-paper,#faf8f3)] px-6"
      data-testid="session-loader"
    >
      <div className="w-full max-w-xs text-center">
        <img
          src="/logo-3m.webp"
          alt=""
          width={72}
          height={72}
          className="mx-auto mb-5 h-[4.5rem] w-[4.5rem] rounded-full border-2 border-[#d5a84b]/60 bg-white object-contain p-1"
        />
        <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#071a36]/70">3M TRAVEL AGENCY</p>
        <div className="route-loader route-loader--on-light mt-5" aria-hidden="true" />
        <p className="mt-4 text-sm font-medium text-slate-600">Restauration de votre session...</p>
      </div>
    </div>
  );
};

export default SessionLoader;
