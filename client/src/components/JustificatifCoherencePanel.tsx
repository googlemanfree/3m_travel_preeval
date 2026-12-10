import React, { useState } from "react";
import { AlertTriangle, CheckCircle2, Info, ShieldAlert } from "lucide-react";
import type { CoherenceReport, CoverageState } from "@shared/justificatifCoherence";

const SEVERITY_STYLE = {
  blocking: { box: "border-rose-200 bg-rose-50 text-rose-950", label: "Bloquant", Icon: ShieldAlert },
  warning: { box: "border-amber-200 bg-amber-50 text-amber-950", label: "À vérifier", Icon: AlertTriangle },
  info: { box: "border-sky-200 bg-sky-50 text-sky-950", label: "Information", Icon: Info },
} as const;

const COVERAGE_LABEL: Record<CoverageState, { text: string; className: string }> = {
  verified: { text: "Justifié (pièce validée)", className: "text-emerald-800" },
  pending: { text: "Pièce en vérification", className: "text-amber-800" },
  missing: { text: "Justificatif manquant", className: "text-rose-800" },
  not_declared: { text: "Non déclaré", className: "text-slate-500" },
  orphan: { text: "Pièce sans information déclarée", className: "text-sky-800" },
};

/**
 * Contrôle « informations déclarées ↔ justificatifs déposés » affiché dans la fiche synthèse (en tête de la 360).
 * Réservé à l'administration : jamais imprimé dans le PDF employeur.
 */
export function JustificatifCoherencePanel({ report }: { report: CoherenceReport | null | undefined }) {
  const [showLimits, setShowLimits] = useState(false);
  if (!report) {
    return <p className="mt-3 rounded-lg border border-slate-200 bg-white p-2 text-xs text-slate-600" data-testid="coherence-unavailable">Contrôle des justificatifs momentanément indisponible : vérifiez les pièces manuellement avant validation.</p>;
  }
  const headline = report.status === "blocking"
    ? `${report.counts.blocking} incohérence(s) bloquante(s) : validation et envoi à un employeur bloqués sans motif de levée.`
    : report.status === "warnings"
      ? `${report.counts.warning} point(s) à vérifier avant d’envoyer la fiche.`
      : "Aucune incohérence détectée entre les informations déclarées et les pièces déposées.";
  return <div className="mt-4 rounded-lg border border-slate-200 bg-white p-3" data-testid="coherence-panel" data-status={report.status}>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-xs font-bold uppercase tracking-wide text-slate-600">Contrôle des justificatifs (CV ↔ pièces déposées)</p>
      <p className="text-xs text-slate-500">{report.documentCount} pièce(s) examinée(s)</p>
    </div>
    <p className={`mt-1 flex items-center gap-1 text-sm font-semibold ${report.status === "blocking" ? "text-rose-800" : report.status === "warnings" ? "text-amber-900" : "text-emerald-800"}`} role={report.status === "ok" ? "status" : "alert"}>
      {report.status === "ok" ? <CheckCircle2 className="h-4 w-4" /> : <AlertTriangle className="h-4 w-4" />}{headline}
    </p>

    <div className="mt-2 overflow-x-auto">
      <table className="w-full text-left text-xs" data-testid="coherence-coverage">
        <thead><tr className="text-slate-500"><th className="py-1 pr-2">Rubrique</th><th className="py-1 pr-2">Déclaré</th><th className="py-1 pr-2">Pièces</th><th className="py-1">État</th></tr></thead>
        <tbody>
          {report.coverage.map((row) => <tr key={row.category} className="border-t border-slate-100 align-top">
            <td className="py-1 pr-2 font-semibold text-slate-800">{row.label}</td>
            <td className="py-1 pr-2 text-slate-700">{row.declared}</td>
            <td className="py-1 pr-2 text-slate-700">{row.proofs.length ? row.proofs.join(", ") : "—"}</td>
            <td className={`py-1 font-semibold ${COVERAGE_LABEL[row.state].className}`}>{COVERAGE_LABEL[row.state].text}</td>
          </tr>)}
        </tbody>
      </table>
    </div>

    {report.items.length > 0 && <ul className="mt-3 space-y-1" data-testid="coherence-items">
      {report.items.map((item) => {
        const style = SEVERITY_STYLE[item.severity];
        return <li key={item.id} className={`flex gap-2 rounded-md border p-2 text-xs ${style.box}`} data-severity={item.severity}>
          <style.Icon className="mt-0.5 h-3.5 w-3.5 shrink-0" /><span><strong>{style.label} · </strong>{item.message}</span>
        </li>;
      })}
    </ul>}

    <button type="button" className="mt-2 text-xs font-semibold text-indigo-800 underline" onClick={() => setShowLimits((value) => !value)} aria-expanded={showLimits}>
      {showLimits ? "Masquer" : "Ce que ce contrôle ne peut pas vérifier"}
    </button>
    {showLimits && <ul className="ml-4 mt-1 list-disc text-xs text-slate-600" data-testid="coherence-limits">{report.limits.map((limit) => <li key={limit}>{limit}</li>)}</ul>}
  </div>;
}
