import { useMemo, useState } from "react";
import { Archive, Download, Eye, FileText, Folder, FolderInput, FolderOpen, Image as ImageIcon, LayoutGrid, List, RefreshCw, Search } from "lucide-react";
import {
  EXPLORER_FOLDERS,
  dedupeExplorerItems,
  explorerFolderOf,
  filterExplorerItems,
  formatExplorerSize,
  normalizeExplorerItems,
  summarizeExplorerFolders,
  type ExplorerFolderId,
  type ExplorerItem,
  type ExplorerSort,
  type ExplorerStatus,
  type FolderOverrides,
} from "@shared/documentExplorer";
import { buildZip } from "@shared/zipStore";
import { downloadHrefFor } from "@shared/storedFileUrl";
import { toast } from "sonner";
import { DocumentMarkBadge } from "@/components/DocumentMarkControl";
import type { DocumentMarks } from "@shared/documentMarks";
import { DocumentPreviewModal } from "@/components/DocumentPreviewModal";

const STATUS_LABEL: Record<ExplorerStatus, { admin: string; candidate: string; className: string }> = {
  verified: { admin: "Validé", candidate: "Validé", className: "border-emerald-200 bg-emerald-50 text-emerald-800" },
  pending: { admin: "À vérifier", candidate: "En vérification", className: "border-amber-200 bg-amber-50 text-amber-800" },
  rejected: { admin: "Refusé", candidate: "À corriger", className: "border-red-200 bg-red-50 text-red-800" },
};

const formatDate = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("fr-FR") : "—");
const isImage = (item: ExplorerItem) => /\.(jpe?g|png|webp)(\?.*)?$/i.test(item.name) || /\.(jpe?g|png|webp)(\?.*)?$/i.test(item.url ?? "");

export type DocumentExplorerProps = {
  /** Lignes brutes (candidateFiles, documents d'agence, documents 360…) : normalisées ici. */
  rows: Array<Record<string, any>>;
  audience: "candidate" | "admin";
  title?: string;
  /** Actions propres à l'appelant (valider, supprimer, remplacer…), affichées sur chaque fichier. */
  renderActions?: (item: ExplorerItem) => React.ReactNode;
  /** Fichiers signalés « traités » ou « envoyés au candidat » par l'équipe (clé → marque). */
  marks?: DocumentMarks;
  /** Rangements faits à la main (clé de la pièce → dossier) et fonction pour en faire un nouveau (null = retour au rangement automatique). */
  folderOverrides?: FolderOverrides;
  onMove?: (key: string, folder: ExplorerFolderId | null) => void;
  /** Côté candidat : remplacer une pièce à corriger. */
  onReplace?: (item: ExplorerItem) => void;
  /** Nom de l'archive téléchargée (sans extension). */
  zipName?: string;
};

const extensionOf = (name: string) => (/\.[A-Za-z0-9]{1,5}$/.exec(name)?.[0] ?? "");

