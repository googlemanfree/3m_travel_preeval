import { Component, Suspense, type ReactNode } from "react";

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

/** Section chargée après le premier affichage : hauteur réservée (pas de saut de mise en page) et repli silencieux en cas d'échec. */
export function DeferredSection({ children, minHeight = 240, label }: { children: ReactNode; minHeight?: number; label?: string }) {
  return (
    <SectionBoundary>
      <Suspense fallback={<div style={{ minHeight }} role={label ? "status" : undefined} aria-label={label} aria-hidden={label ? undefined : true} />}>{children}</Suspense>
    </SectionBoundary>
  );
}
