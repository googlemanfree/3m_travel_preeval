import { useState } from "react";
import { AlertTriangle, Check, ChevronLeft, ChevronRight, ListChecks, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { trpc } from "@/lib/trpc";
import { OFFICIAL_DEADLINES, OFFICIAL_DEADLINE_KINDS, suggestOfficialDueOn, type OfficialDeadlineKind } from "@shared/officialDeadlines";

type Props = { sessionToken: string; dossier: string };

const DEADLINE_TONE: Record<string, string> = { overdue: "border-rose-200 bg-rose-50 text-rose-800", soon: "border-amber-200 bg-amber-50 text-amber-900", later: "border-slate-200 bg-slate-50 text-slate-700", done: "border-emerald-200 bg-emerald-50 text-emerald-800" };
const DEADLINE_LABEL: Record<string, string> = { overdue: "Dépassée", soon: "Bientôt", later: "À venir", done: "Faite" };
const daysLeftLabel = (days: number | null | undefined) => (days === null || days === undefined ? "" : days < 0 ? `dépassée de ${-days} j` : days === 0 ? "aujourd'hui" : `J-${days}`);
const SEVERITY_TONE: Record<string, string> = { high: "border-rose-200 bg-rose-50 text-rose-900", medium: "border-amber-200 bg-amber-50 text-amber-900", low: "border-slate-200 bg-slate-50 text-slate-700" };

/** Circuit de la procédure d'un dossier : étapes métier, conditions de passage (dérogation motivée), éléments, étapes du pays, échéances, cohérence. */
export default function AdminProcedureCircuitPanel({ sessionToken, dossier }: Props) {
  const utils = trpc.useUtils();
  const query = trpc.adminProcedureCircuit.state.useQuery({ sessionToken, dossier }, { enabled: Boolean(sessionToken), retry: 1 });
  const refresh = () => utils.adminProcedureCircuit.state.invalidate({ sessionToken, dossier });
  const onError = (error: { message: string }) => toast.error(error.message.replace(/^CONDITIONS_NON_REMPLIES:\s*/, ""));
  const move = trpc.adminProcedureCircuit.move.useMutation({ onSuccess: async () => { setOverride(""); setNeedsOverride(false); setBackNote(""); setBackOpen(false); await refresh(); toast.success("Étape mise à jour"); }, onError: (error) => { if (error.message.startsWith("CONDITIONS_NON_REMPLIES")) setNeedsOverride(true); onError(error); } });
  const marker = trpc.adminProcedureCircuit.setMarker.useMutation({ onSuccess: refresh, onError });
  const countryStep = trpc.adminProcedureCircuit.setCountryStep.useMutation({ onSuccess: async () => { setProofFor(null); setProof(""); await refresh(); }, onError });
  const addDeadline = trpc.adminProcedureCircuit.addDeadline.useMutation({ onSuccess: async () => { setDeadlineLabel(""); setDeadlineDate(""); setDeadlineEvent(""); await refresh(); }, onError });
  const updateDeadline = trpc.adminProcedureCircuit.updateDeadline.useMutation({ onSuccess: refresh, onError });
  const afterTasks = trpc.adminProcedureCircuit.createAfterDecisionTasks.useMutation({ onSuccess: (result) => toast.success(result.created > 0 ? `${result.created} tâche(s) créée(s) pour ${result.caseNumber}` : "Les tâches de l'après-décision existent déjà."), onError });

  const [needsOverride, setNeedsOverride] = useState(false);
  const [override, setOverride] = useState("");
  const [backOpen, setBackOpen] = useState(false);
  const [backNote, setBackNote] = useState("");
  const [proofFor, setProofFor] = useState<string | null>(null);
  const [proof, setProof] = useState("");
  const [deadlineLabel, setDeadlineLabel] = useState("");
  const [deadlineDate, setDeadlineDate] = useState("");
  const [deadlineKind, setDeadlineKind] = useState<OfficialDeadlineKind>("invitation");
  const [deadlineEvent, setDeadlineEvent] = useState("");

  if (query.isLoading) return <p className="text-sm text-slate-500">Chargement du circuit…</p>;
  if (query.error) return <p className="text-sm text-rose-700" role="alert">Circuit indisponible : {query.error.message}</p>;
  const state = query.data;
  if (!state) return null;
  if (!state.view) {
    return (
      <section className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950" data-testid="procedure-circuit-unqualified">
        <p className="font-semibold">Circuit non disponible : procédure non qualifiée.</p>
        <p className="mt-1">Précisez le pays et le type de visa du dossier pour obtenir les étapes, conditions et échéances de sa procédure.</p>
      </section>
    );
  }
  const view = state.view;
  const previous = view.currentIndex > 0 ? view.steps[view.currentIndex - 1] : null;
  const current = view.steps[view.currentIndex];
  const canCreateAfterTasks = current.stage === "decided" || current.stage === "after";

  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm lg:p-5" data-testid="procedure-circuit-panel" aria-label="Circuit de la procédure">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge className="border-indigo-200 bg-indigo-50 text-indigo-800">Circuit de la procédure</Badge>
            <Badge className="border-slate-200 bg-slate-50 text-slate-700">{state.procedureLabel}</Badge>
          </div>
          <h4 className="mt-2 text-lg font-bold text-slate-950">Étape {view.currentIndex + 1} sur {view.total} : {current.label}</h4>
          {state.enteredAt ? <p className="text-xs text-slate-500">Depuis le {new Date(state.enteredAt).toLocaleDateString("fr-FR", { dateStyle: "long" })}</p> : null}
        </div>
        {canCreateAfterTasks ? (
          <Button type="button" variant="outline" size="sm" disabled={afterTasks.isPending} onClick={() => afterTasks.mutate({ sessionToken, dossier })} data-testid="circuit-after-tasks">
            <ListChecks className="mr-1 h-4 w-4" />Créer les tâches de l'après-décision
          </Button>
        ) : null}
      </div>

      {state.findings.length > 0 ? (
        <ul className="space-y-2" data-testid="circuit-findings">
          {state.findings.map((finding) => (
            <li key={finding.code} className={`flex items-start gap-2 rounded-lg border p-2 text-sm ${SEVERITY_TONE[finding.severity] ?? SEVERITY_TONE.low}`}>
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /><span>{finding.message}</span>
            </li>
          ))}
        </ul>
      ) : null}

      <ol className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3" data-testid="circuit-steps">
        {view.steps.map((step, index) => (
          <li key={step.key} data-state={step.state} className={`rounded-xl border p-3 text-sm ${step.state === "done" ? "border-emerald-200 bg-emerald-50" : step.state === "current" ? "border-indigo-300 bg-indigo-50 shadow-sm" : "border-slate-200 bg-white"}`}>
            <p className="flex items-center gap-2 font-semibold text-slate-900">{step.state === "done" ? <Check className="h-4 w-4 text-emerald-600" aria-hidden="true" /> : <span className="flex h-4 w-4 items-center justify-center rounded-full border text-[10px]">{index + 1}</span>}{step.label}</p>
            {step.markers.map((item) => (
              <label key={item.key} className="mt-2 flex items-start gap-2 text-xs text-slate-700">
                <input type="checkbox" className="mt-0.5" checked={item.done} disabled={marker.isPending} onChange={(event) => marker.mutate({ sessionToken, dossier, key: item.key, done: event.target.checked })} />
                <span>{item.label}</span>
              </label>
            ))}
          </li>
        ))}
      </ol>

      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3" data-testid="circuit-next">
        {view.next ? (
          <>
            <p className="text-sm font-semibold text-slate-900">Étape suivante : {view.next.label}</p>
            {view.next.gates.length > 0 ? (
              <ul className="mt-2 space-y-1 text-sm">
                {view.next.gates.map((gate) => <li key={gate.gate} className={gate.ok ? "text-emerald-800" : "text-rose-800"}>{gate.ok ? "✓" : "✗"} {gate.label}</li>)}
              </ul>
            ) : <p className="mt-1 text-xs text-slate-600">Aucune condition particulière pour entrer dans cette étape.</p>}
            {needsOverride || view.next.blocked ? (
              <div className="mt-3 space-y-2">
                <Textarea value={override} onChange={(event) => setOverride(event.target.value)} rows={2} maxLength={500} placeholder="Motif de la dérogation (10 caractères minimum) — conservé au journal d'audit" data-testid="circuit-override-reason" />
              </div>
            ) : null}
            <div className="mt-3 flex flex-wrap gap-2">
              <Button type="button" size="sm" className="bg-indigo-700 text-white hover:bg-indigo-800" disabled={move.isPending || ((needsOverride || view.next.blocked) && override.trim().length < 10)}
                onClick={() => move.mutate({ sessionToken, dossier, toKey: view.next!.key, overrideReason: override.trim() || undefined })} data-testid="circuit-advance">
                <ChevronRight className="mr-1 h-4 w-4" />{view.next.blocked ? "Passer avec dérogation" : "Passer à cette étape"}
              </Button>
              {previous ? <Button type="button" size="sm" variant="outline" onClick={() => setBackOpen((value) => !value)}><ChevronLeft className="mr-1 h-4 w-4" />Revenir à « {previous.label} »</Button> : null}
            </div>
          </>
        ) : (
          <>
            <p className="text-sm font-semibold text-slate-900">Dernière étape du circuit.</p>
            {previous ? <Button type="button" size="sm" variant="outline" className="mt-2" onClick={() => setBackOpen((value) => !value)}><ChevronLeft className="mr-1 h-4 w-4" />Revenir à « {previous.label} »</Button> : null}
          </>
        )}
        {backOpen && previous ? (
          <div className="mt-3 space-y-2">
            <Input value={backNote} onChange={(event) => setBackNote(event.target.value)} maxLength={500} placeholder="Motif du retour en arrière (5 caractères minimum)" />
            <Button type="button" size="sm" variant="outline" disabled={move.isPending || backNote.trim().length < 5} onClick={() => move.mutate({ sessionToken, dossier, toKey: previous.key, note: backNote.trim() })}>Confirmer le retour</Button>
          </div>
        ) : null}
      </div>

      {state.countrySteps.length > 0 ? (
        <div data-testid="circuit-country-steps">
          <div className="flex items-center justify-between"><h5 className="text-sm font-bold text-slate-900">Étapes propres au pays</h5>{state.countryProgress !== null ? <Badge className="border-blue-200 bg-blue-50 text-blue-800">{state.countryProgress} %</Badge> : null}</div>
          <p className="text-xs text-slate-500">Chaque étape validée est datée, signée et visible dans la progression du candidat.</p>
          <ul className="mt-2 space-y-1.5">
            {state.countrySteps.map((step) => (
              <li key={step.id} className="rounded-lg border border-slate-100 p-2 text-sm">
                <label className="flex items-start gap-2">
                  <input type="checkbox" className="mt-1" checked={Boolean(step.done)} disabled={countryStep.isPending}
                    onChange={(event) => { if (event.target.checked) { setProofFor(step.id); setProof(""); } else countryStep.mutate({ sessionToken, dossier, stepId: step.id, done: false }); }} />
                  <span className="min-w-0 flex-1">{step.label}{step.done ? <span className="block text-xs text-emerald-800">Validée le {new Date(step.done.at).toLocaleDateString("fr-FR")}{step.done.proof ? ` · preuve : ${step.done.proof}` : ""}</span> : null}</span>
                </label>
                {proofFor === step.id ? (
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Input value={proof} onChange={(event) => setProof(event.target.value)} maxLength={300} placeholder="Preuve ou référence (facultatif) : n° de reçu, date du rendez-vous…" className="min-w-0 flex-1" />
                    <Button type="button" size="sm" onClick={() => countryStep.mutate({ sessionToken, dossier, stepId: step.id, done: true, proof: proof.trim() || undefined })}>Valider</Button>
                    <Button type="button" size="sm" variant="ghost" onClick={() => setProofFor(null)}>Annuler</Button>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div data-testid="circuit-deadlines">
        <h5 className="text-sm font-bold text-slate-900">Échéances</h5>
        <p className="text-xs text-slate-500">Délais officiels (invitation, visite médicale, biométrie, test de langue) et autres dates limites. Saisissez la date indiquée sur le document : le candidat et l'équipe sont prévenus à l'approche de la date, puis si elle est dépassée.</p>
        {state.deadlines.length > 0 ? (
          <ul className="mt-2 space-y-1.5">
            {state.deadlines.map((deadline) => (
              <li key={deadline.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 p-2 text-sm" data-kind={deadline.kind}>
                <span>
                  {deadline.kind !== "other" ? <Badge className="mr-1 border-indigo-200 bg-indigo-50 text-indigo-900">{deadline.kindLabel}</Badge> : null}
                  {deadline.label} <span className="text-xs text-slate-500">· {new Date(`${deadline.dueOn}T00:00:00Z`).toLocaleDateString("fr-FR", { dateStyle: "long", timeZone: "UTC" })}{deadline.state !== "done" && deadline.daysLeft !== null ? ` · ${daysLeftLabel(deadline.daysLeft)}` : ""}{deadline.noticeStage ? " · candidat prévenu" : ""}</span>
                </span>
                <span className="flex items-center gap-2">
                  <Badge className={DEADLINE_TONE[deadline.state]}>{deadline.early && deadline.state === "later" ? "À anticiper" : DEADLINE_LABEL[deadline.state]}</Badge>
                  {deadline.state === "done" ? <Button type="button" size="sm" variant="ghost" onClick={() => updateDeadline.mutate({ sessionToken, dossier, id: deadline.id, action: "reopen" })}>Rouvrir</Button> : <Button type="button" size="sm" variant="outline" onClick={() => updateDeadline.mutate({ sessionToken, dossier, id: deadline.id, action: "done" })}>Faite</Button>}
                  <Button type="button" size="sm" variant="ghost" aria-label="Supprimer l'échéance" onClick={() => updateDeadline.mutate({ sessionToken, dossier, id: deadline.id, action: "remove" })}><Trash2 className="h-4 w-4" /></Button>
                </span>
              </li>
            ))}
          </ul>
        ) : null}
        <form className="mt-2 space-y-2 rounded-lg border border-slate-100 p-2" data-testid="circuit-deadline-form" onSubmit={(event) => { event.preventDefault(); addDeadline.mutate({ sessionToken, dossier, kind: deadlineKind, label: deadlineLabel.trim() || undefined, dueOn: deadlineDate, eventOn: deadlineEvent || undefined }); }}>
          <div className="flex flex-wrap gap-2">
            <select value={deadlineKind} onChange={(event) => { setDeadlineKind(event.target.value as OfficialDeadlineKind); setDeadlineEvent(""); }} className="h-9 rounded-md border border-slate-200 bg-white px-2 text-sm" aria-label="Type d'échéance">
              {OFFICIAL_DEADLINE_KINDS.map((kind) => <option key={kind} value={kind}>{OFFICIAL_DEADLINES[kind].label}</option>)}
            </select>
            <Input value={deadlineLabel} onChange={(event) => setDeadlineLabel(event.target.value)} maxLength={140} placeholder={OFFICIAL_DEADLINES[deadlineKind].defaultLabel || "Ex. Date limite d'admission"} className="min-w-0 flex-1" aria-label="Objet de l'échéance" />
          </div>
          {OFFICIAL_DEADLINES[deadlineKind].suggestion ? (
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
              <label className="flex items-center gap-2">{OFFICIAL_DEADLINES[deadlineKind].suggestion!.eventLabel} (facultatif)
                <Input type="date" value={deadlineEvent} onChange={(event) => setDeadlineEvent(event.target.value)} className="h-8 w-40" aria-label={OFFICIAL_DEADLINES[deadlineKind].suggestion!.eventLabel} />
              </label>
              <Button type="button" size="sm" variant="outline" disabled={!deadlineEvent || !suggestOfficialDueOn(deadlineKind, deadlineEvent)} onClick={() => { const due = suggestOfficialDueOn(deadlineKind, deadlineEvent); if (due) setDeadlineDate(due); }}>Calculer la date limite</Button>
              <span className="w-full text-slate-500">Règle indicative — {OFFICIAL_DEADLINES[deadlineKind].suggestion!.source}. Vérifiez toujours la date imprimée sur le document.</span>
            </div>
          ) : null}
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2 text-xs text-slate-600">{OFFICIAL_DEADLINES[deadlineKind].dateMeaning}
              <Input type="date" value={deadlineDate} onChange={(event) => setDeadlineDate(event.target.value)} className="w-44" aria-label="Date d'échéance" />
            </label>
            <Button type="submit" size="sm" disabled={addDeadline.isPending || !deadlineDate || (deadlineKind === "other" && deadlineLabel.trim().length < 3)}><Plus className="mr-1 h-4 w-4" />Ajouter</Button>
          </div>
        </form>
      </div>

      {state.history.length > 0 ? (
        <details className="text-sm"><summary className="cursor-pointer font-semibold text-slate-700">Historique des étapes ({state.history.length})</summary>
          <ul className="mt-2 space-y-1 text-xs text-slate-600">{state.history.slice(0, 8).map((entry, index) => <li key={`${entry.at}-${index}`}>{new Date(entry.at).toLocaleString("fr-FR")} · {view.steps.find((step) => step.key === entry.step)?.label ?? entry.step} · {entry.by}{entry.override ? " · dérogation" : ""}{entry.note ? ` · ${entry.note}` : ""}</li>)}</ul>
        </details>
      ) : null}
    </section>
  );
}
