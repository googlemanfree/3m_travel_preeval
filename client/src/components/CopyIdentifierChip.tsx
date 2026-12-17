import { useEffect, useState } from "react";
import { CheckCircle, Copy } from "lucide-react";

/** Copie un identifiant officiel (RCCM, NIU) pour le coller dans la recherche du registre ; retour « Copié » pendant 2 s, sans animation. */
export function CopyIdentifierChip({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);
  return (
    <button
      type="button"
      className="copy-chip font-sans"
      data-copied={copied ? "true" : "false"}
      data-testid="copy-legal-identifier"
      aria-label={`Copier le ${label}`}
      onClick={() => {
        void navigator.clipboard?.writeText(value).then(() => setCopied(true), () => setCopied(false));
      }}
    >
      {copied ? <CheckCircle className="h-3.5 w-3.5" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5" aria-hidden="true" />}
      <span aria-live="polite">{copied ? "Copié" : "Copier"}</span>
    </button>
  );
}