export function DocumentExplorer({ rows, audience, title = "Explorateur de fichiers", renderActions, marks, folderOverrides, onMove, onReplace, zipName = "dossier" }: DocumentExplorerProps) {
  const items = useMemo(() => dedupeExplorerItems(normalizeExplorerItems(rows)), [rows]);
  const folders = useMemo(() => summarizeExplorerFolders(items, folderOverrides), [items, folderOverrides]);
  const [folder, setFolder] = useState<ExplorerFolderId | "all">("all");
  const [status, setStatus] = useState<ExplorerStatus | "all">("all");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<ExplorerSort>("recent");
  const [mode, setMode] = useState<"list" | "grid">("list");
  const [preview, setPreview] = useState<ExplorerItem | null>(null);

  const visible = useMemo(() => filterExplorerItems(items, { folder, status, search, sort }, folderOverrides), [items, folder, status, search, sort, folderOverrides]);
  const [zipping, setZipping] = useState(false);
  const toFix = items.filter((item) => item.status === "rejected").length;
  const current = folder === "all" ? null : EXPLORER_FOLDERS.find((entry) => entry.id === folder);

  /** Télécharge les fichiers affichés (selon le dossier et les filtres) dans une archive ZIP, rangés par dossier. */
  const downloadZip = async () => {
    const downloadable = visible.filter((item) => item.url);
    if (!downloadable.length) { toast.error("Aucun fichier à télécharger dans cette vue."); return; }
    setZipping(true);
    try {
      const entries: Array<{ name: string; data: Uint8Array }> = [];
      let failed = 0;
      for (const item of downloadable) {
        try {
          // Le serveur relaie le fichier depuis la même adresse : une redirection vers le stockage serait bloquée par le navigateur (CORS).
          const response = await fetch(downloadHrefFor(item.url, item.name), { credentials: "include" });
          if (!response.ok) throw new Error(String(response.status));
          const folderLabel = EXPLORER_FOLDERS.find((entry) => entry.id === explorerFolderOf(item, folderOverrides))?.label ?? "Autres";
          const name = item.name.includes(".") ? item.name : `${item.name}${extensionOf(item.url as string)}`;
          entries.push({ name: `${folderLabel}/${name}`, data: new Uint8Array(await response.arrayBuffer()) });
        } catch { failed += 1; }
      }
      if (!entries.length) { toast.error("Aucun fichier n'a pu être récupéré.", { description: "Réessayez plus tard ou téléchargez-les un par un." }); return; }
      const blob = new Blob([buildZip(entries) as BlobPart], { type: "application/zip" });
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = `${zipName}-${new Date().toISOString().slice(0, 10)}.zip`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
      toast.success(`${entries.length} fichier(s) dans l'archive`, { description: failed ? `${failed} fichier(s) n'ont pas pu être récupérés.` : undefined });
    } finally {
      setZipping(false);
    }
  };

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm" aria-label={title} data-testid={`document-explorer-${audience}`}>
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-4 py-3">
        <div>
          <h3 className="text-base font-bold text-slate-950">{title}</h3>
          <p className="text-xs text-slate-600">
            {items.length} fichier(s){toFix ? ` · ${toFix} ${audience === "candidate" ? "à corriger" : "refusé(s)"}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative">
            <span className="sr-only">Rechercher un fichier</span>
            <Search className="pointer-events-none absolute left-2 top-2.5 h-4 w-4 text-slate-400" aria-hidden />
            <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Rechercher…" className="h-9 w-44 rounded-md border border-slate-300 bg-white pl-8 pr-2 text-sm" />
          </label>
          <select aria-label="Filtrer par statut" value={status} onChange={(event) => setStatus(event.target.value as ExplorerStatus | "all")} className="h-9 rounded-md border border-slate-300 bg-white px-2 text-sm">
            <option value="all">Tous les statuts</option>
            <option value="rejected">{audience === "candidate" ? "À corriger" : "Refusés"}</option>
            <option value="pending">{audience === "candidate" ? "En vérification" : "À vérifier"}</option>
            <option value="verified">Validés</option>
          </select>
          <select aria-label="Trier" value={sort} onChange={(event) => setSort(event.target.value as ExplorerSort)} className="h-9 rounded-md border border-slate-300 bg-white px-2 text-sm">
            <option value="recent">Plus récents</option>
            <option value="oldest">Plus anciens</option>
            <option value="name">Nom (A–Z)</option>
            <option value="status">Statut (à traiter d’abord)</option>
          </select>
          <button type="button" onClick={downloadZip} disabled={zipping || visible.every((item) => !item.url)} className="inline-flex h-9 items-center gap-1 rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50"><Archive className="h-4 w-4" />{zipping ? "Préparation…" : "Tout télécharger (ZIP)"}</button>
          <div className="flex overflow-hidden rounded-md border border-slate-300" role="group" aria-label="Affichage">
            <button type="button" aria-pressed={mode === "list"} aria-label="Vue liste" onClick={() => setMode("list")} className={`p-2 ${mode === "list" ? "bg-blue-700 text-white" : "bg-white text-slate-600"}`}><List className="h-4 w-4" /></button>
            <button type="button" aria-pressed={mode === "grid"} aria-label="Vue vignettes" onClick={() => setMode("grid")} className={`p-2 ${mode === "grid" ? "bg-blue-700 text-white" : "bg-white text-slate-600"}`}><LayoutGrid className="h-4 w-4" /></button>
          </div>
        </div>
      </header>

      <div className="grid md:grid-cols-[230px_1fr]">
        <nav aria-label="Dossiers" className="border-b border-slate-200 p-2 md:border-b-0 md:border-r">
          <ul className="flex gap-1 overflow-x-auto md:flex-col md:overflow-visible">
            <li>
              <button type="button" onClick={() => setFolder("all")} aria-current={folder === "all"} className={`flex w-full items-center gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-left text-sm ${folder === "all" ? "bg-blue-50 font-semibold text-blue-900" : "text-slate-700 hover:bg-slate-50"}`}>
                <FolderOpen className="h-4 w-4 shrink-0" /><span className="flex-1">Tous les fichiers</span><span className="text-xs text-slate-500">{items.length}</span>
              </button>
            </li>
            {folders.map((entry) => (
              <li key={entry.id}>
                <button type="button" onClick={() => setFolder(entry.id)} aria-current={folder === entry.id} title={entry.hint} className={`flex w-full items-center gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-left text-sm ${folder === entry.id ? "bg-blue-50 font-semibold text-blue-900" : entry.total ? "text-slate-700 hover:bg-slate-50" : "text-slate-400 hover:bg-slate-50"}`}>
                  <Folder className="h-4 w-4 shrink-0" />
                  <span className="flex-1 truncate">{entry.label}</span>
                  {entry.toFix > 0 && <span className="rounded-full bg-red-100 px-1.5 text-xs font-bold text-red-700" aria-label={`${entry.toFix} à corriger`}>{entry.toFix}</span>}
                  <span className="text-xs text-slate-500">{entry.total}</span>
                </button>
              </li>
            ))}
          </ul>
        </nav>

        <div className="min-h-48 p-3">
          <p className="mb-2 text-xs text-slate-500" aria-live="polite">
            {current ? `${current.label} — ${current.hint}` : "Tous les dossiers"} · {visible.length} résultat(s)
          </p>
          {visible.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">
              {items.length === 0 ? "Aucun fichier pour le moment." : "Aucun fichier ne correspond à ces filtres."}
            </p>
          ) : (
            <ul className={mode === "grid" ? "grid grid-cols-2 gap-3 lg:grid-cols-3" : "space-y-2"}>
              {visible.map((item) => {
                const label = STATUS_LABEL[item.status];
                const Icon = isImage(item) ? ImageIcon : FileText;
                return (
                  <li key={item.key} className={`rounded-xl border border-slate-200 bg-white p-3 ${mode === "grid" ? "flex flex-col gap-2" : "flex flex-wrap items-center gap-3"}`}>
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      <Icon className="mt-0.5 h-5 w-5 shrink-0 text-blue-700" aria-hidden />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-slate-900" title={item.name}>{item.name}</p>
                        <p className="text-xs text-slate-500">
                          {EXPLORER_FOLDERS.find((entry) => entry.id === explorerFolderOf(item, folderOverrides))?.label}{folderOverrides?.[item.key] ? " (rangé à la main)" : ""} · {formatDate(item.date)}
                          {item.sizeBytes ? ` · ${formatExplorerSize(item.sizeBytes)}` : ""}
                          {audience === "admin" && item.origin !== "unknown" ? ` · ${item.origin === "candidate" ? "déposé par le candidat" : "déposé par l’agence"}` : ""}
                        </p>
                        {item.status === "rejected" && item.comment && <p className="mt-1 text-xs text-red-700">{item.comment}</p>}
                      </div>
                    </div>
                    <span className={`shrink-0 rounded-full border px-2 py-0.5 text-xs font-semibold ${label.className}`}>{label[audience]}</span>
                    <DocumentMarkBadge mark={marks?.[item.key]} audience={audience} />
                    <div className="flex shrink-0 items-center gap-1">
                      {item.url ? (
                        <>
                          <button type="button" aria-label={`Aperçu de ${item.name}`} onClick={() => setPreview(item)} className="rounded-md p-2 text-slate-600 hover:bg-slate-100"><Eye className="h-4 w-4" /></button>
                          <a href={item.url} download target="_blank" rel="noopener noreferrer" aria-label={`Télécharger ${item.name}`} className="rounded-md p-2 text-slate-600 hover:bg-slate-100"><Download className="h-4 w-4" /></a>
                        </>
                      ) : (
                        <span className="text-xs text-slate-400">Fichier non disponible</span>
                      )}
                      {onReplace && item.status === "rejected" ? <button type="button" onClick={() => onReplace(item)} className="inline-flex items-center gap-1 rounded-md bg-red-700 px-2 py-1 text-xs font-semibold text-white hover:bg-red-800"><RefreshCw className="h-3 w-3" />Remplacer</button> : null}
                      {onMove ? (
                        <label className="relative inline-flex items-center">
                          <span className="sr-only">Déplacer « {item.name} » vers un dossier</span>
                          <FolderInput className="pointer-events-none absolute left-1.5 h-4 w-4 text-slate-500" aria-hidden />
                          <select
                            aria-label={`Déplacer « ${item.name} »`}
                            value={folderOverrides?.[item.key] ?? ""}
                            onChange={(event) => onMove(item.key, event.target.value ? (event.target.value as ExplorerFolderId) : null)}
                            className="h-8 w-28 appearance-none rounded-md border border-slate-300 bg-white pl-7 pr-1 text-xs text-slate-700"
                          >
                            <option value="">Automatique</option>
                            {EXPLORER_FOLDERS.map((entry) => <option key={entry.id} value={entry.id}>{entry.label}</option>)}
                          </select>
                        </label>
                      ) : null}
                      {renderActions?.(item)}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>

      <DocumentPreviewModal isOpen={Boolean(preview)} onClose={() => setPreview(null)} documentTitle={preview?.name ?? ""} documentUrl={preview?.url ?? ""} />
    </section>
  );
}

export default DocumentExplorer;
