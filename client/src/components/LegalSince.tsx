import { SINCE_STATEMENT_EN, SINCE_STATEMENT_FR } from "@shared/legalIdentity";

/** Rappel « l'agence exerce depuis 2019, documents légaux mis à jour », à placer avec toute identité légale. Texte : shared/legalIdentity.ts. */
export function LegalSince({ language = "fr", className = "mt-3 text-sm text-slate-600" }: { language?: "fr" | "en"; className?: string }) {
  const text = language === "en" ? SINCE_STATEMENT_EN : SINCE_STATEMENT_FR;
  if (!text) return null;
  return <p className={className} data-testid="since-statement">{text}</p>;
}
