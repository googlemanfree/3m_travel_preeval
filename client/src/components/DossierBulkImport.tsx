import { useMemo, useState } from "react";
import { AlertTriangle, Check, Download, FileSpreadsheet, KeyRound, MessageCircle, X } from "lucide-react";
import { toast } from "sonner";
import { buildImportRows, IMPORT_FIELD_LABELS, IMPORT_TEMPLATE_CSV, MAX_IMPORT_ROWS, parseDelimited, type ImportRow } from "@shared/dossierImport";
import { browserInflate, readXlsxTable } from "@shared/xlsxLite";
import { whatsappLink } from "@shared/candidateRelance";
import { getAdminSessionToken } from "@/lib/adminSession";
import { trpc } from "@/lib/trpc";
import { buildCredentialsMessage } from "@/components/AdminClientHandover";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type Outcome = { line: number; fullName: string; ok: boolean; message: string; folderCode?: string; handover?: string; href?: string | null; password?: string };

const readTable = async (file: File): Promise<string[][]> => {
  if (/\.xlsx$/i.test(file.name)) return readXlsxTable(new Uint8Array(await file.arrayBuffer()), browserInflate);
  if (/\.xls$/i.test(file.name)) throw new Error("Ancien format .xls non pris en charge : enregistrez le fichier au format .xlsx ou CSV.");
  return parseDelimited(await file.text());
};

