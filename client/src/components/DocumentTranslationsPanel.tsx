import React, { useMemo, useState } from "react";
import { CheckCircle2, Download, FileUp, Languages, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { fileToBase64, type CrmRequirement } from "@/lib/requirementsCrm";
import {
  EDITABLE_TRANSLATION_STATUSES,
  TRANSLATED_TEXT_MAX,
  TRANSLATION_LANGUAGES,
  TRANSLATION_LANGUAGE_LABELS,
  TRANSLATION_STATUS_LABELS,
  languageLabel,
  type TranslationLanguage,
  type TranslationStatus,
} from "@shared/documentTranslation";

const STATUS_STYLES: Record<TranslationStatus, string> = {
  a_traduire: "bg-amber-50 text-amber-900 border-amber-200",
  en_cours: "bg-blue-50 text-blue-900 border-blue-200",
  traduit: "bg-indigo-50 text-indigo-900 border-indigo-200",
  verifie: "bg-emerald-50 text-emerald-900 border-emerald-200",
};

const MAX_FILE_BYTES = 8 * 1024 * 1024;
const selectClass = "h-9 w-full rounded-md border border-slate-200 bg-white px-2 text-sm";

type Translation = {
  id: number;
  requirementId: number | null;
  documentType: string;
  sourceLanguage: string;
  targetLanguage: string;
  status: string;
  certified: boolean;
  translatedText: string | null;
  translatedFileName: string | null;
  hasFile: boolean;
  translatorName: string | null;
  note: string | null;
  validatedByName: string | null;
  validatedAt: string | Date | null;
  updatedAt: string | Date | null;
};

type Draft = {
  translationId?: number;
  requirementId?: number;
  documentType: string;
  targetLanguage: TranslationLanguage;
  status: (typeof EDITABLE_TRANSLATION_STATUSES)[number];
  certified: boolean;
  translatedText: string;
  translatorName: string;
  note: string;
};

const emptyDraft = (requirement?: CrmRequirement): Draft => ({
  requirementId: requirement?.id,
  documentType: requirement?.documentType ?? "",
  targetLanguage: "de",
  status: "a_traduire",
  certified: false,
  translatedText: "",
  translatorName: "",
  note: "",
});

const formatDate = (value: string | Date | null | undefined) => (value ? new Date(value).toLocaleDateString("fr-FR") : "");

type Props = { sessionToken: string; candidateId: string; requirements: CrmRequirement[] };

/**
 * Traduction des pièces du dossier : une ligne par pièce et par langue, avec statut, texte ou fichier traduit, traducteur
 * et validation par un administrateur. La fiche synthèse ne reprend que la mention « vérifiée » ou « traduite ».
 */
export default function DocumentTranslationsPanel({ sessionToken, candidateId, requirements }: Props) {
  const list = trpc.documentTranslations.list.useQuery({ sessionToken, candidateId }, { enabled: Boolean(sessionToken && candidateId) });
  const translations = (list.data?.translations ?? []) as Translation[];
  const [draft, setDraft] = useState<Draft | null>(null);
  const [viewing, setViewing] = useState<Translation | null>(null);
  const [uploadingId, setUploadingId] = useState<number | null>(null);

  const refresh = () => { void list.refetch(); };
  const failed = (error: { message?: string }) => toast.error(error.message || "L’action n’a pas pu être enregistrée.");
  const save = trpc.documentTranslations.save.useMutation({ onSuccess: (result) => { toast.success(result.status === "verifie" ? "Traduction enregistrée (toujours vérifiée)." : "Traduction enregistrée."); setDraft(null); refresh(); }, onError: failed });
  const upload = trpc.documentTranslations.uploadFile.useMutation({ onSuccess: () => { toast.success("Fichier traduit déposé : à valider."); refresh(); }, onError: failed, onSettled: () => setUploadingId(null) });
  const validate = trpc.documentTranslations.validate.useMutation({ onSuccess: (result) => { toast.success(`Traduction vérifiée par ${result.validatedByName}.`); refresh(); }, onError: failed });
  const fileUrl = trpc.documentTranslations.fileUrl.useMutation({ onSuccess: (result) => window.open(result.url, "_blank", "noopener,noreferrer"), onError: failed });
  const remove = trpc.documentTranslations.remove.useMutation({ onSuccess: () => { toast.success("Traduction supprimée."); refresh(); }, onError: failed });

  const counts = useMemo(() => {
    const result: Record<TranslationStatus, number> = { a_traduire: 0, en_cours: 0, traduit: 0, verifie: 0 };
    for (const row of translations) if (row.status in result) result[row.status as TranslationStatus] += 1;
    return result;
  }, [translations]);

  const edit = (row: Translation) => setDraft({
    translationId: row.id,
    requirementId: row.requirementId ?? undefined,
    documentType: row.documentType,
    targetLanguage: (TRANSLATION_LANGUAGES as readonly string[]).includes(row.targetLanguage) ? (row.targetLanguage as TranslationLanguage) : "de",
    status: row.status === "verifie" ? "traduit" : ((EDITABLE_TRANSLATION_STATUSES as readonly string[]).includes(row.status) ? (row.status as Draft["status"]) : "a_traduire"),
    certified: row.certified,
    translatedText: row.translatedText ?? "",
    translatorName: row.translatorName ?? "",
    note: row.note ?? "",
  });

  const submit = () => {
    if (!draft) return;
    if (draft.documentType.trim().length < 2) { toast.error("Indiquez la pièce à traduire."); return; }
    save.mutate({ sessionToken, candidateId, ...draft, documentType: draft.documentType.trim() });
  };

  const onFile = async (row: Translation, file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) { toast.error("Fichier trop lourd (8 Mo maximum)."); return; }
    setUploadingId(row.id);
    try {
      upload.mutate({ sessionToken, candidateId, translationId: row.id, fileName: file.name, base64: await fileToBase64(file) });
    } catch (error) {
      setUploadingId(null);
      toast.error(error instanceof Error ? error.message : "Le fichier n’a pas pu être lu.");
    }
  };

  return (
    <section className="rounded-xl border bg-white p-4" data-testid="document-translations">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h4 className="flex items-center gap-2 font-semibold text-slate-900"><Languages className="h-4 w-4 text-indigo-700" />Traductions des pièces</h4>
          <p className="mt-1 text-sm text-slate-600">Suivez la traduction de chaque pièce (diplôme, attestation…) avant l’envoi à une agence ou un employeur. La fiche synthèse indique seulement « Traduction vérifiée par 3M » ou « Traduite », jamais le texte ni le fichier.</p>
        </div>
        <Button type="button" size="sm" onClick={() => setDraft(emptyDraft())} data-testid="document-translation-add"><Plus className="mr-1 h-4 w-4" />Ajouter une traduction</Button>
      </div>

      {translations.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2 text-xs">
          {(Object.keys(counts) as TranslationStatus[]).map((status) => <span key={status} className={`rounded-full border px-2 py-0.5 font-semibold ${STATUS_STYLES[status]}`}>{TRANSLATION_STATUS_LABELS[status]} : {counts[status]}</span>)}
        </div>
      )}

      <div className="mt-3 space-y-2">
        {list.isLoading ? <p className="text-sm text-slate-500">Chargement…</p> : translations.length === 0 ? (
          <p className="text-sm text-slate-500">Aucune traduction suivie pour ce dossier. Ajoutez les pièces à traduire (par exemple le diplôme vers l’allemand pour le Luxembourg).</p>
        ) : translations.map((row) => {
          const status = (row.status in STATUS_STYLES ? row.status : "a_traduire") as TranslationStatus;
          return (
            <div key={row.id} className="flex flex-col gap-2 rounded-lg border border-slate-100 bg-slate-50 p-3 sm:flex-row sm:items-center sm:justify-between" data-testid="document-translation-row">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900">{row.documentType} <span className="font-normal text-slate-600">→ {languageLabel(row.targetLanguage)}</span>{row.certified && <span className="ml-2 rounded bg-white px-1.5 py-0.5 text-[11px] font-semibold text-indigo-800">Assermentée</span>}</p>
                <p className="text-xs text-slate-500">
                  {row.translatorName ? `Traduit par ${row.translatorName}` : "Traducteur non renseigné"}
                  {row.hasFile ? ` · Fichier : ${row.translatedFileName ?? "traduction"}` : ""}
                  {row.translatedText ? " · Texte saisi" : ""}
                  {status === "verifie" && row.validatedByName ? ` · Vérifiée par ${row.validatedByName} le ${formatDate(row.validatedAt)}` : ""}
                </p>
                {row.note && <p className="mt-1 text-xs text-slate-600">{row.note}</p>}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${STATUS_STYLES[status]}`}>{TRANSLATION_STATUS_LABELS[status]}</span>
                {row.translatedText && <Button type="button" size="sm" variant="outline" onClick={() => setViewing(row)}>Lire</Button>}
                {row.hasFile && <Button type="button" size="sm" variant="outline" disabled={fileUrl.isPending} onClick={() => fileUrl.mutate({ sessionToken, candidateId, translationId: row.id })}><Download className="mr-1 h-4 w-4" />Fichier</Button>}
                <label className="inline-flex h-9 cursor-pointer items-center rounded-md border border-slate-200 bg-white px-3 text-sm font-medium text-slate-800 hover:bg-slate-100">
                  <FileUp className="mr-1 h-4 w-4" />{uploadingId === row.id ? "Envoi…" : row.hasFile ? "Remplacer" : "Déposer"}
                  <input type="file" accept="application/pdf,image/jpeg,image/png" className="sr-only" disabled={uploadingId !== null} onChange={(event) => { void onFile(row, event.target.files?.[0]); event.target.value = ""; }} />
                </label>
                <Button type="button" size="sm" variant="outline" onClick={() => edit(row)}><Pencil className="mr-1 h-4 w-4" />Modifier</Button>
                {status !== "verifie" && (row.translatedText || row.hasFile) && (
                  <Button type="button" size="sm" className="bg-emerald-700 hover:bg-emerald-800" disabled={validate.isPending} onClick={() => validate.mutate({ sessionToken, candidateId, translationId: row.id })} data-testid="document-translation-validate"><CheckCircle2 className="mr-1 h-4 w-4" />Valider</Button>
                )}
                <Button type="button" size="sm" variant="ghost" aria-label="Supprimer la traduction" disabled={remove.isPending} onClick={() => { if (window.confirm(`Supprimer la traduction « ${row.documentType} » (${languageLabel(row.targetLanguage)}) ?`)) remove.mutate({ sessionToken, candidateId, translationId: row.id }); }}><Trash2 className="h-4 w-4" /></Button>
              </div>
            </div>
          );
        })}
      </div>

      <Dialog open={draft !== null} onOpenChange={(open) => { if (!open) setDraft(null); }}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{draft?.translationId ? "Modifier la traduction" : "Ajouter une traduction"}</DialogTitle>
            <DialogDescription>« Vérifié » s’obtient avec le bouton Valider, une fois le texte ou le fichier traduit ajouté. Modifier le texte d’une traduction vérifiée la renvoie à la validation.</DialogDescription>
          </DialogHeader>
          {draft && (
            <div className="grid gap-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="grid gap-1">
                  <Label htmlFor="translation-piece">Pièce</Label>
                  {requirements.length > 0 && !draft.translationId ? (
                    <select id="translation-piece" className={selectClass} value={draft.requirementId ?? ""} onChange={(event) => { const requirement = requirements.find((item) => item.id === Number(event.target.value)); setDraft({ ...draft, requirementId: requirement?.id, documentType: requirement?.documentType ?? "" }); }}>
                      <option value="">Autre pièce (saisir ci-dessous)</option>
                      {requirements.map((requirement) => <option key={requirement.id} value={requirement.id}>{requirement.documentType}</option>)}
                    </select>
                  ) : null}
                  {(!draft.requirementId || draft.translationId) && <Input id={requirements.length > 0 && !draft.translationId ? "translation-piece-free" : "translation-piece"} value={draft.documentType} maxLength={100} placeholder="Ex. Diplôme de licence" onChange={(event) => setDraft({ ...draft, documentType: event.target.value })} />}
                </div>
                <div className="grid gap-1">
                  <Label htmlFor="translation-language">Langue cible</Label>
                  <select id="translation-language" className={selectClass} value={draft.targetLanguage} onChange={(event) => setDraft({ ...draft, targetLanguage: event.target.value as TranslationLanguage })}>
                    {TRANSLATION_LANGUAGES.map((code) => <option key={code} value={code}>{TRANSLATION_LANGUAGE_LABELS[code]}</option>)}
                  </select>
                </div>
                <div className="grid gap-1">
                  <Label htmlFor="translation-status">Statut</Label>
                  <select id="translation-status" className={selectClass} value={draft.status} onChange={(event) => setDraft({ ...draft, status: event.target.value as Draft["status"] })}>
                    {EDITABLE_TRANSLATION_STATUSES.map((status) => <option key={status} value={status}>{TRANSLATION_STATUS_LABELS[status]}</option>)}
                  </select>
                </div>
                <div className="grid gap-1">
                  <Label htmlFor="translation-translator">Traducteur</Label>
                  <Input id="translation-translator" value={draft.translatorName} maxLength={255} placeholder="Ex. traducteur assermenté, équipe 3M" onChange={(event) => setDraft({ ...draft, translatorName: event.target.value })} />
                </div>
              </div>
              <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={draft.certified} onChange={(event) => setDraft({ ...draft, certified: event.target.checked })} />Traduction assermentée (certifiée par un traducteur juré)</label>
              <div className="grid gap-1">
                <Label htmlFor="translation-text">Texte traduit (facultatif si un fichier est déposé)</Label>
                <Textarea id="translation-text" rows={8} maxLength={TRANSLATED_TEXT_MAX} value={draft.translatedText} onChange={(event) => setDraft({ ...draft, translatedText: event.target.value })} />
                <p className="text-xs text-slate-500">Le fichier traduit (PDF, JPG, PNG) se dépose depuis la ligne de la traduction, après l’enregistrement.</p>
              </div>
              <div className="grid gap-1">
                <Label htmlFor="translation-note">Note interne</Label>
                <Input id="translation-note" value={draft.note} maxLength={1000} onChange={(event) => setDraft({ ...draft, note: event.target.value })} />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setDraft(null)}>Annuler</Button>
            <Button type="button" disabled={save.isPending} onClick={submit}>{save.isPending ? "Enregistrement…" : "Enregistrer"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={viewing !== null} onOpenChange={(open) => { if (!open) setViewing(null); }}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{viewing?.documentType} → {viewing ? languageLabel(viewing.targetLanguage) : ""}</DialogTitle>
            <DialogDescription>Texte traduit, usage interne. Il n’est jamais imprimé dans la fiche synthèse.</DialogDescription>
          </DialogHeader>
          <pre className="max-h-[60vh] overflow-auto whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-sm text-slate-800">{viewing?.translatedText}</pre>
        </DialogContent>
      </Dialog>
    </section>
  );
}
