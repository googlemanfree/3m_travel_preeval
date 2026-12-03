import { useLanguage } from "@/contexts/LanguageContext";

/** Identifiant de la zone de contenu des pages (cible du lien d'évitement). */
export const MAIN_CONTENT_ID = "contenu-principal";

/**
 * Lien d'évitement (WCAG 2.4.1) : premier élément atteignable au clavier, visible
 * uniquement au focus, qui saute la bannière et le menu pour aller au contenu.
 */
export default function SkipToContent() {
  const { language } = useLanguage();
  const label = language === "en" ? "Skip to main content" : "Aller au contenu principal";
  return (
    <a
      href={`#${MAIN_CONTENT_ID}`}
      className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[10000] focus:rounded-lg focus:bg-white focus:px-4 focus:py-3 focus:text-sm focus:font-bold focus:text-blue-900 focus:shadow-xl focus:outline focus:outline-2 focus:outline-offset-2 focus:outline-blue-700"
      onClick={(event) => {
        const target = document.getElementById(MAIN_CONTENT_ID);
        if (!target) return;
        event.preventDefault();
        target.focus({ preventScroll: true });
        target.scrollIntoView({ block: "start" });
      }}
    >
      {label}
    </a>
  );
}
