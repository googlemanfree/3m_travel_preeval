/**
 * Messagerie par dossier : un candidat qui a plusieurs dossiers (un dossier = une procédure et un paiement) choisit le
 * dossier concerné par son message ; les réponses de l'équipe reprennent ce dossier. Un message sans dossier est
 * « Général » et reste visible dans tous les fils.
 */
export const GENERAL_THREAD = "general" as const;
export const DOSSIER_REF_MAX = 64;
const DOSSIER_REF_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._\/-]{1,63}$/;

export function normalizeDossierRef(value: string | null | undefined): string | null {
  const trimmed = String(value ?? "").trim();
  return trimmed && trimmed.length <= DOSSIER_REF_MAX && DOSSIER_REF_PATTERN.test(trimmed) ? trimmed : null;
}

export type ThreadMessage = { id?: number; senderRole?: "candidate" | "advisor" | string; dossierRef?: string | null };

/** Messages d'un fil : ceux du dossier choisi + les messages généraux (sans dossier). « Tous » : tout. */
export function messagesForThread<T extends ThreadMessage>(messages: T[], thread: string | null): T[] {
  if (!thread) return messages;
  if (thread === GENERAL_THREAD) return messages.filter((message) => !message.dossierRef);
  return messages.filter((message) => !message.dossierRef || message.dossierRef === thread);
}

/**
 * Dossier repris par une réponse de l'équipe : celui du dernier message du candidat, s'il en avait un.
 * `history` est l'historique du candidat trié du plus ancien au plus récent, SANS la réponse elle-même.
 */
export function inheritedDossierRef(history: ThreadMessage[]): string | null {
  for (let index = history.length - 1; index >= 0; index -= 1) {
    const message = history[index];
    if (message.senderRole === "candidate") return message.dossierRef ?? null;
  }
  return null;
}
