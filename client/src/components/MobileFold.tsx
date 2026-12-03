import { useEffect, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";

type MobileFoldProps = {
  children: ReactNode;
  /** Identifiant (ancre) du bloc replié : un lien « #id » ou l'URL avec ce fragment le déplie. */
  anchorId: string;
  label: string;
  openLabel?: string;
  testId?: string;
};

/**
 * Sur téléphone, un bloc secondaire de la page d'accueil est replié derrière un bouton ; sur écran large il reste
 * affiché comme avant. Le contenu reste dans la page (référencement, lecteurs d'écran) : aucun texte n'est supprimé.
 */
export default function MobileFold({ children, anchorId, label, openLabel = "Masquer ce bloc", testId = "mobile-fold" }: MobileFoldProps) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const openIfTargeted = () => {
      try {
        if (window.location.hash !== `#${anchorId}`) return;
        setOpen(true);
        // Le bloc vient d'être affiché : on repositionne la page dessus (le navigateur avait visé un bloc masqué).
        window.setTimeout(() => document.getElementById(anchorId)?.scrollIntoView({ block: "start" }), 50);
      } catch { /* hash indisponible */ }
    };
    openIfTargeted();
    window.addEventListener("hashchange", openIfTargeted);
    return () => window.removeEventListener("hashchange", openIfTargeted);
  }, [anchorId]);
  const contentId = `${anchorId}-fold-content`;
  return (
    <div data-testid={testId}>
      <div className="px-4 py-3 md:hidden">
        <button
          type="button"
          className="flex min-h-12 w-full items-center justify-between gap-3 rounded-xl border border-slate-300 bg-white px-4 text-left text-sm font-bold text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
          aria-expanded={open}
          aria-controls={contentId}
          onClick={() => setOpen((current) => !current)}
          data-testid={`${testId}-toggle`}
        >
          <span>{open ? openLabel : label}</span>
          <ChevronDown className={`h-5 w-5 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
        </button>
      </div>
      <div id={contentId} className={open ? "block" : "hidden md:block"}>{children}</div>
    </div>
  );
}
