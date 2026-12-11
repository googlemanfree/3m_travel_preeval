/**
 * Journal d'activité d'un dossier : qui a validé, refusé, envoyé quoi, quand. Fonctions pures (libellés, catégories, fusion, tri).
 * Les événements viennent des journaux existants (audit administrateur, confidentialité, activité du dossier opérationnel,
 * changements de statut) ; aucune donnée personnelle du client n'y est copiée, seulement des libellés et des motifs.
 */
export type JournalKind = "validation" | "refus" | "envoi" | "statut" | "piece" | "autre";
export type JournalEntry = { id: string; at: string; actor: string; label: string; detail: string; kind: JournalKind };

export const JOURNAL_KIND_LABELS: Record<JournalKind, string> = {
  validation: "Validations",
  refus: "Refus et corrections",
  envoi: "Envois et relances",
  statut: "Statuts",
  piece: "Pièces",
  autre: "Autres",
};

export type RawAuditRow = { id: number; action: string; adminEmail: string | null; details: string | null; createdAt: Date | string };
export type RawPrivacyRow = { id: number; action: string; actorLabel: string | null; details: string | null; createdAt: Date | string };

const LABELS: Record<string, string> = {
  tracking_link_issued: "Lien de suivi remis au client",
  tracking_link_revoked: "Lien de suivi révoqué",
  candidate_whatsapp_relance: "Relance WhatsApp envoyée",
  candidate_email_relance: "Relance e-mail envoyée",
  university_followup_relance: "Relance de l’université préparée",
  candidate_email_confirmed_by_admin: "E-mail du client confirmé manuellement",
  candidate_file_approved: "Pièce validée",
  candidate_file_rejected: "Pièce refusée (à remplacer)",
  dossier_advisor_assigned: "Responsable du dossier modifié",
  dossier_advisor_unassigned: "Responsable du dossier retiré",
  "profile.reopen_bilan": "Bilan rouvert pour correction",
  "profile.undo_client_decision": "Réponse du client annulée",
  "profile.undo_advisor_validation": "Validation du bilan annulée",
  "profile.undo_activation": "Activation annulée",
  // Activité du dossier opérationnel (case_activity_logs)
  requirement_approved: "Pièce validée",
  procedure_milestone_validated: "Étape officielle de la procédure franchie",
  requirement_rejected: "Pièce à corriger",
  requirement_waived: "Pièce déclarée non requise",
  requirement_pending: "Pièce de nouveau demandée",
  requirement_received: "Pièce marquée reçue",
  requirement_added: "Pièce ajoutée à la checklist",
  document_deposited_by_agency: "Document remis en agence",
  document_uploaded: "Document déposé",
  document_submitted: "Document transmis",
  document_clarification_requested: "Précision demandée sur une pièce",
  documents_reminder_sent: "Relance des pièces envoyée par e-mail",
  candidate_message_sent: "Message envoyé au candidat",
  evaluation_sent: "Bilan d’évaluation envoyé",
  evaluation_reminder_sent: "Rappel d’évaluation envoyé",
  evaluation_advisor_validated: "Bilan validé par le conseiller",
  evaluation_second_approval: "Bilan validé (seconde validation)",
  bilan_confirmed_on_behalf: "Bilan confirmé pour le client",
  employer_selection_recorded: "Sélection employeur enregistrée",
  whatsapp_documents_published: "Documents WhatsApp publiés dans l’espace",
  documents_published_to_client: "Documents publiés dans l’espace client",
  workflow_updated: "Étape du dossier modifiée",
  workflow_status: "Statut du dossier modifié",
  destination_updated: "Destination modifiée",
  deadline_updated: "Échéance modifiée",
  task_created: "Tâche créée",
  task_completed: "Tâche terminée",
  internal_comment: "Note interne",
  assignment: "Dossier attribué",
  auto_assigned: "Dossier attribué automatiquement",
  // Historique des dossiers agence (agency_dossier_history)
  document_status_changed: "Statut d’une pièce modifié",
  document_status_updated: "Statut d’une pièce modifié",
  document_correction_requested: "Correction d’une pièce demandée",
  status_changed: "Statut du dossier modifié",
};

export function journalLabel(action: string): string {
  return LABELS[action] ?? action.replace(/^profile\./, "").replace(/[_.]/g, " ");
}

/** Catégorie d'une action, pour filtrer le journal. Mots-clés anglais des codes d'action existants. */
export function journalKind(action: string, outcomeHint?: string | null): JournalKind {
  const code = `${action} ${outcomeHint ?? ""}`.toLowerCase();
  if (/reject|refus|correction|undo|revoked|replace/.test(code)) return "refus";
  if (/approv|validat|verified|confirmed|second_approval|waived/.test(code)) return "validation";
  if (/relance|reminder|message|sent|email|notification|published|link_issued|submitted|export/.test(code)) return "envoi";
  if (/status|workflow|stage|step/.test(code)) return "statut";
  if (/document|requirement|file|upload|deposit|piece/.test(code)) return "piece";
  return "autre";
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

/** Événement déjà mis en forme par le serveur (activité du dossier, changements de statut). */
export type ExtraJournalEntry = Omit<JournalEntry, "at" | "kind"> & { at: Date | string; kind?: JournalKind };

export function buildDossierJournal(audit: RawAuditRow[], privacy: RawPrivacyRow[], limit = 60, extra: ExtraJournalEntry[] = []): JournalEntry[] {
  const entries: JournalEntry[] = [
    ...audit.map((row) => ({ id: `audit-${row.id}`, at: toIso(row.createdAt), actor: row.adminEmail?.trim() || "Administrateur", label: journalLabel(row.action), detail: journalDetail(row.details), kind: journalKind(row.action) })),
    ...privacy.map((row) => ({ id: `privacy-${row.id}`, at: toIso(row.createdAt), actor: row.actorLabel?.trim() || "Administrateur", label: journalLabel(row.action), detail: journalDetail(row.details), kind: journalKind(row.action) })),
    ...extra.map((entry) => ({ ...entry, at: toIso(entry.at), kind: entry.kind ?? journalKind(entry.label) })),
  ];
  // Un même changement de statut peut être noté par deux journaux à la même seconde : on n'en garde qu'un.
  const seen = new Set<string>();
  const unique = entries.filter((entry) => {
    if (entry.kind !== "statut") return true;
    const key = `${entry.at.slice(0, 19)}|${entry.detail}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return unique.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0)).slice(0, limit);
}

/** Effectifs par catégorie (pour les filtres du journal). */
export function journalKindCounts(entries: JournalEntry[]): Record<JournalKind, number> {
  const counts: Record<JournalKind, number> = { validation: 0, refus: 0, envoi: 0, statut: 0, piece: 0, autre: 0 };
  for (const entry of entries) counts[entry.kind] += 1;
  return counts;
}
