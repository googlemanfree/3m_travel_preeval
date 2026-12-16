/**
 * Langage de mouvement commun aux composants framer-motion (pendant JavaScript des règles CSS de index.css).
 *
 *  - une seule courbe : sortie douce, sans rebond ni ressort ;
 *  - trois durées : appui 160 ms, entrée 320 ms, changement d'étape 240 ms ;
 *  - petits déplacements (10 à 14 px), jamais d'agrandissement à l'entrée, rien en boucle hors attente réelle.
 *
 * Le réglage « Animations » du site et « réduire les animations » du système sont appliqués par MotionPreferenceBridge
 * (MotionConfig) : ces valeurs n'ont pas à les tester elles-mêmes.
 */
export const EASE_OUT = [0.23, 1, 0.32, 1] as const;

export const MOTION_DURATION = {
  tap: 0.16,
  enter: 0.32,
  step: 0.24,
} as const;

/** Apparition d'un bloc quand il entre dans l'écran (une seule fois). */
export const revealOnView = {
  initial: { opacity: 0, y: 10 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, amount: 0.12 },
  transition: { duration: MOTION_DURATION.enter, ease: EASE_OUT },
} as const;

/** Apparition en cascade (grilles de cartes) : `custom={index}` ; le décalage plafonne pour ne jamais faire attendre. */
export const fadeRise = {
  hidden: { opacity: 0, y: 10 },
  visible: (index = 0) => ({
    opacity: 1,
    y: 0,
    transition: { duration: MOTION_DURATION.enter, delay: Math.min(index, 4) * 0.05, ease: EASE_OUT },
  }),
};

/**
 * Changement d'étape d'un formulaire : l'étape suivante arrive de la droite, l'étape précédente de la gauche,
 * pour que le candidat sente dans quel sens il avance. `custom={direction}` sur le motion et sur AnimatePresence.
 */
export const stepSlide = {
  enter: (direction: number) => ({ opacity: 0, x: direction >= 0 ? 14 : -14 }),
  center: { opacity: 1, x: 0, transition: { duration: MOTION_DURATION.step, ease: EASE_OUT } },
  exit: (direction: number) => ({ opacity: 0, x: direction >= 0 ? -14 : 14, transition: { duration: 0.14, ease: EASE_OUT } }),
};

