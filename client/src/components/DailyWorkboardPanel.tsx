import { useEffect, useMemo, useState } from "react";
import { CalendarCheck2, ChevronDown, ChevronUp, Users, Wand2 } from "lucide-react";
import { toast } from "sonner";
import { WORKBOARD_REASON_LABELS, WORKBOARD_SCOPE_LABELS, WORKBOARD_SCOPES, type WorkboardReason, type WorkboardScope } from "@shared/dailyWorkboard";
import { procedureKindShortLabel } from "@shared/dossierClassification";
import type { ProcedureKind } from "@shared/procedureKind";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { useIsMobile } from "@/hooks/useMobile";

const SCOPE_STORAGE_KEY = "3m-admin-tableau-du-jour-portee";
const GROUP_PREVIEW = 5;
/** Sur téléphone, deux dossiers par groupe avant « Voir les autres » : la liste complète prenait plusieurs écrans avant les dossiers. */
const MOBILE_GROUP_PREVIEW = 2;

const REASON_CLASS: Record<WorkboardReason, string> = {
  blocked: "bg-rose-100 text-rose-900",
  client: "bg-violet-100 text-violet-900",
  late: "bg-orange-100 text-orange-900",
  due: "bg-amber-100 text-amber-900",
  unassigned: "bg-sky-100 text-sky-900",
};

function readScope(): WorkboardScope {
  try {
    const stored = window.localStorage.getItem(SCOPE_STORAGE_KEY);
    return (WORKBOARD_SCOPES as readonly string[]).includes(stored ?? "") ? (stored as WorkboardScope) : "all";
  } catch { return "all"; }
}

/**
 * Tableau du jour : ce que l'équipe doit traiter aujourd'hui, par pays puis par type de procédure, les dossiers bloqués en tête.
 * Chaque ligne s'appuie sur un signal existant (alerte de relance, délai de l'étape, dossier sans responsable) : rien n'est inventé.
 * En dessous, la charge par conseiller et l'affectation automatique des dossiers sans responsable.
 */
