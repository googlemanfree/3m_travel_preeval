/**
 * Journal des interventions de l'équipe sur un dossier : qui a fait quoi, quand. Fonctions pures (libellés, fusion, tri).
 * Les événements viennent du journal d'audit administrateur et du journal de confidentialité ; aucune donnée personnelle du client n'y est copiée.
 */
export type JournalEntry = { id: string; at: string; actor: string; label: string; detail: string };

export type RawAuditRow = { id: number; action: string; adminEmail: string | null; details: string | null; createdAt: Date | string };
export type RawPrivacyRow = { id: number; action: string; actorLabel: string | null; details: string | null; createdAt: Date | string };

const LABELS: Record<string, string> = {
  tracking_link_issued: "Lien de suivi remis au client",
  tracking_link_revoked: "Lien de suivi révoqué",
  candidate_whatsapp_relance: "Relance WhatsApp envoyée",
  candidate_email_confirmed_by_admin: "E-mail du client confirmé manuellement",
  dossier_advisor_assigned: "Responsable du dossier modifié",
  dossier_advisor_unassigned: "Responsable du dossier retiré",
  "profile.reopen_bilan": "Bilan rouvert pour correction",
  "profile.undo_client_decision": "Réponse du client annulée",
  "profile.undo_advisor_validation": "Validation du bilan annulée",
  "profile.undo_activation": "Activation annulée",
};

export function journalLabel(action: string): string {
  return LABELS[action] ?? action.replace(/^profile\./, "").replace(/[_.]/g, " ");
}

/** Motif / précision lisible tirée des détails (JSON ou texte) ; jamais le JSON brut. */
export function journalDetail(details: string | null | undefined): string {
  const text = (details ?? "").trim();
  if (!text) return "";
  if (text.startsWith("{")) {
    try {
      const parsed = JSON.parse(text) as Record<string, unknown>;
      const picked = [parsed.reason, parsed.assignee, parsed.assigneeEmail, parsed.note].find((value) => typeof value === "string" && value.trim());
      return typeof picked === "string" ? picked.trim().slice(0, 300) : "";
    } catch { return ""; }
  }
  return text.slice(0, 300);
}

const toIso = (value: Date | string) => (value instanceof Date ? value : new Date(value)).toISOString();

export function buildDossierJournal(audit: RawAuditRow[], privacy: RawPrivacyRow[], limit = 60): JournalEntry[] {
  const entries: JournalEntry[] = [
    ...audit.map((row) => ({ id: `audit-${row.id}`, at: toIso(row.createdAt), actor: row.adminEmail?.trim() || "Administrateur", label: journalLabel(row.action), detail: journalDetail(row.details) })),
    ...privacy.map((row) => ({ id: `privacy-${row.id}`, at: toIso(row.createdAt), actor: row.actorLabel?.trim() || "Administrateur", label: journalLabel(row.action), detail: journalDetail(row.details) })),
  ];
  return entries.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0)).slice(0, limit);
}
