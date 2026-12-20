/**
 * Espace client : où mène une notification qui n'a pas de lien enregistré.
 *
 * Environ la moitié des notifications sont écrites sans `actionUrl` : le client lisait « une pièce est à corriger »
 * sans bouton pour y aller. On en déduit la rubrique de Mon espace à partir du type de la notification.
 */

export type ClientSpaceSection = "overview" | "dossier" | "signatures" | "documents" | "messages" | "profile";

const RULES: Array<[RegExp, ClientSpaceSection, string]> = [
  [/signature|protocol/, "signatures", "Signer maintenant"],
  [/message|remark/, "messages", "Lire et répondre"],
  [/document|requirement|clarification|passport|deliverable|bank_statement|translation/, "documents", "Voir mes documents"],
  [/payment|receipt|balance/, "overview", "Voir mes reçus"],
  [/device_login|security/, "profile", "Vérifier mon compte"],
  [/evaluation|bilan/, "overview", "Voir mon évaluation"],
  [/dossier|status|case|step|deadline|placement|job_application|study_application|stay_request|deactivated/, "dossier", "Voir mon dossier"],
];

export function clientNotificationFallback(type: string | null | undefined): { section: ClientSpaceSection; href: string; label: string } | null {
  const key = String(type ?? "").toLowerCase();
  if (!key) return null;
  const rule = RULES.find(([pattern]) => pattern.test(key));
  if (!rule) return null;
  const [, section, label] = rule;
  return { section, href: `/mon-espace?section=${section}`, label };
}

/** Lien à afficher : celui enregistré s'il existe, sinon la rubrique déduite du type. */
export function clientNotificationLink(item: { type?: string | null; actionUrl?: string | null }): { href: string; label: string } | null {
  const stored = String(item.actionUrl ?? "").trim();
  if (stored) return { href: stored, label: "Ouvrir" };
  const fallback = clientNotificationFallback(item.type);
  return fallback ? { href: fallback.href, label: fallback.label } : null;
}
