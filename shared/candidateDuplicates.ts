/**
 * Doublons probables dans la liste des candidatures. Fonctions pures (serveur et navigateur) ; rien n'est supprimé ici.
 * Règle A « même dossier » : même e-mail + même destination + même type de procédure sur plusieurs dossiers (en ligne ou agence).
 * Règle B « même personne » : même nom (sans accents, ordre des mots indifférent) + même téléphone, avec des e-mails différents.
 */
export type DuplicateRow = {
  id: string; source: "web" | "agence" | "compte" | "evaluation"; fullName: string; email: string; phone?: string | null;
  destination?: string | null; visaType?: string | null; paymentStatus?: string; documentsCount?: number; createdAt: Date | string; applicationNumber?: string; isTest?: boolean;
};
export type DuplicateKind = "meme_dossier" | "meme_personne";
export type DuplicateGroup = {
  key: string; kind: DuplicateKind; reason: string;
  members: Array<DuplicateRow & { archivable: boolean; archiveBlockedReason: string | null }>;
  /** Dossier à conserver proposé : payé d'abord, puis le plus de pièces, puis le plus ancien. */
  suggestedKeepId: string;
};

const strip = (value: string) => value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
export const normalizeName = (name: string) => strip(name).replace(/[^a-z0-9]+/g, " ").trim().split(/\s+/).filter(Boolean).sort().join(" ");
export const normalizePhoneKey = (phone: string | null | undefined) => {
  const digits = String(phone ?? "").replace(/[^\d]/g, "");
  return digits.length >= 8 ? digits.slice(-8) : "";
};

function archiveBlock(row: DuplicateRow): string | null {
  if (row.source === "compte") return "Un compte client ne s’archive pas d’ici : ouvrez sa fiche.";
  if (row.paymentStatus === "paye") return "Dossier payé : jamais archivé automatiquement.";
  return null;
}

function keepScore(row: DuplicateRow) {
  return (row.paymentStatus === "paye" ? 1_000_000 : row.paymentStatus === "en_attente" ? 500_000 : 0) + Math.min(row.documentsCount ?? 0, 999) * 100 + (row.source === "compte" ? 0 : 10);
}

function toGroup(key: string, kind: DuplicateKind, reason: string, rows: DuplicateRow[]): DuplicateGroup {
  const ordered = [...rows].sort((a, b) => keepScore(b) - keepScore(a) || new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
  const keep = ordered[0];
  return {
    key, kind, reason, suggestedKeepId: keep.id,
    members: ordered.map((row) => {
      const blocked = row.id === keep.id ? null : archiveBlock(row);
      return { ...row, archivable: row.id !== keep.id && !blocked, archiveBlockedReason: row.id === keep.id ? null : blocked };
    }),
  };
}

export function findDuplicateGroups(rows: DuplicateRow[]): DuplicateGroup[] {
  const real = rows.filter((row) => !row.isTest);
  const groups: DuplicateGroup[] = [];
  const inA = new Set<string>();

  const dossiers = real.filter((row) => row.source === "web" || row.source === "agence");
  const byDossier = new Map<string, DuplicateRow[]>();
  for (const row of dossiers) {
    const key = `${row.email.trim().toLowerCase()}|${strip(row.destination ?? "")}|${strip(row.visaType ?? "")}`;
    byDossier.set(key, [...(byDossier.get(key) ?? []), row]);
  }
  for (const [key, members] of Array.from(byDossier)) {
    if (members.length < 2) continue;
    members.forEach((member) => inA.add(member.id));
    groups.push(toGroup(`A:${key}`, "meme_dossier", "Même e-mail, même destination et même procédure", members));
  }

  const byPerson = new Map<string, DuplicateRow[]>();
  for (const row of real) {
    const name = normalizeName(row.fullName), phone = normalizePhoneKey(row.phone);
    if (name.split(" ").length < 2 || !phone) continue;
    const key = `${name}|${phone}`;
    byPerson.set(key, [...(byPerson.get(key) ?? []), row]);
  }
  for (const [key, members] of Array.from(byPerson)) {
    const emails = new Set(members.map((member) => member.email.trim().toLowerCase()));
    if (emails.size < 2) continue;
    groups.push(toGroup(`B:${key}`, "meme_personne", "Même nom et même téléphone avec des e-mails différents", members));
  }
  return groups.sort((a, b) => b.members.length - a.members.length || a.key.localeCompare(b.key));
}

/** Référence du groupe pour chaque ligne concernée (pour l'étiquette « Doublon probable »). */
export function duplicateIndex(groups: DuplicateGroup[]): Record<string, string> {
  const index: Record<string, string> = {};
  for (const group of groups) for (const member of group.members) index[member.id] ??= group.key;
  return index;
}
