import { useEffect, useRef } from "react";

/**
 * Fenêtres flottantes (assistants) : à l'ouverture le focus clavier entre dans le panneau ; à la fermeture il revient au bouton
 * d'ouverture (retrouvé par `restoreSelector`, car ce bouton est retiré de la page pendant que le panneau est ouvert).
 * Sans cela, après Échap le focus retombait sur <body> et l'utilisateur au clavier perdait sa place.
 */
export function useDialogFocus<T extends HTMLElement = HTMLDivElement>(open: boolean, restoreSelector: string) {
  const panelRef = useRef<T>(null);
  const wasOpen = useRef(false);
  useEffect(() => {
    if (open) {
      wasOpen.current = true;
      const frame = window.requestAnimationFrame(() => panelRef.current?.focus());
      return () => window.cancelAnimationFrame(frame);
    }
    if (!wasOpen.current) return;
    wasOpen.current = false;
    const timer = window.setTimeout(() => document.querySelector<HTMLElement>(restoreSelector)?.focus(), 260);
    return () => window.clearTimeout(timer);
  }, [open, restoreSelector]);
  return panelRef;
}
