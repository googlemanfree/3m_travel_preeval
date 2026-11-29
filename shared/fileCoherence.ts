/**
 * Cohérence des fichiers d'un candidat : doublons, pièce rangée sous un mauvais type, pièce refusée jamais remplacée.
 * Lecture seule : ne modifie rien, signale à l'administrateur ce qui mérite un coup d'œil. Détection prudente par mots-clés.
 */

export type CoherenceFile = { id: number; fileType: string; fileName: string; fileSizeBytes?: number | null; status?: string | null; uploadedAt?: string | Date | null };

const fold = (value: string) => value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// Type que le NOM du fichier laisse entendre (le premier qui correspond).
const NAME_HINTS: Array<{ type: string; label: string; pattern: RegExp }> = [
  { type: "passeport", label: "passeport", pattern: /passeport|passport/ },
  { type: "cv", label: "CV", pattern: /(^|[^a-z])(cv|curriculum|resume)([^a-z]|$)/ },
  { type: "releve_notes", label: "relevé de notes", pattern: /releve.{0,6}notes|transcript|bulletin/ },
  { type: "diplome", label: "diplôme", pattern: /dipl[oô]me|diploma|licence|master|baccalaureat|attestation de reussite/ },
  { type: "extrait_naissance", label: "acte de naissance", pattern: /naissance|birth/ },
  { type: "casier_judiciaire", label: "casier judiciaire", pattern: /casier|police clearance|criminal/ },
  { type: "justificatif_paiement", label: "justificatif de paiement", pattern: /paiement|payment|recu de|virement/ },
];

const TYPE_LABEL: Record<string, string> = { passeport: "passeport", cv: "CV", releve_notes: "relevé de notes", diplome: "diplôme", extrait_naissance: "acte de naissance", casier_judiciaire: "casier judiciaire", justificatif_paiement: "justificatif de paiement", photo: "photo", justificatif_domicile: "justificatif de domicile", autre: "autre", document_remis_main_propre: "document remis en main propre" };

/** Type de pièce que le NOM d'un fichier laisse entendre (null si rien de net) : sert à proposer un classement au dépôt. */
export function impliedFileType(fileName: string): string | null {
  const name = fold(fileName);
  return NAME_HINTS.find((candidate) => candidate.pattern.test(name))?.type ?? null;
}

export function checkFileCoherence(files: CoherenceFile[]): string[] {
  const issues: string[] = [];
  const active = files.filter((file) => file.status !== "rejected");

  // Doublons : même nom et même taille.
  const seen = new Map<string, CoherenceFile[]>();
  for (const file of active) {
    if (!file.fileSizeBytes) continue;
    const key = `${fold(file.fileName)}|${file.fileSizeBytes}`;
    seen.set(key, [...(seen.get(key) ?? []), file]);
  }
  for (const group of Array.from(seen.values())) if (group.length > 1) issues.push(`Doublon probable : « ${group[0].fileName} » est présent ${group.length} fois.`);

  // Type déclaré différent de ce que le nom laisse entendre.
  for (const file of active) {
    if (["autre", "document_remis_main_propre"].includes(file.fileType)) continue;
    const name = fold(file.fileName);
    const hint = NAME_HINTS.find((candidate) => candidate.pattern.test(name));
    if (hint && hint.type !== file.fileType && NAME_HINTS.every((other) => other.type === hint.type || !other.pattern.test(name) || other.type === file.fileType)) {
      issues.push(`« ${file.fileName} » est rangé comme ${TYPE_LABEL[file.fileType] ?? file.fileType} mais son nom évoque un ${hint.label} : à vérifier.`);
    }
  }

  // Pièce refusée jamais remplacée (aucun fichier plus récent du même type).
  const rejected = files.filter((file) => file.status === "rejected");
  for (const file of rejected) {
    const at = file.uploadedAt ? new Date(file.uploadedAt).getTime() : 0;
    const replaced = active.some((other) => other.fileType === file.fileType && (other.uploadedAt ? new Date(other.uploadedAt).getTime() : 0) > at);
    if (!replaced) issues.push(`Pièce refusée non remplacée : « ${file.fileName} » (${TYPE_LABEL[file.fileType] ?? file.fileType}).`);
  }
  return issues;
}
