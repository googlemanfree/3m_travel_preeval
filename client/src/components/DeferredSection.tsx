import { Component, Suspense, type CSSProperties, type ReactNode } from "react";

class SectionBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: Error) {
    console.error("[DeferredSection] section différée indisponible :", error);
  }
  render() {
    // Une section du bas de page qui ne se charge pas ne doit jamais vider toute la page.
    return this.state.failed ? null : this.props.children;
  }
}

/**
 * Section chargée après le premier affichage : hauteur réservée (pas de saut de mise en page) et repli silencieux en cas d'échec.
 * `minHeight` vaut pour les écrans larges (≥ 768 px) ; `minHeightMobile` pour le téléphone (par défaut, la même valeur).
 * Les hauteurs doivent rester proches de la hauteur réelle de la section : un écart de plusieurs centaines de pixels fait sauter
 * la page, surtout quand on arrive par un lien d'ancre (ex. /#evaluation-multi).
 */
export function DeferredSection({ children, minHeight = 240, minHeightMobile, label }: { children: ReactNode; minHeight?: number; minHeightMobile?: number; label?: string }) {
  const reserved = { "--deferred-min": `${minHeight}px`, "--deferred-min-mobile": `${minHeightMobile ?? minHeight}px` } as CSSProperties;
  return (
    <SectionBoundary>
      <Suspense fallback={<div className="deferred-section-reserve" style={reserved} role={label ? "status" : undefined} aria-label={label} aria-hidden={label ? undefined : true} />}>{children}</Suspense>
    </SectionBoundary>
  );
}
