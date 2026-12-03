import { useEffect, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";

const OPEN_KEY = "3m-client-space-more-open";

/**
 * « Mon espace » : l'accueil montre l'essentiel (prochaine action, où en est le dossier, pièces, messages) ;
 * le reste (rendez-vous, services, avis, outils, historique) se déplie ici. Le contenu n'est monté qu'à l'ouverture.
 */
export default function ClientSpaceMore({ children, label = "Plus d’informations sur mon dossier" }: { children: ReactNode; label?: string }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    try { if (sessionStorage.getItem(OPEN_KEY) === "1" || new URLSearchParams(window.location.search).get("more") === "1") setOpen(true); } catch { /* stockage indisponible */ }
  }, []);
  const toggle = () => {
    const next = !open;
    setOpen(next);
    try { sessionStorage.setItem(OPEN_KEY, next ? "1" : "0"); } catch { /* stockage indisponible */ }
  };
  return (
    <section aria-label={label} data-testid="client-space-more" className="space-y-6">
      <Button type="button" variant="outline" className="h-12 w-full justify-between rounded-xl border-slate-300 bg-white text-base font-bold text-slate-900" aria-expanded={open} aria-controls="client-space-more-content" onClick={toggle} data-testid="client-space-more-toggle">
        <span>{open ? "Masquer les informations complémentaires" : label}</span>
        <ChevronDown className={`h-5 w-5 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
      </Button>
      {open && <div id="client-space-more-content" className="space-y-6">{children}</div>}
    </section>
  );
}