export default function DailyWorkboardPanel() {
  const [open, setOpen] = useState(true);
  const [scope, setScope] = useState<WorkboardScope>(readScope);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const isMobile = useIsMobile();
  const preview = isMobile ? MOBILE_GROUP_PREVIEW : GROUP_PREVIEW;
  useEffect(() => { try { window.localStorage.setItem(SCOPE_STORAGE_KEY, scope); } catch { /* stockage indisponible */ } }, [scope]);
  const query = trpc.dailyWorkboard.today.useQuery({ scope }, { staleTime: 60_000, retry: false, refetchOnWindowFocus: false });
  const data = query.data;
  const totals = data?.totals;

  const summary = query.isLoading
    ? "Préparation de la liste du jour…"
    : query.isError ? "Tableau du jour indisponible pour le moment."
      : !totals || totals.items === 0 ? (scope === "mine" ? "Rien d’urgent dans vos dossiers aujourd’hui." : "Rien d’urgent aujourd’hui avec ce filtre.")
        : `${totals.items} dossier(s) à traiter aujourd’hui : ${totals.blocked} bloqué(s), ${totals.client} client(s) en attente, ${totals.late} en retard, ${totals.due} à échéance, ${totals.unassigned} sans responsable.`;

  return (
    <section className="mb-6 rounded-lg border border-[#0B2A52]/20 bg-white shadow-sm" data-testid="tableau-du-jour" aria-label="Tableau du jour">
      <button type="button" className="flex w-full items-center justify-between gap-3 p-4 text-left" onClick={() => setOpen((value) => !value)} aria-expanded={open} data-testid="tableau-du-jour-toggle">
        <span className="flex items-center gap-2">
          <CalendarCheck2 className="h-5 w-5 text-[#0B2A52]" aria-hidden="true" />
          <span>
            <span className="block font-semibold text-slate-950">Tableau du jour</span>
            <span className="block text-sm text-slate-700" data-testid="tableau-du-jour-resume">{summary}</span>
          </span>
        </span>
        {open ? <ChevronUp className="h-5 w-5 text-slate-600" aria-hidden="true" /> : <ChevronDown className="h-5 w-5 text-slate-600" aria-hidden="true" />}
      </button>
      {open && (
        <div className="border-t border-slate-200 p-4">
          <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
            {WORKBOARD_SCOPES.map((value) => (
              <Button key={value} type="button" size="sm" variant={scope === value ? "default" : "outline"} className="h-8" onClick={() => setScope(value)} aria-pressed={scope === value} data-testid={`tableau-du-jour-portee-${value}`}>
                {WORKBOARD_SCOPE_LABELS[value]}
              </Button>
            ))}
            {data && !data.blockedSourceAvailable && <span className="text-xs text-amber-800">Alertes de relance indisponibles : les blocages ne sont pas comptés.</span>}
            {data && data.clientSourceAvailable === false && <span className="text-xs text-amber-800">Gestes des clients indisponibles : « Client en attente » n’est pas compté.</span>}
          </div>

          {data && data.groups.length === 0 && (
            <p className="rounded-md border border-dashed border-slate-300 bg-slate-50 p-3 text-sm text-slate-600">Aucun dossier bloqué, client en attente, en retard, à échéance ou sans responsable avec ce filtre.</p>
          )}

          <div className="space-y-3">
            {data?.groups.map((group) => {
              const showAll = expanded[group.key];
              const items = showAll ? group.items : group.items.slice(0, preview);
              return (
                <div key={group.key} className="rounded-lg border border-slate-200" data-testid="tableau-du-jour-groupe" data-country={group.countryKey} data-procedure={group.procedureKind}>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50 px-3 py-2">
                    <p className="text-sm font-bold text-[#0B2A52]">{group.countryLabel} · {group.procedureLabel} <span className="font-semibold text-slate-500">({group.items.length})</span></p>
                    <div className="flex flex-wrap gap-1 text-[11px] font-semibold">
                      {(Object.keys(WORKBOARD_REASON_LABELS) as WorkboardReason[]).filter((reason) => group.counts[reason] > 0).map((reason) => (
                        <span key={reason} className={`rounded-full px-2 py-0.5 ${REASON_CLASS[reason]}`}>{group.counts[reason]} {reason === "due" ? "à échéance" : WORKBOARD_REASON_LABELS[reason].toLowerCase()}</span>
                      ))}
                    </div>
                  </div>
                  <ul className="divide-y divide-slate-100">
                    {items.map((item) => (
                      <li key={item.ref} className="flex flex-wrap items-start justify-between gap-2 px-3 py-2 text-sm" data-testid="tableau-du-jour-dossier" data-reason={item.reasons[0]}>
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-950">
                            <a href={`/admin?open=${encodeURIComponent(item.ref)}`} className="hover:underline">{item.fullName}</a>
                            <span className="ml-2 text-xs font-normal text-slate-500">{item.reference}</span>
                          </p>
                          <p className="mt-0.5 text-xs text-slate-700">
                            <span className={`mr-2 inline-block rounded-full px-2 py-0.5 font-semibold ${REASON_CLASS[item.reasons[0]]}`}>{WORKBOARD_REASON_LABELS[item.reasons[0]]}</span>
                            {item.detail}{item.statusLabel ? ` · ${item.statusLabel}` : ""}
                          </p>
                          {item.missingDocuments.length > 0 && <p className="mt-0.5 text-xs text-slate-600">Pièces attendues : {item.missingDocuments.join(", ")}</p>}
                          {item.nextActionLabel && <p className="mt-0.5 text-xs text-slate-600">Prochaine action : {item.nextActionLabel}</p>}
                        </div>
                        <span className={`text-xs ${item.assignedToName ? "text-slate-600" : "font-semibold text-sky-800"}`}>{item.assignedToName ? `Responsable : ${item.assignedToName}` : "Sans responsable"}</span>
                      </li>
                    ))}
                  </ul>
                  {group.items.length > preview && (
                    <button type="button" className="min-h-10 w-full px-3 py-2 text-left text-xs font-semibold text-[#0B2A52] underline underline-offset-2" onClick={() => setExpanded((value) => ({ ...value, [group.key]: !showAll }))}>
                      {showAll ? "Réduire" : `Voir les ${group.items.length - preview} autre(s)`}
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {data && data.workload.length > 0 && (
            <div className="mt-4" data-testid="tableau-du-jour-charge">
              <h4 className="mb-2 flex items-center gap-2 text-sm font-bold text-[#0B2A52]"><Users className="h-4 w-4" aria-hidden="true" />Charge par conseiller</h4>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[480px] text-left text-xs">
                  <thead className="text-slate-500">
                    <tr><th className="py-1 pr-2 font-semibold">Conseiller</th><th className="py-1 pr-2 font-semibold">Dossiers ouverts</th><th className="py-1 pr-2 font-semibold">En retard</th><th className="py-1 pr-2 font-semibold">À traiter aujourd’hui</th><th className="py-1 font-semibold">Bloqués</th></tr>
                  </thead>
                  <tbody>
                    {data.workload.map((row) => (
                      <tr key={row.advisor ?? "none"} className="border-t border-slate-100">
                        <td className="py-1 pr-2 font-medium text-slate-900">{row.advisorName ?? "Sans responsable"}</td>
                        <td className="py-1 pr-2">{row.total}</td>
                        <td className={`py-1 pr-2 ${row.late ? "font-semibold text-orange-800" : ""}`}>{row.late}</td>
                        <td className="py-1 pr-2">{row.today}</td>
                        <td className={`py-1 ${row.blocked ? "font-semibold text-rose-800" : ""}`}>{row.blocked}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <AutoAssignmentSection onApplied={() => void query.refetch()} />

          <p className="mt-3 text-xs text-slate-600">Bloqué = alerte de relance (pièces manquantes ou université sans réponse depuis {data?.staleDays ?? 7} jours). Client en attente = le client a écrit sans réponse, déposé une pièce pas encore vérifiée ou demandé une précision sur une pièce. En retard et échéance = délai indicatif interne de l’étape, jamais un délai officiel.</p>
        </div>
      )}
    </section>
  );
}

type RuleDraft = { countries: string; procedures: ProcedureKind[]; maxOpen: string; active: boolean };

/** Affectation automatique : règles par conseiller (pays, procédures, capacité), aperçu, application, réglage quotidien. */
function AutoAssignmentSection({ onApplied }: { onApplied: () => void }) {
  const [open, setOpen] = useState(false);
  const utils = trpc.useUtils();
  const settings = trpc.dailyWorkboard.assignmentSettings.useQuery(undefined, { enabled: open, retry: false, refetchOnWindowFocus: false });
  const preview = trpc.dailyWorkboard.previewAssignment.useQuery(undefined, { enabled: false, retry: false });
  const saveRule = trpc.dailyWorkboard.saveAssignmentRule.useMutation();
  const setAuto = trpc.dailyWorkboard.setAutoAssignment.useMutation();
  const apply = trpc.dailyWorkboard.applyAssignment.useMutation();
  const [drafts, setDrafts] = useState<Record<number, RuleDraft>>({});
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const canManage = settings.data?.canManage ?? false;
  const activeAdvisors = useMemo(() => (settings.data?.advisors ?? []).filter((advisor) => advisor.status === "active"), [settings.data]);

  const draftOf = (advisor: (typeof activeAdvisors)[number]): RuleDraft => drafts[advisor.id] ?? {
    countries: advisor.rule?.countries.join(", ") ?? "",
    procedures: advisor.rule?.procedures ?? [],
    maxOpen: advisor.rule?.maxOpen ? String(advisor.rule.maxOpen) : "",
    active: advisor.rule?.active ?? true,
  };
  const updateDraft = (advisor: (typeof activeAdvisors)[number], patch: Partial<RuleDraft>) => setDrafts((value) => ({ ...value, [advisor.id]: { ...draftOf(advisor), ...patch } }));

  const save = async (advisor: (typeof activeAdvisors)[number], remove = false) => {
    const draft = draftOf(advisor);
    try {
      await saveRule.mutateAsync({
        adminAccountId: advisor.id,
        rule: remove ? null : { countries: draft.countries.split(/[,;\n]/).map((entry) => entry.trim()).filter(Boolean), procedures: draft.procedures, maxOpen: draft.maxOpen ? Math.max(1, Math.min(500, Number(draft.maxOpen) || 1)) : null, active: draft.active },
      });
      setDrafts((value) => { const next = { ...value }; delete next[advisor.id]; return next; });
      await utils.dailyWorkboard.assignmentSettings.invalidate();
      toast.success(remove ? `Règle retirée pour ${advisor.fullName}. Ses dossiers restent les siens.` : `Règle enregistrée pour ${advisor.fullName}.`);
    } catch (error) { toast.error((error as Error)?.message || "La règle n’a pas pu être enregistrée."); }
  };

  const runPreview = async () => {
    const result = await preview.refetch();
    const next: Record<string, boolean> = {};
    for (const proposal of result.data?.proposals ?? []) next[proposal.ref] = true;
    setSelected(next);
  };

  const applySelected = async () => {
    const refs = Object.keys(selected).filter((ref) => selected[ref]);
    if (!refs.length) return;
    try {
      const result = await apply.mutateAsync({ refs });
      toast.success(`${result.assigned.length} dossier(s) affecté(s).${result.skipped ? ` ${result.skipped} laissé(s) tel(s) quel(s) : confié(s) entre-temps.` : ""}`);
      setSelected({});
      await Promise.all([preview.refetch(), utils.dailyWorkboard.assignmentSettings.invalidate()]);
      onApplied();
    } catch (error) { toast.error((error as Error)?.message || "L’affectation n’a pas pu être appliquée."); }
  };

  const toggleAuto = async (value: boolean) => {
    try {
      await setAuto.mutateAsync({ autoEnabled: value });
      await utils.dailyWorkboard.assignmentSettings.invalidate();
      toast.success(value ? "Affectation automatique quotidienne activée." : "Affectation automatique quotidienne désactivée.");
    } catch (error) { toast.error((error as Error)?.message || "Réglage non enregistré."); }
  };

  const plan = preview.data;
  const selectedCount = Object.values(selected).filter(Boolean).length;

  return (
    <div className="mt-4 rounded-lg border border-indigo-200 bg-indigo-50/40" data-testid="affectation-automatique">
      <button type="button" className="flex w-full items-center justify-between gap-2 p-3 text-left" onClick={() => setOpen((value) => !value)} aria-expanded={open} data-testid="affectation-automatique-toggle">
        <span className="flex items-center gap-2 text-sm font-bold text-[#0B2A52]"><Wand2 className="h-4 w-4" aria-hidden="true" />Affectation automatique des dossiers sans responsable</span>
        {open ? <ChevronUp className="h-4 w-4 text-slate-600" aria-hidden="true" /> : <ChevronDown className="h-4 w-4 text-slate-600" aria-hidden="true" />}
      </button>
      {open && (
        <div className="border-t border-indigo-200 p-3 text-sm">
          <p className="text-xs text-slate-700">Chaque conseiller couvre des pays et des types de procédure. Un dossier sans responsable va au conseiller dont la règle est la plus précise, puis au moins chargé. Un dossier déjà confié n’est jamais réaffecté ; l’affectation reste modifiable à la main dans la fiche 360.</p>
          {settings.isLoading && <p className="mt-2 text-xs text-slate-600">Chargement des règles…</p>}
          {settings.data && (
            <>
              <p className="mt-2 text-xs font-semibold text-slate-800" data-testid="affectation-sans-responsable">{settings.data.unassignedOpen} dossier(s) ouvert(s) sans responsable.</p>
              <label className="mt-2 flex items-center gap-2 text-xs text-slate-800">
                <input type="checkbox" checked={settings.data.autoEnabled} disabled={!canManage || setAuto.isPending} onChange={(event) => void toggleAuto(event.target.checked)} data-testid="affectation-auto-quotidienne" />
                Affecter automatiquement chaque jour (automatisation du pilotage) les nouveaux dossiers sans responsable
              </label>
              {!canManage && <p className="mt-1 text-xs text-slate-600">Lecture seule : seule la direction règle et lance l’affectation.</p>}

              <datalist id="affectation-pays">{settings.data.countryOptions.map((country) => <option key={country} value={country} />)}</datalist>
              <div className="mt-3 space-y-2">
                {activeAdvisors.map((advisor) => {
                  const draft = draftOf(advisor);
                  return (
                    <div key={advisor.id} className="rounded-md border border-slate-200 bg-white p-2" data-testid="affectation-regle">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-semibold text-slate-900">{advisor.fullName} <span className="text-xs font-normal text-slate-500">· {advisor.openLoad} dossier(s) ouvert(s)</span></p>
                        <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${advisor.rule?.active ? "bg-emerald-100 text-emerald-900" : "bg-slate-100 text-slate-600"}`}>{advisor.rule ? (advisor.rule.active ? "Reçoit des dossiers" : "Règle en pause") : "Pas de règle"}</span>
                      </div>
                      <div className="mt-2 grid gap-2 md:grid-cols-[1fr_auto]">
                        <input className="h-8 rounded border border-slate-300 px-2 text-xs" list="affectation-pays" placeholder="Pays couverts, séparés par des virgules (vide = tous)" value={draft.countries} disabled={!canManage} onChange={(event) => updateDraft(advisor, { countries: event.target.value })} aria-label={`Pays couverts par ${advisor.fullName}`} />
                        <input className="h-8 w-40 rounded border border-slate-300 px-2 text-xs" type="number" min={1} max={500} placeholder="Capacité (vide = sans limite)" value={draft.maxOpen} disabled={!canManage} onChange={(event) => updateDraft(advisor, { maxOpen: event.target.value })} aria-label={`Capacité maximale de ${advisor.fullName}`} />
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1">
                        {(settings.data?.procedureKinds ?? []).map((kind) => {
                          const on = draft.procedures.includes(kind as ProcedureKind);
                          return (
                            <button key={kind} type="button" disabled={!canManage} aria-pressed={on} className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${on ? "border-indigo-600 bg-indigo-600 text-white" : "border-slate-300 bg-white text-slate-700"}`} onClick={() => updateDraft(advisor, { procedures: on ? draft.procedures.filter((value) => value !== kind) : [...draft.procedures, kind as ProcedureKind] })}>
                              {procedureKindShortLabel(kind as ProcedureKind)}
                            </button>
                          );
                        })}
                        <span className="self-center text-[11px] text-slate-500">{draft.procedures.length ? "" : "Aucune procédure cochée = toutes"}</span>
                      </div>
                      {canManage && (
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={draft.active} onChange={(event) => updateDraft(advisor, { active: event.target.checked })} />Reçoit des dossiers</label>
                          <Button type="button" size="sm" className="h-7" disabled={saveRule.isPending} onClick={() => void save(advisor)} data-testid="affectation-enregistrer">Enregistrer</Button>
                          {advisor.rule && <Button type="button" size="sm" variant="ghost" className="h-7" disabled={saveRule.isPending} onClick={() => void save(advisor, true)}>Retirer la règle</Button>}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Button type="button" size="sm" variant="outline" className="h-8" onClick={() => void runPreview()} disabled={preview.isFetching} data-testid="affectation-apercu">{preview.isFetching ? "Calcul…" : "Proposer une affectation"}</Button>
                {canManage && plan && plan.proposals.length > 0 && (
                  <Button type="button" size="sm" className="h-8" onClick={() => void applySelected()} disabled={apply.isPending || selectedCount === 0} data-testid="affectation-appliquer">Affecter {selectedCount} dossier(s)</Button>
                )}
              </div>
              {plan && (
                <div className="mt-2 space-y-2" data-testid="affectation-propositions">
                  {plan.proposals.length === 0 && <p className="text-xs text-slate-600">Aucune proposition : aucun dossier sans responsable n’est couvert par une règle active.</p>}
                  {plan.proposals.length > 0 && (
                    <ul className="divide-y divide-slate-100 rounded-md border border-slate-200 bg-white">
                      {plan.proposals.map((proposal) => (
                        <li key={proposal.ref} className="flex flex-wrap items-center gap-2 px-2 py-1.5 text-xs">
                          <input type="checkbox" checked={Boolean(selected[proposal.ref])} disabled={!canManage} onChange={(event) => setSelected((value) => ({ ...value, [proposal.ref]: event.target.checked }))} aria-label={`Affecter ${proposal.fullName}`} />
                          <a href={`/admin?open=${encodeURIComponent(proposal.ref)}`} className="font-semibold text-slate-900 hover:underline">{proposal.fullName}</a>
                          <span className="text-slate-500">{proposal.countryLabel} · {proposal.procedureLabel}</span>
                          <span className="font-semibold text-indigo-900">→ {proposal.advisorName}</span>
                          <span className="text-slate-500">({proposal.reason})</span>
                        </li>
                      ))}
                    </ul>
                  )}
                  {plan.unmatched.length > 0 && (
                    <details className="text-xs text-slate-700">
                      <summary className="cursor-pointer font-semibold">{plan.unmatched.length} dossier(s) sans conseiller possible</summary>
                      <ul className="mt-1 list-disc pl-5">{plan.unmatched.slice(0, 50).map((entry) => <li key={entry.ref}>{entry.fullName} : {entry.reason}</li>)}</ul>
                    </details>
                  )}
                  <p className="text-[11px] text-slate-500">{plan.alreadyAssigned} dossier(s) ouvert(s) ont déjà un responsable et ne sont pas touchés.</p>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
