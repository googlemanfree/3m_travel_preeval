/**
 * Dossiers en étape « pièces » sans aucun dépôt depuis 7 jours : à relancer par l'équipe (message prérédigé, envoi manuel).
 * Le dernier dépôt de pièce fait foi ; sans dépôt, on part de la création du compte. Fonction pure.
 * Limite assumée : on ne sait pas ici si toutes les pièces requises sont reçues (la liste complète dépend du pays, du visa et du programme,
 * calculée dans l'espace candidat) ; on signale donc un silence, pas un manque précis.
 */
export const SILENCE_DAYS = 7;

export type SilenceInput = {
  candidateId: number;
  fullName: string;
  phone: string | null;
  email: string;
  destination: string | null;
  createdAt: Date | string;
  lastUploadAt: Date | string | null;
};

export type SilentCandidate = SilenceInput & { daysSilent: number; neverUploaded: boolean };

export function silentCandidates(rows: SilenceInput[], now = new Date(), days = SILENCE_DAYS): SilentCandidate[] {
  const out: SilentCandidate[] = [];
  for (const row of rows) {
    const since = new Date(row.lastUploadAt ?? row.createdAt).getTime();
    if (!Number.isFinite(since)) continue;
    const daysSilent = Math.floor((now.getTime() - since) / 86_400_000);
    if (daysSilent >= days) out.push({ ...row, daysSilent, neverUploaded: row.lastUploadAt === null });
  }
  return out.sort((a, b) => b.daysSilent - a.daysSilent);
}

export function silenceDetail(candidate: Pick<SilentCandidate, "daysSilent" | "neverUploaded" | "destination">): string {
  const where = candidate.destination && !/autre|non sp/i.test(candidate.destination) ? ` · ${candidate.destination}` : "";
  return `Aucune pièce reçue depuis ${candidate.daysSilent} jours${candidate.neverUploaded ? " (aucun dépôt depuis l'ouverture)" : ""}${where}`;
}
