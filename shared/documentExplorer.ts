/**
 * Explorateur de fichiers (espace candidat et espace administrateur) : logique pure,
 * partagée pour que les deux côtés rangent les pièces exactement de la même façon.
 */

import { effectiveDepositStatus, isAdminDepositedCandidateFile } from "./adminDeposit";

export type ExplorerFolderId = "identite" | "etudes" | "professionnel" | "justificatifs" | "agence" | "paiements" | "autres";

export const EXPLORER_FOLDERS: Array<{ id: ExplorerFolderId; label: string; hint: string }> = [
  { id: "identite", label: "Identité", hint: "Passeport, photo, acte de naissance" },
  { id: "etudes", label: "Études", hint: "Diplômes, relevés de notes, attestations" },
  { id: "professionnel", label: "Parcours professionnel", hint: "CV, contrats, attestations de travail" },
  { id: "justificatifs", label: "Justificatifs", hint: "Domicile, casier judiciaire, ressources" },
  { id: "paiements", label: "Paiements", hint: "Reçus et justificatifs de paiement" },
  { id: "agence", label: "Remis et délivrés par l’agence", hint: "Documents remis en agence, évaluations, protocoles" },
  { id: "autres", label: "Autres", hint: "Tout le reste" },
];

export type ExplorerStatus = "pending" | "verified" | "rejected";

export type ExplorerItem = {
  key: string;
  name: string;
  /** Type brut (cv, passeport… ou libellé libre). */
  type: string;
  status: ExplorerStatus;
  url: string | null;
  sizeBytes: number | null;
  date: string | null;
  /** Qui a déposé : candidat, agence… */
  origin: "candidate" | "agency" | "unknown";
  comment: string | null;
};

const fold = (value: string) => value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Rangements choisis à la main (clé de la pièce → dossier) : ils priment sur le rangement automatique. */
export type FolderOverrides = Record<string, string>;
export const isExplorerFolderId = (value: unknown): value is ExplorerFolderId => EXPLORER_FOLDERS.some((folder) => folder.id === value);

/** Dossier dans lequel une pièce est rangée (choix manuel, sinon selon son type, puis son nom, puis son origine). */
export function explorerFolderOf(item: Pick<ExplorerItem, "type" | "name" | "origin"> & { key?: string }, overrides?: FolderOverrides): ExplorerFolderId {
  const manual = item.key ? overrides?.[item.key] : undefined;
  if (isExplorerFolderId(manual)) return manual;
  const text = fold(`${item.type} ${item.name}`);
  if (/document_remis_main_propre|remis? en (main propre|agence)|evaluation|protocole|decharge|equivalence|\beca\b|\bwes\b|livrable|bilan/.test(text)) return "agence";
  if (/paiement|payment|recu|virement|facture/.test(text)) return "paiements";
  if (/passeport|passport|photo|naissance|birth|identite|\bcni\b|carte nationale/.test(text)) return "identite";
  if (/dipl|releve|transcript|bulletin|attestation de (reussite|scolarite)|baccalaureat|licence|master|etude|inscription|admission/.test(text)) return "etudes";
  if (/(^|[^a-z])(cv|resume|curriculum)([^a-z]|$)|contrat|travail|emploi|experience|lettre de motivation|reference/.test(text)) return "professionnel";
  if (/domicile|casier|criminal|police|ressources|bancaire|releve de compte|assurance|medical|sante/.test(text)) return "justificatifs";
  return item.origin === "agency" ? "agence" : "autres";
}

export type ExplorerSort = "recent" | "oldest" | "name" | "status";
export type ExplorerView = {
  folder: ExplorerFolderId | "all";
  status: ExplorerStatus | "all";
  search: string;
  sort: ExplorerSort;
};

const STATUS_ORDER: Record<ExplorerStatus, number> = { rejected: 0, pending: 1, verified: 2 };

export function filterExplorerItems(items: ExplorerItem[], view: ExplorerView, overrides?: FolderOverrides): ExplorerItem[] {
  const query = fold(view.search.trim());
  const filtered = items.filter((item) => {
    if (view.folder !== "all" && explorerFolderOf(item, overrides) !== view.folder) return false;
    if (view.status !== "all" && item.status !== view.status) return false;
    if (query && !fold(`${item.name} ${item.type}`).includes(query)) return false;
    return true;
  });
  const time = (item: ExplorerItem) => (item.date ? new Date(item.date).getTime() || 0 : 0);
  return [...filtered].sort((a, b) => {
    if (view.sort === "name") return a.name.localeCompare(b.name, "fr", { sensitivity: "base" });
    if (view.sort === "oldest") return time(a) - time(b);
    if (view.sort === "status") return STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || time(b) - time(a);
    return time(b) - time(a);
  });
}

