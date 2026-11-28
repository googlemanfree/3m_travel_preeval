import React from "react";
import { AlarmClock, BookUser, CheckCircle2, ListChecks, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TARIFF_KINDS } from "@shared/openingFeeTariff";
import { procedureKindLabel } from "@shared/procedureKind";

type Props = { sessionToken: string; onOpenCandidate: (candidateId: string) => void };
type Rule = { country: string; kind: string; months: string };

const STATUS_STYLE = { expired: "border-rose-300 bg-rose-50", too_short: "border-amber-300 bg-amber-50", watch: "border-slate-200 bg-white" } as const;
const STATUS_LABEL = { expired: "Expiré", too_short: "Trop court", watch: "À surveiller" } as const;
const SOURCE_LABEL = { country_kind: "règle pays + procédure", country: "règle du pays", kind: "règle de la procédure", default: "valeur par défaut (6 mois)" } as const;

/**
 * Circuit de traitement par procédure : « Mes tâches » (générées à chaque étape selon le pays et le type de visa),
 * alertes de validité du passeport et règles de durée exigée, définies par l'agence.
 */
export function AdminTasksBoard({ sessionToken, onOpenCandidate }: Props) {
  const utils = trpc.useUtils();
  const enabled = Boolean(sessionToken);
  const tasks = trpc.adminProcedureWorkflow.myTasks.useQuery({ sessionToken }, { enabled, retry: false, refetchInterval: 120_000, refetchIntervalInBackground: false });
  const preview = trpc.adminProcedureWorkflow.previewTasks.useQuery({ sessionToken }, { enabled, retry: false, staleTime: 5 * 60_000 });
  const validity = trpc.adminProcedureWorkflow.validityAlerts.useQuery({ sessionToken }, { enabled, retry: false, staleTime: 5 * 60_000 });
  const rulesQuery = trpc.adminProcedureWorkflow.validityRules.useQuery({ sessionToken }, { enabled, retry: false, refetchOnWindowFocus: false });
  const [rules, setRules] = React.useState<Rule[] | null>(null);
  React.useEffect(() => {
    if (rulesQuery.data && rules === null) setRules(rulesQuery.data.rules.map((rule) => ({ country: rule.country ?? "", kind: rule.kind ?? "", months: String(rule.months) })));
  }, [rulesQuery.data, rules]);
  const refresh = () => { void utils.adminProcedureWorkflow.myTasks.invalidate(); void utils.adminProcedureWorkflow.previewTasks.invalidate(); };
  const fail = (title: string) => (error: { message: string }) => toast.error(title, { description: error.message });
  const complete = trpc.adminProcedureWorkflow.completeTask.useMutation({ onSuccess: () => { toast.success("Tâche terminée"); refresh(); }, onError: fail("Tâche non terminée") });
  const claim = trpc.adminProcedureWorkflow.claimTask.useMutation({ onSuccess: () => { toast.success("Tâche prise"); refresh(); }, onError: fail("Tâche non prise") });
  const generate = trpc.adminProcedureWorkflow.generateTasks.useMutation({ onSuccess: (result) => { toast.success(`${result.created} tâche(s) créée(s)`); refresh(); }, onError: fail("Génération impossible") });
  const saveRules = trpc.adminProcedureWorkflow.saveValidityRules.useMutation({ onSuccess: (result) => { toast.success("Règles enregistrées", { description: `${result.saved} ligne(s).` }); void utils.adminProcedureWorkflow.validityAlerts.invalidate(); }, onError: fail("Règles non enregistrées") });

  const list = tasks.data?.tasks ?? [];
  return (
    <div className="space-y-5" data-testid="tasks-board">
      <section className="rounded-xl border border-slate-200 bg-white p-4" aria-label="Mes tâches">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 font-black text-slate-950"><ListChecks className="h-5 w-5 text-blue-700" />Mes tâches <span className="text-sm font-semibold text-slate-500">({tasks.data?.counts.total ?? 0}{tasks.data?.counts.overdue ? ` · ${tasks.data.counts.overdue} en retard` : ""})</span></h2>
          <Button type="button" size="sm" variant="outline" disabled={generate.isPending} data-testid="tasks-generate" onClick={() => generate.mutate({ sessionToken })}>Générer les tâches des dossiers ({preview.data?.toCreate ?? "…"})</Button>
        </div>
        <p className="text-xs text-slate-600">Les tâches suivent l'étape et la procédure de chaque dossier (travail, études, visiteur, famille, résidence, e-Visa). Elles se créent aussi toutes seules, une fois par heure.</p>
        {list.length === 0 ? <p className="mt-2 text-sm text-emerald-800" data-testid="tasks-empty">Aucune tâche en attente.</p> : (
          <ul className="mt-3 space-y-2" data-testid="tasks-list">
            {list.map((task) => (
              <li key={task.id} className={`rounded-lg border p-3 text-sm ${task.overdue ? "border-rose-300 bg-rose-50" : "border-slate-200"}`} data-testid={`task-${task.id}`}>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <strong>{task.title}</strong>
                  {task.dueAt && <span className={`flex items-center gap-1 text-xs font-bold ${task.overdue ? "text-rose-800" : "text-slate-600"}`}><AlarmClock className="h-3.5 w-3.5" />{task.overdue ? "en retard · " : "avant le "}{new Date(task.dueAt).toLocaleDateString("fr-FR")}</span>}
                </div>
                <p className="text-xs text-slate-600">{task.fullName ?? "—"} · <span className="font-mono">{task.dossier}</span>{task.procedure ? ` · ${task.procedure}` : ""}{task.auto ? " · automatique" : ""}</p>
                {task.description && <p className="mt-1 text-xs text-slate-700">{task.description}</p>}
                <div className="mt-2 flex flex-wrap gap-2">
                  {!task.mine && <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => claim.mutate({ sessionToken, taskId: task.id })}>Prendre</Button>}
                  <Button type="button" size="sm" className="h-7 gap-1 px-2 text-xs" onClick={() => complete.mutate({ sessionToken, taskId: task.id })}><CheckCircle2 className="h-3.5 w-3.5" />Terminée</Button>
                  {task.candidateId && <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => onOpenCandidate(`account_${task.candidateId}`)}>Ouvrir la fiche</Button>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-4" aria-label="Validité des passeports">
        <h2 className="flex items-center gap-2 font-black text-slate-950"><BookUser className="h-5 w-5 text-amber-700" />Validité des passeports <span className="text-sm font-semibold text-slate-500">({validity.data?.alerts.length ?? 0} alerte(s) sur {validity.data?.checked ?? 0} passeport(s) lus)</span></h2>
        <p className="text-xs text-slate-600">La durée exigée dépend du pays et de la procédure (règles ci-dessous) ; sans règle, 6 mois. Le candidat est prévenu une fois par changement d'état.</p>
        {(validity.data?.alerts.length ?? 0) === 0 ? <p className="mt-2 text-sm text-emerald-800">Aucun passeport à renouveler parmi ceux lus.</p> : (
          <ul className="mt-3 space-y-2" data-testid="validity-list">
            {validity.data?.alerts.map((alert) => (
              <li key={alert.candidateId} className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border p-2 text-sm ${STATUS_STYLE[alert.status]}`}>
                <span><strong>{STATUS_LABEL[alert.status]}</strong> · {alert.fullName} <span className="font-mono text-xs">{alert.dossierRef}</span> · expire le {alert.expiryDate} ({alert.daysLeft} j) · {alert.procedure ?? "procédure inconnue"} · exigé : {alert.requiredMonths} mois <span className="text-xs text-slate-500">({SOURCE_LABEL[alert.rule]})</span></span>
                <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => onOpenCandidate(`account_${alert.candidateId}`)}>Ouvrir la fiche</Button>
              </li>
            ))}
          </ul>
        )}
        <details className="mt-3 rounded-lg border border-slate-200 p-3" data-testid="validity-rules">
          <summary className="cursor-pointer text-xs font-bold uppercase tracking-wide text-slate-500">Durée de validité exigée par pays et par procédure</summary>
          <div className="mt-3 space-y-2">
            {(rules ?? []).map((rule, index) => (
              <div key={index} className="flex flex-wrap items-center gap-2">
                <Input className="w-44" placeholder="Pays (vide = tous)" value={rule.country} aria-label="Pays" onChange={(event) => setRules((rules ?? []).map((item, i) => (i === index ? { ...item, country: event.target.value } : item)))} />
                <select className="rounded-md border border-input bg-background px-3 py-2 text-sm" value={rule.kind} aria-label="Procédure" onChange={(event) => setRules((rules ?? []).map((item, i) => (i === index ? { ...item, kind: event.target.value } : item)))}>
                  <option value="">Toutes procédures</option>
                  {TARIFF_KINDS.map((kind) => <option key={kind} value={kind}>{procedureKindLabel(kind)}</option>)}
                </select>
                <Input className="w-28" inputMode="numeric" placeholder="Mois" value={rule.months} aria-label="Mois de validité" onChange={(event) => setRules((rules ?? []).map((item, i) => (i === index ? { ...item, months: event.target.value.replace(/\D/g, "") } : item)))} />
                <Button type="button" size="sm" variant="ghost" aria-label="Supprimer la ligne" onClick={() => setRules((rules ?? []).filter((_, i) => i !== index))}><Trash2 className="h-4 w-4" /></Button>
              </div>
            ))}
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant="outline" className="gap-1" onClick={() => setRules([...(rules ?? []), { country: "", kind: "", months: "6" }])}><Plus className="h-4 w-4" />Ajouter une règle</Button>
              <Button type="button" size="sm" disabled={saveRules.isPending} data-testid="validity-save" onClick={() => saveRules.mutate({ sessionToken, rules: (rules ?? []).filter((rule) => rule.months !== "").map((rule) => ({ country: rule.country.trim() || null, kind: (rule.kind || null) as never, months: Number(rule.months) })) })}>Enregistrer les règles</Button>
            </div>
          </div>
        </details>
      </section>
    </div>
  );
}
