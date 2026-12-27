/**
 * Suivi des documents par l'équipe : « traité » (3M a fini de travailler dessus) puis « traité et envoyé au candidat ».
 * Indépendant du contrôle (validé / refusé). Une clé = un fichier : « cf » dépôt du compte, « ev » dépôt de l'évaluation, « ad » pièce d'agence, « cv » coffre du dossier.
 */
export const DOCUMENT_MARK_STATUSES = ["treated", "sent"] as const;
export type DocumentMarkStatus = (typeof DOCUMENT_MARK_STATUSES)[number];
export type DocumentMark = { status: DocumentMarkStatus; at: string };
export type DocumentMarks = Record<string, DocumentMark>;

export const DOCUMENT_MARK_KEY = /^(cf|ev|ad|cv)-([1-9]\d{0,9})$/;
export const isMarkableKey = (key: string): boolean => DOCUMENT_MARK_KEY.test(key);
export const DOCUMENT_MARK_MESSAGE_MAX = 600;

/** Clé d'une ligne de la liste « Documents » de l'administration. */
export const markKeyForSource = (source: "client" | "candidate" | "agency", id: number): string => `${source === "candidate" ? "cf" : source === "agency" ? "ad" : "ev"}-${id}`;

const day = (iso: string) => new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short", timeZone: "Africa/Douala" });
export function documentMarkLabel(mark: DocumentMark, audience: "admin" | "candidate"): string {
  if (mark.status === "treated") return `${audience === "admin" ? "Traité" : "Traité par 3M"} le ${day(mark.at)}`;
  return `${audience === "admin" ? "Envoyé au candidat" : "Envoyé par 3M"} le ${day(mark.at)}`;
}
