/**
 * Garde finale « ce bilan est bien celui de ce candidat » : appliquée à l'enregistrement du bilan, à sa validation, à son envoi,
 * à sa programmation ET à l'envoi automatique planifié. Si le texte désigne un autre client, rien ne part.
 * Fonction pure (aucun accès base) : même règle que la relecture de l'éditeur (shared/bilanReview.ts).
 */
import { bilanVariablesFrom, draftExtras, resolveBilanVariables } from "../../shared/bilanVariables";
import { bilanPlainText } from "../../shared/bilanContent";
import { foreignNameIn, reviewBilan } from "../../shared/bilanReview";

export type BilanIdentityInput = { fullName: string; dossierNumber: string; destination?: string | null; visaType?: string | null; paymentAmount?: number | null; scoringDetails?: string | null };

/** Message d'erreur si le bilan enregistré désigne un autre client ; null si tout concorde ou s'il n'y a pas de bilan libre. */
export function bilanIdentityError(application: BilanIdentityInput): string | null {
  let details: Record<string, unknown> = {};
  try { details = JSON.parse(application.scoringDetails || "{}"); } catch { return null; }
  const draft = (details.adminDraft && typeof details.adminDraft === "object" ? details.adminDraft : {}) as Record<string, unknown>;
  const freeBilan = typeof draft.bilanHtml === "string" ? draft.bilanHtml : "";
  if (!freeBilan.trim()) return null;
  const resolved = resolveBilanVariables(freeBilan, bilanVariablesFrom({ fullName: application.fullName, dossierNumber: application.dossierNumber, destination: application.destination ?? null, visaType: application.visaType ?? null, paymentAmount: application.paymentAmount ?? null, ...draftExtras(draft) }));
  const issue = reviewBilan(resolved, { fullName: application.fullName, destinations: [application.destination] }).find((entry) => entry.level === "error" && entry.code === "name_mismatch");
  // Alerte de nom levée par un conseiller (motif écrit) : valable seulement pour le nom précis qu'il a confirmé.
  const override = (draft.identityOverride && typeof draft.identityOverride === "object" ? draft.identityOverride : null) as { foreignName?: string; reason?: string } | null;
  if (issue && override?.reason && override.foreignName) {
    const current = foreignNameIn(bilanPlainText(resolved), application.fullName)?.name ?? "";
    if (current.trim().toLowerCase() === override.foreignName.trim().toLowerCase()) return null;
  }
  return issue ? `Envoi bloqué : ${issue.message} Corrigez le bilan (ou ouvrez le bon dossier) avant tout envoi.` : null;
}
