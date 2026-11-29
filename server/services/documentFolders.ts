/**
 * Rangement manuel des pièces dans l'explorateur de fichiers (candidat et administrateur voient le même).
 * Stockage : agency_settings « document_folders:<candidateId> » = { clé de la pièce → dossier }. Sans entrée, le rangement automatique s'applique.
 */

import { isExplorerFolderId, type FolderOverrides } from "../../shared/documentExplorer";
import { readDraftSetting, writeDraftSetting } from "./documentDrafts";
import type { getDb } from "../db";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;
const MAX_ENTRIES = 500;
export const FILE_KEY_PATTERN = /^[a-z]{1,6}-[A-Za-z0-9:_.-]{1,80}$/;
/** Portée du rangement : « account_<id> » pour un compte candidat (partagé candidat ↔ administrateur), sinon l'identifiant du dossier. */
export const SCOPE_PATTERN = /^[A-Za-z0-9_:-]{1,60}$/;
export const accountScope = (candidateId: number) => `account_${candidateId}`;
export const documentFoldersKey = (scope: string) => `document_folders:${scope}`;

export async function readDocumentFolders(db: Db, scope: string): Promise<FolderOverrides> {
  try {
    const parsed = JSON.parse((await readDraftSetting(db, documentFoldersKey(scope))) ?? "{}") as FolderOverrides;
    return parsed && typeof parsed === "object" ? Object.fromEntries(Object.entries(parsed).filter(([key, value]) => FILE_KEY_PATTERN.test(key) && isExplorerFolderId(value))) : {};
  } catch {
    return {};
  }
}

/** folder = null : retire le rangement manuel (la pièce retourne dans son dossier automatique). */
export async function setDocumentFolder(db: Db, scope: string, fileKey: string, folder: string | null): Promise<FolderOverrides> {
  if (!SCOPE_PATTERN.test(scope)) throw new Error("Dossier inconnu.");
  if (!FILE_KEY_PATTERN.test(fileKey)) throw new Error("Pièce inconnue.");
  if (folder !== null && !isExplorerFolderId(folder)) throw new Error("Dossier inconnu.");
  const current = await readDocumentFolders(db, scope);
  if (folder === null) delete current[fileKey];
  else {
    if (!(fileKey in current) && Object.keys(current).length >= MAX_ENTRIES) throw new Error("Trop de pièces rangées à la main : retirez-en avant d'en ajouter.");
    current[fileKey] = folder;
  }
  await writeDraftSetting(db, documentFoldersKey(scope), JSON.stringify(current));
  return current;
}