export type ExplorerFolderSummary = { id: ExplorerFolderId; label: string; hint: string; total: number; toFix: number; pending: number };

/** Comptes par dossier (les dossiers vides restent affichés pour montrer ce qui manque). */
export function summarizeExplorerFolders(items: ExplorerItem[], overrides?: FolderOverrides): ExplorerFolderSummary[] {
  return EXPLORER_FOLDERS.map((folder) => {
    const inFolder = items.filter((item) => explorerFolderOf(item, overrides) === folder.id);
    return { ...folder, total: inFolder.length, toFix: inFolder.filter((item) => item.status === "rejected").length, pending: inFolder.filter((item) => item.status === "pending").length };
  });
}

function toStatus(raw: unknown): ExplorerStatus {
  const value = String(raw ?? "").toLowerCase();
  if (["verified", "validated", "approved", "valide", "validé"].includes(value)) return "verified";
  if (["rejected", "refused", "refuse", "refusé", "to_fix", "correction_requested"].includes(value)) return "rejected";
  return "pending";
}

function toIso(value: unknown): string | null {
  if (!value) return null;
  const date = new Date(value as string | number | Date);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/**
 * Normalise les formes de documents rencontrées côté candidat et côté admin
 * (candidateFiles, agencyDossierDocuments, caseDocuments, documents centralisés 360).
 */
export function normalizeExplorerItems(rows: Array<Record<string, any>>, prefix = "d"): ExplorerItem[] {
  return rows.map((row, index) => {
    const name = String(row.fileName ?? row.documentName ?? row.name ?? "Document");
    const type = String(row.documentType ?? row.fileType ?? row.type ?? "autre");
    const source = String(row.source ?? row.documentSource ?? row.uploadedByRole ?? "");
    // Un dépôt de l'administration dans les pièces du candidat n'a pas de colonne « source » : on le reconnaît à son marquage.
    const adminMarked = isAdminDepositedCandidateFile({ correctionComment: row.correctionComment, extractedData: row.extractedData });
    const origin: ExplorerItem["origin"] = adminMarked || /agency|admin|advisor|conseiller|agence/i.test(source) ? "agency" : /candidate|candidat|client/i.test(source) ? "candidate" : "unknown";
    // Remis ou scanné par l'agence : validé d'office (sauf refus d'un conseiller), même pour les dépôts d'avant cette règle.
    const rawStatus = toStatus(row.reviewStatus ?? row.verificationStatus ?? row.status);
    const status = effectiveDepositStatus<ExplorerStatus>(rawStatus, origin === "agency", "verified") ?? rawStatus;
    return {
      key: typeof row.explorerKey === "string" && row.explorerKey ? row.explorerKey : `${prefix}-${row.id ?? index}-${name}`,
      name,
      type,
      status,
      url: (row.documentUrl ?? row.fileUrl ?? row.url ?? null) || null,
      sizeBytes: Number(row.fileSizeBytes ?? row.fileSize ?? row.sizeBytes ?? 0) || null,
      date: toIso(row.uploadedAt ?? row.createdAt ?? row.date),
      origin,
      comment: (row.rejectionReason ?? row.correctionComment ?? row.verificationComment ?? null) || null,
    };
  });
}

/**
 * Retire les doublons évidents : même nom, même taille et même adresse (on garde le plus récent) ; et la copie du coffre du dossier qui
 * n'a pas de taille quand la pièce d'origine, même nom et même jour, en a une (c'est la même pièce vue par deux listes).
 */
export function dedupeExplorerItems(items: ExplorerItem[]): ExplorerItem[] {
  const seen = new Map<string, ExplorerItem>();
  for (const item of items) {
    const key = `${fold(item.name)}|${item.sizeBytes ?? ""}|${item.url ?? ""}`;
    const existing = seen.get(key);
    if (!existing || (item.date ?? "") > (existing.date ?? "")) seen.set(key, item);
  }
  const unique = Array.from(seen.values());
  const sameDay = (item: ExplorerItem) => `${fold(item.name)}|${(item.date ?? "").slice(0, 10)}`;
  const withSize = new Set(unique.filter((item) => item.sizeBytes).map(sameDay));
  return unique.filter((item) => item.sizeBytes || !withSize.has(sameDay(item)));
}

export function formatExplorerSize(bytes: number | null): string {
  if (!bytes) return "";
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} Mo`;
}
