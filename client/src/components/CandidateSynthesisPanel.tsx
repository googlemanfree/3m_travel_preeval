import React, { useState } from "react";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle2, ClipboardCopy, ExternalLink, FileCheck2, Printer, Eye } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { synthesisToText, type CandidateSynthesis, type CandidateSynthesisView } from "@shared/candidateSynthesis";

const READINESS_STYLE: Record<CandidateSynthesis["readiness"]["level"], string> = {
  a_completer: "border-amber-300 bg-amber-50 text-amber-900",
  en_verification: "border-blue-300 bg-blue-50 text-blue-900",
  pret_revue: "border-emerald-300 bg-emerald-50 text-emerald-900",
};
const PIECE_STYLE: Record<string, string> = {
  verified: "border-emerald-200 bg-emerald-50 text-emerald-800",
  received: "border-blue-200 bg-blue-50 text-blue-800",
  missing: "border-slate-200 bg-slate-50 text-slate-700",
  replace: "border-rose-200 bg-rose-50 text-rose-800",
};

const escapeHtml = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Synthèse du dossier : déclaré ↔ pièces attendues pour ce pays et ce visa ↔ pièces reçues. Lecture seule : rien n'est envoyé au candidat. */
export function CandidateSynthesisPanel({ synthesis, candidatePreview }: { synthesis: CandidateSynthesis; candidatePreview?: CandidateSynthesisView | null }) {
  const [showCandidate, setShowCandidate] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(synthesisToText(synthesis));
      toast.success("Synthèse copiée.");
    } catch {
      toast.error("Copie impossible : sélectionnez le texte à la main.");
    }
  };
  const print = () => {
    const popup = window.open("", "_blank", "noopener,noreferrer,width=800,height=900");
    if (!popup) { toast.error("Autorisez les fenêtres pour imprimer."); return; }
    popup.document.write(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${escapeHtml(synthesis.title)}</title><style>body{font:13px/1.5 system-ui,sans-serif;margin:24px;color:#0f172a}pre{white-space:pre-wrap;font:inherit}</style></head><body><pre>${escapeHtml(synthesisToText(synthesis))}</pre></body></html>`);
    popup.document.close();
    popup.focus();
    popup.print();
  };
  const { documents, profile } = synthesis;
  return (
    <section className="rounded-2xl border border-indigo-200 bg-white p-4 shadow-sm lg:p-5" data-testid="candidate-synthesis" aria-label="Synthèse du dossier">
      <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-indigo-700"><FileCheck2 className="h-4 w-4" aria-hidden="true" /> Synthèse du dossier</p>
          <h4 className="mt-1 text-lg font-bold text-slate-950">{synthesis.country} <span className="font-normal text-slate-600">· {synthesis.visaLabel}</span></h4>
          {synthesis.procedureKindLabel && <p className="text-xs text-slate-500">{synthesis.procedureKindLabel}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" size="sm" onClick={copy}><ClipboardCopy className="mr-1 h-4 w-4" aria-hidden="true" /> Copier</Button>
          <Button type="button" variant="outline" size="sm" onClick={print}><Printer className="mr-1 h-4 w-4" aria-hidden="true" /> Imprimer</Button>
        </div>
      </div>

      <div className={`mt-4 rounded-xl border p-3 ${READINESS_STYLE[synthesis.readiness.level]}`} data-testid="synthesis-readiness" data-level={synthesis.readiness.level}>
        <p className="text-sm font-bold">Niveau de préparation : {synthesis.readiness.label}</p>
        <p className="mt-0.5 text-sm">{synthesis.readiness.detail}</p>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <div data-testid="synthesis-profile">
          <h5 className="flex items-center justify-between text-sm font-semibold text-slate-900">Profil déclaré <Badge variant="outline">{profile.percent}%</Badge></h5>
          {profile.rows.length > 0 && (
            <dl className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-100 text-sm">
              {profile.rows.map((row) => (
                <div key={row.label} className="flex justify-between gap-3 px-3 py-1.5">
                  <dt className="text-slate-600">{row.label}</dt>
                  <dd className={row.value ? "text-right font-medium text-slate-900" : "text-right italic text-amber-700"}>{row.value ?? "non renseigné"}</dd>
                </div>
              ))}
            </dl>
          )}
          {profile.answers.length > 0 && (
            <details className="mt-2 text-sm">
              <summary className="cursor-pointer font-medium text-indigo-700">Réponses propres au parcours ({profile.answers.length})</summary>
              <ul className="mt-1 space-y-1 text-slate-700">{profile.answers.map((item) => <li key={item.question}><span className="text-slate-500">{item.question} :</span> {item.answer}</li>)}</ul>
            </details>
          )}
          {profile.missing.length > 0 && <p className="mt-2 text-sm text-amber-800">À compléter : {profile.missing.join(", ")}.</p>}
        </div>

        <div data-testid="synthesis-documents">
          <h5 className="flex items-center justify-between text-sm font-semibold text-slate-900">Pièces attendues pour ce pays et ce visa <Badge variant="outline">{documents.verified + documents.received}/{documents.total}</Badge></h5>
          {documents.pieces.length === 0 ? <p className="mt-2 text-sm text-slate-500">Liste de pièces non définie pour cette procédure.</p> : (
            <ul className="mt-2 space-y-1.5 text-sm">
              {documents.pieces.map((piece) => (
                <li key={piece.label} className="flex items-start justify-between gap-2 rounded-lg border border-slate-100 px-3 py-1.5">
                  <span className="min-w-0 text-slate-800">{piece.label}</span>
                  <span className={`shrink-0 rounded-full border px-2 py-0.5 text-xs font-semibold ${PIECE_STYLE[piece.state]}`}>{piece.stateLabel}</span>
                </li>
              ))}
            </ul>
          )}
          {documents.laterSteps > 0 && <p className="mt-2 text-xs text-slate-500">+ {documents.laterSteps} élément(s) des étapes ultérieures du parcours (rendez-vous, notification officielle…), non comptés ci-dessus.</p>}
        </div>
      </div>

      {synthesis.issues.length > 0 && (
        <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50/60 p-3" data-testid="synthesis-issues">
          <h5 className="flex items-center gap-2 text-sm font-semibold text-amber-900"><AlertTriangle className="h-4 w-4" aria-hidden="true" /> Points à clarifier avec le candidat</h5>
          <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm text-amber-900">{synthesis.issues.map((issue) => <li key={issue.code}>{issue.message}</li>)}</ul>
        </div>
      )}

      <div className="mt-4" data-testid="synthesis-actions">
        <h5 className="flex items-center gap-2 text-sm font-semibold text-slate-900"><CheckCircle2 className="h-4 w-4 text-indigo-700" aria-hidden="true" /> Prochaines actions conseiller</h5>
        <ol className="mt-1.5 space-y-1.5 text-sm">
          {synthesis.actions.map((action) => (
            <li key={`${action.priority}-${action.label}`} className="rounded-lg border border-slate-100 px-3 py-1.5"><span className="font-semibold text-slate-900">{action.priority}. {action.label}</span><span className="block text-slate-600">{action.reason}</span></li>
          ))}
        </ol>
      </div>

      {synthesis.officialSources.length > 0 && (
        <p className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
          <span className="font-semibold">Sources officielles :</span>
          {synthesis.officialSources.slice(0, 4).map((source) => <a key={source.url} href={source.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-blue-800 underline">{source.label}<ExternalLink className="h-3 w-3" aria-hidden="true" /></a>)}
        </p>
      )}

      {candidatePreview && (
        <div className="mt-4 rounded-xl border border-dashed border-slate-300 p-3" data-testid="synthesis-candidate-preview">
          <button type="button" onClick={() => setShowCandidate((value) => !value)} aria-expanded={showCandidate} className="flex items-center gap-2 text-sm font-semibold text-slate-800">
            <Eye className="h-4 w-4" aria-hidden="true" /> Aperçu de la version candidat (non publiée)
          </button>
          {showCandidate && (
            <div className="mt-2 space-y-2 text-sm text-slate-700">
              <p className="font-medium text-slate-900">{candidatePreview.headline}</p>
              {candidatePreview.received.length > 0 && <p><span className="font-semibold">Reçues :</span> {candidatePreview.received.join(", ")}.</p>}
              {candidatePreview.toProvide.length > 0 && <p><span className="font-semibold">À fournir :</span> {candidatePreview.toProvide.map((item) => item.label).join(", ")}.</p>}
              {candidatePreview.toUpdate.length > 0 && <p><span className="font-semibold">À mettre à jour :</span> {candidatePreview.toUpdate.join(", ")}.</p>}
              {candidatePreview.infoToComplete.length > 0 && <p><span className="font-semibold">Informations à compléter :</span> {candidatePreview.infoToComplete.join(", ")}.</p>}
              <p><span className="font-semibold">Prochaine étape :</span> {candidatePreview.nextStep}</p>
              <p className="text-xs text-slate-500">{candidatePreview.disclaimer}</p>
            </div>
          )}
        </div>
      )}
      <p className="mt-4 text-xs text-slate-500">{synthesis.disclaimer}</p>
    </section>
  );
}