export function DossierBulkImportDialog({ open, onOpenChange, onImported }: { open: boolean; onOpenChange: (open: boolean) => void; onImported: () => void }) {
  const sessionToken = getAdminSessionToken();
  const utils = trpc.useUtils();
  const importOne = trpc.admin.importAgencyDossier.useMutation();
  const [table, setTable] = useState<string[][] | null>(null);
  const [fileName, setFileName] = useState("");
  const [existing, setExisting] = useState<Set<string>>(new Set());
  const [accessMode, setAccessMode] = useState<"temporary_password" | "invite">("temporary_password");
  const [busy, setBusy] = useState(false);
  const [outcomes, setOutcomes] = useState<Outcome[]>([]);

  const parsed = useMemo(() => (table ? buildImportRows(table, existing) : null), [table, existing]);
  const valid = parsed?.rows.filter((row) => row.errors.length === 0) ?? [];

  const loadFile = async (file: File | undefined) => {
    if (!file) return;
    setOutcomes([]);
    try {
      const next = await readTable(file);
      const emails = Array.from(new Set(next.slice(1, MAX_IMPORT_ROWS + 1).flatMap((cells) => cells.filter((cell) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cell.trim())).slice(0, 1)))).map((email) => email.trim().toLowerCase());
      let keys: string[] = [];
      if (emails.length > 0 && sessionToken) keys = (await utils.adminCandidateManagement.existingDossierKeys.fetch({ sessionToken, emails })).keys;
      setExisting(new Set(keys));
      setTable(next);
      setFileName(file.name);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Fichier illisible.");
    }
  };

  const downloadTemplate = () => {
    const blob = new Blob([`﻿${IMPORT_TEMPLATE_CSV}`], { type: "text/csv;charset=utf-8" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "modele-import-dossiers.csv";
    link.click();
    URL.revokeObjectURL(link.href);
  };

  const run = async () => {
    if (!sessionToken) { toast.error("Session administrateur requise. Reconnectez-vous."); return; }
    if (!window.confirm(`Créer ${valid.length} dossier(s) ? Chaque dossier envoie les mêmes messages que l’import à l’unité (formulaire du pays, WhatsApp, e-mail selon le mode d’accès).`)) return;
    setBusy(true);
    const done: Outcome[] = [];
    for (const row of valid) {
      try {
        const result = await importOne.mutateAsync({
          sessionToken, fullName: row.values.fullName, email: row.values.email, whatsapp: row.values.whatsapp, city: row.values.city,
          destinationCountry: row.resolved!.destination, projectType: row.resolved!.visaType, documentsReceived: row.values.documentsReceived || undefined,
          assignedToAdmin: row.values.assignedToAdmin || undefined, depositDate: row.values.depositDate || undefined, initialPaymentStatus: row.values.initialPaymentStatus, accessMode,
        });
        const creds = result.clientCredentials;
        const handover = creds ? buildCredentialsMessage({ fullName: row.values.fullName, loginEmail: creds.loginEmail, password: creds.temporaryPassword, url: result.clientAccessUrl, expiresAt: creds.expiresAt }) : undefined;
        done.push({ line: row.line, fullName: row.values.fullName, ok: true, message: result.clientAccountCreated ? "Dossier et compte créés" : "Dossier créé", folderCode: result.folderCode, handover, href: handover ? whatsappLink(row.values.whatsapp, handover) : null, password: creds?.temporaryPassword });
      } catch (error) {
        done.push({ line: row.line, fullName: row.values.fullName, ok: false, message: error instanceof Error ? error.message : "Échec" });
      }
      setOutcomes([...done]);
    }
    setBusy(false);
    onImported();
    void utils.adminCandidateManagement.invalidate();
    toast.success(`${done.filter((o) => o.ok).length}/${done.length} dossier(s) créé(s).`);
  };

  const copyAll = async () => {
    const text = outcomes.filter((o) => o.handover).map((o) => o.handover).join("\n\n———\n\n");
    try { await navigator.clipboard.writeText(text); toast.success("Messages copiés."); } catch { toast.error("Copie impossible."); }
  };

  const reset = () => { setTable(null); setFileName(""); setOutcomes([]); setExisting(new Set()); };
  const statusIcon = (row: ImportRow) => row.errors.length ? <X className="h-4 w-4 text-red-700" aria-label="Erreur" /> : row.warnings.length ? <AlertTriangle className="h-4 w-4 text-amber-600" aria-label="Avertissement" /> : <Check className="h-4 w-4 text-emerald-700" aria-label="Valide" />;

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!busy) { if (!next) reset(); onOpenChange(next); } }}>
      <DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto" data-testid="bulk-import-dialog">
        <DialogHeader>
          <DialogTitle>Importer des dossiers depuis un fichier</DialogTitle>
          <DialogDescription>CSV, TSV ou Excel (.xlsx), {MAX_IMPORT_ROWS} lignes au plus. Vous contrôlez chaque ligne avant la création ; rien n’est créé avant votre confirmation.</DialogDescription>
        </DialogHeader>

        {outcomes.length === 0 && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border-2 border-dashed border-blue-300 bg-blue-50/60 px-4 py-3 text-sm font-semibold text-blue-900 focus-within:ring-2 focus-within:ring-blue-500">
                <FileSpreadsheet className="h-5 w-5" aria-hidden="true" />{fileName ? `Fichier : ${fileName}` : "Choisir un fichier"}
                <input type="file" className="sr-only" accept=".csv,.tsv,.txt,.xlsx" data-testid="bulk-import-file" onChange={(event) => { void loadFile(event.target.files?.[0]); event.target.value = ""; }} />
              </label>
              <Button type="button" variant="outline" size="sm" onClick={downloadTemplate} data-testid="bulk-import-template"><Download className="mr-1 h-4 w-4" aria-hidden="true" />Télécharger le modèle</Button>
            </div>
            <p className="text-xs text-slate-600">Colonnes obligatoires : {["fullName", "email", "whatsapp", "destinationCountry", "projectType"].map((field) => IMPORT_FIELD_LABELS[field as keyof typeof IMPORT_FIELD_LABELS]).join(", ")}. Facultatives : ville, pièces remises, conseiller, date de dépôt, paiement.</p>
          </div>
        )}

        {parsed && outcomes.length === 0 && (
          <div className="space-y-3">
            {parsed.missingColumns.length > 0 && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-2 text-sm text-red-900" data-testid="bulk-import-missing">Colonne(s) obligatoire(s) introuvable(s) : {parsed.missingColumns.map((field) => IMPORT_FIELD_LABELS[field]).join(", ")}.</p>}
            {parsed.ignoredColumns.length > 0 && <p className="text-xs text-slate-600">Colonnes ignorées : {parsed.ignoredColumns.join(", ")}.</p>}
            {parsed.truncated && <p className="text-xs text-amber-800">Seules les {MAX_IMPORT_ROWS} premières lignes sont lues : importez le reste dans un second fichier.</p>}
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-left text-xs" data-testid="bulk-import-preview">
                <thead className="bg-slate-50"><tr><th className="px-2 py-2">Ligne</th><th className="px-2 py-2" /><th className="px-2 py-2">Nom</th><th className="px-2 py-2">E-mail</th><th className="px-2 py-2">Pays · procédure</th><th className="px-2 py-2">Remarques</th></tr></thead>
                <tbody>
                  {parsed.rows.map((row) => (
                    <tr key={row.line} className={`border-t ${row.errors.length ? "bg-red-50/60" : ""}`} data-testid="bulk-import-row" data-valid={row.errors.length === 0}>
                      <td className="px-2 py-1.5">{row.line}</td><td className="px-2 py-1.5">{statusIcon(row)}</td>
                      <td className="px-2 py-1.5 font-semibold">{row.values.fullName}</td><td className="px-2 py-1.5">{row.values.email}</td>
                      <td className="px-2 py-1.5">{row.resolved ? `${row.resolved.destination} · ${row.resolved.visaType}` : `${row.values.destinationCountry} · ${row.values.projectType}`}</td>
                      <td className="px-2 py-1.5 text-red-800">{[...row.errors, ...row.warnings].join(" ")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <fieldset className="space-y-1 text-sm">
              <legend className="font-semibold text-slate-900">Accès du client</legend>
              <label className="flex items-center gap-2"><input type="radio" name="bulk-access" checked={accessMode === "temporary_password"} onChange={() => setAccessMode("temporary_password")} />Mot de passe provisoire (affiché une seule fois, à remettre par WhatsApp)</label>
              <label className="flex items-center gap-2"><input type="radio" name="bulk-access" checked={accessMode === "invite"} onChange={() => setAccessMode("invite")} />Lien d’activation envoyé par e-mail</label>
            </fieldset>
            <div className="flex flex-wrap items-center gap-3">
              <Button type="button" className="bg-blue-700 text-white hover:bg-blue-800" disabled={busy || valid.length === 0 || parsed.missingColumns.length > 0} onClick={run} data-testid="bulk-import-run">
                {busy ? "Création en cours…" : `Créer ${valid.length} dossier(s)`}
              </Button>
              <span className="text-xs text-slate-600">{parsed.rows.length - valid.length} ligne(s) ignorée(s) pour erreur.</span>
              <button type="button" className="text-xs text-blue-800 underline" onClick={reset}>Choisir un autre fichier</button>
            </div>
          </div>
        )}

        {outcomes.length > 0 && (
          <div className="space-y-3" data-testid="bulk-import-results">
            <p className="text-sm font-semibold">{outcomes.filter((o) => o.ok).length} créé(s) sur {valid.length}{busy ? " — en cours…" : ""}</p>
            {outcomes.some((o) => o.password) && (
              <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3">
                <p className="flex items-center gap-2 text-sm font-bold text-amber-950"><KeyRound className="h-4 w-4" aria-hidden="true" />Mots de passe provisoires : affichés une seule fois</p>
                <p className="text-xs text-amber-900">Ils ne sont enregistrés nulle part en clair. Envoyez-les maintenant (un bouton WhatsApp par client) ou copiez tous les messages.</p>
                <Button type="button" size="sm" variant="outline" onClick={copyAll}>Copier tous les messages</Button>
              </div>
            )}
            <ul className="space-y-1">
              {outcomes.map((outcome) => (
                <li key={outcome.line} className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 p-2 text-sm" data-testid="bulk-import-outcome" data-ok={outcome.ok}>
                  {outcome.ok ? <Check className="h-4 w-4 text-emerald-700" aria-label="Créé" /> : <X className="h-4 w-4 text-red-700" aria-label="Échec" />}
                  <span className="min-w-0 flex-1 truncate"><strong>{outcome.fullName}</strong> · ligne {outcome.line} · {outcome.folderCode ? `${outcome.folderCode} · ` : ""}{outcome.message}</span>
                  {outcome.href && <Button asChild size="sm" className="bg-green-600 text-white hover:bg-green-700"><a href={outcome.href} target="_blank" rel="noopener noreferrer"><MessageCircle className="mr-1 h-4 w-4" aria-hidden="true" />WhatsApp</a></Button>}
                </li>
              ))}
            </ul>
            {!busy && <Button type="button" onClick={() => { reset(); onOpenChange(false); }}>Terminer</Button>}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
