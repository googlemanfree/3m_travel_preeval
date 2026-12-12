import { AlertCircle, CheckCircle2, Circle, CircleHelp, ClipboardList, Clock3 } from "lucide-react";
import { formatDestinationLabel } from "@shared/dossierStages";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { assembleChecklistRequirements, buildRequirementOptions, customRequirementKind, dueInfo, documentsForRequirement, getRequirements, kindFromMatches, normalize, resolveProcedure, summarizeChecklist, MAX_CHECKLIST_DOCUMENTS, type ChecklistDocument, type ChecklistScope, type CustomRequirement, type Requirement } from "@/lib/documentChecklist";
import RequirementQuickUpload from "@/components/RequirementQuickUpload";
import { isUnspecifiedDestination } from "@shared/caseReference";

type DocumentClarification = {
  id?: number;
  documentLabel?: string;
  status?: "pending" | "answered" | "closed";
  responseMessage?: string | null;
  createdAt?: Date | string | null;
  answeredAt?: Date | string | null;
  canUpload?: boolean;
  hasSubmittedDocument?: boolean;
};

const STATE_VIEW = {
  missing: { label: "À fournir", tone: "border-amber-200 bg-amber-50", Icon: Circle },
  replace: { label: "À remplacer", tone: "border-rose-200 bg-rose-50", Icon: AlertCircle },
  verified: { label: "Validé par l’agence", tone: "border-emerald-200 bg-emerald-50", Icon: CheckCircle2 },
  received: { label: "Reçu — vérification en cours", tone: "border-blue-200 bg-blue-50", Icon: Clock3 },
} as const;

function documentState(requirement: Requirement, documents: ChecklistDocument[]) {
  const kind = kindFromMatches(documentsForRequirement(requirement, documents));
  return { kind, ...STATE_VIEW[kind] };
}

export function deriveChecklistStates(destination: string | null | undefined, projectType: string | null | undefined, documents: ChecklistDocument[], customRequirements: CustomRequirement[] = [], scope?: ChecklistScope) {
  const { catalogue } = assembleChecklistRequirements(destination, projectType, customRequirements, scope);
  return catalogue.map((requirement) => ({ requirement, state: documentState(requirement, documents), dueAt: undefined as Date | string | null | undefined }));
}

export function calculateChecklistProgress(states: Array<{ state: { kind: string } }>) {
  const total = states.length;
  const completed = states.filter(({ state }) => state.kind === "received" || state.kind === "verified").length;
  return {
    total,
    completed,
    percentage: total ? Math.round((completed / total) * 100) : 0,
  };
}

export function buildDocumentClarificationMessage(documentLabel: string, details?: string) {
  const safeLabel = documentLabel.replace(/\s+/g, " ").trim().slice(0, 180) || "Pièce de la checklist";
  const safeDetails = (details ?? "").replace(/\s+/g, " ").trim().slice(0, 1_500);
  return [
    `Demande de clarification — pièce : ${safeLabel}`,
    safeDetails || "Pouvez-vous préciser ce qui est attendu pour cette pièce ?",
  ].join("\n\n");
}

function customRequirementState(requirement: CustomRequirement, documents: ChecklistDocument[]) {
  const kind = customRequirementKind(requirement, documents);
  return { kind, ...STATE_VIEW[kind] };
}

export default function DossierDocumentChecklist({
  destination,
  documents,
  projectType,
  onOpenDocuments,
  onRequestClarification,
  onUploadClarification,
  onUploaded,
  customRequirements = [],
  clarifications = [],
  scope,
}: {
  destination?: string | null;
  documents: ChecklistDocument[];
  projectType?: string | null;
  onOpenDocuments?: () => void;
  onRequestClarification?: (documentLabel: string) => void;
  onUploadClarification?: (clarification: { id: number; documentLabel: string }) => void;
  /** Quand il est fourni, chaque pièce à fournir ou à remplacer a son propre bouton d'envoi direct (appelé après un envoi réussi). */
  onUploaded?: () => void;
  customRequirements?: CustomRequirement[];
  clarifications?: DocumentClarification[];
  /** Visa ou programme et domaine choisis dans l'évaluation : la checklist en reprend les pièces propres. */
  scope?: ChecklistScope;
}) {
  const assembled = assembleChecklistRequirements(destination, projectType, customRequirements, scope);
  const states = deriveChecklistStates(destination, projectType, documents, customRequirements, scope);
  const manualStates = assembled.customs.map((requirement) => ({ requirement: { category: "Demande de votre conseiller", label: requirement.documentType, detail: requirement.adminComment ?? undefined }, state: customRequirementState(requirement, documents), dueAt: requirement.dueAt }));
  const allStates = [...states, ...manualStates];
  const progress = calculateChecklistProgress(allStates);
  const receivedCount = progress.completed;
  const verifiedCount = allStates.filter(({ state }) => state.kind === "verified").length;
  const pendingCount = allStates.filter(({ state }) => state.kind === "missing" || state.kind === "replace").length;
  const pendingClarificationCount = clarifications.filter((item) => item.status === "pending" && item.documentLabel?.trim()).length;
  const destinationLabel = isUnspecifiedDestination(destination) ? "votre destination (à préciser dans votre évaluation)" : (resolveProcedure(destination)?.name ?? (destination ? formatDestinationLabel(destination) : "votre destination"));

  return (
    <Card className="mb-8 border-indigo-100 bg-white shadow-sm" aria-labelledby="document-checklist-title">
      <CardHeader className="flex flex-row items-start justify-between gap-4">
        <div>
          <CardTitle id="document-checklist-title" className="flex items-center gap-2 text-lg text-gray-900">
            <ClipboardList className="h-5 w-5 text-indigo-600" />
            Checklist documentaire
          </CardTitle>
          <p className="mt-1 text-sm text-gray-600">
            Pièces à préparer pour <strong>{destinationLabel}</strong> — jusqu’à <strong>{MAX_CHECKLIST_DOCUMENTS}</strong> documents. Cette liste s’adapte à votre projet et se met à jour après chaque dépôt ou vérification par l’agence.
          </p>
        </div>
        <div className="flex flex-col items-end gap-1">
          <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-bold tabular-nums text-indigo-700" aria-label={`${progress.percentage}% de la checklist documentaire est prête`}>
            {progress.percentage}% prêt
          </span>
          <span className="text-[11px] font-semibold tabular-nums text-slate-500" data-testid="checklist-capacity">{progress.total}/{MAX_CHECKLIST_DOCUMENTS} pièces</span>
        </div>
      </CardHeader>
      <CardContent>
        <div className="mb-2 flex items-baseline justify-between gap-3 text-sm" aria-live="polite">
          <p className="font-semibold text-slate-900"><span className="text-2xl tabular-nums text-indigo-700">{progress.percentage}%</span> de votre checklist est prête</p>
          <p className="shrink-0 text-xs text-slate-600">{receivedCount}/{progress.total} pièce{progress.total > 1 ? "s" : ""} reçue{receivedCount > 1 ? "s" : ""}</p>
        </div>
        <div className="mb-4 h-3 overflow-hidden rounded-full bg-indigo-100" role="progressbar" aria-label="Avancement de la checklist documentaire" aria-valuemin={0} aria-valuemax={progress.total} aria-valuenow={progress.completed} aria-valuetext={`${progress.percentage}% de la checklist documentaire est prête : ${receivedCount} pièce${receivedCount > 1 ? "s" : ""} reçue${receivedCount > 1 ? "s" : ""} sur ${progress.total}`}>
          <div className="h-full rounded-full bg-gradient-to-r from-indigo-700 via-blue-600 to-sky-500" style={{ width: `${progress.percentage}%` }} />
        </div>
        <div className="mb-4 flex flex-wrap gap-2 text-xs font-semibold" aria-live="polite">
          <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-emerald-800">{verifiedCount} validée{verifiedCount > 1 ? "s" : ""}</span>
          <span className="rounded-full bg-blue-50 px-2.5 py-1 text-blue-800">{receivedCount - verifiedCount} en vérification</span>
          <span className="rounded-full bg-amber-50 px-2.5 py-1 text-amber-900">{pendingCount} à compléter</span>
          {pendingClarificationCount > 0 && <span className="rounded-full bg-violet-50 px-2.5 py-1 text-violet-900">{pendingClarificationCount} précision{pendingClarificationCount > 1 ? "s" : ""} en attente</span>}
        </div>
        {(() => {
          const categories: string[] = [];
          for (const row of allStates) {
            if (!categories.includes(row.requirement.category)) categories.push(row.requirement.category);
          }
          return (
            <div className="space-y-5">
              {categories.map((category) => {
                const rows = allStates.filter((row) => row.requirement.category === category);
                return (
                  <section key={category} aria-label={`Catégorie ${category}`}>
                    <h4 className="mb-2 text-xs font-black uppercase tracking-[0.14em] text-slate-500">{category}</h4>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {rows.map(({ requirement, state, dueAt }, index) => {
                        const StateIcon = state.Icon;
                        const matchingClarifications = clarifications.filter((item) => item.documentLabel && normalize(item.documentLabel) === normalize(requirement.label));
                        const pendingClarification = matchingClarifications.find((item) => item.status === "pending");
                        const answeredClarification = matchingClarifications.find((item) => item.status === "answered" && item.responseMessage?.trim());
                        return (
                          <div key={`${requirement.category}-${requirement.label}-${index}`} className={`flex items-start gap-2 rounded-lg border p-3 text-sm ${state.tone}`}>
                            <StateIcon className="mt-0.5 h-4 w-4 shrink-0 text-current" aria-hidden="true" />
                            <div className="min-w-0 flex-1">
                              <span className="block font-semibold text-gray-900">{requirement.label}</span>
                              <span className="text-xs text-gray-600">{state.label}</span>
                              {requirement.detail && <span className="mt-1 block text-xs text-gray-600">{requirement.detail}</span>}
                              {(() => { const due = dueInfo(dueAt); return due ? <span data-testid="checklist-due" data-tone={due.tone} className={`mt-1 block text-xs font-semibold ${due.tone === "overdue" ? "text-rose-700" : due.tone === "soon" ? "text-amber-800" : "text-slate-700"}`}>{due.label}</span> : null; })()}
                              {pendingClarification && <span className="mt-2 inline-flex rounded-full bg-violet-100 px-2 py-1 text-xs font-semibold text-violet-900">En attente de réponse</span>}
                              {answeredClarification && <div className="mt-2 rounded-md border border-emerald-200 bg-emerald-50 p-2 text-xs text-emerald-950"><strong>Réponse de l’agence :</strong> {answeredClarification.responseMessage}{answeredClarification.canUpload && answeredClarification.id && answeredClarification.documentLabel && onUploadClarification && <Button type="button" size="sm" className="mt-2 h-8 bg-emerald-700 text-xs hover:bg-emerald-800" onClick={() => onUploadClarification({ id: answeredClarification.id!, documentLabel: answeredClarification.documentLabel! })}>Déposer cette pièce maintenant</Button>}{answeredClarification.hasSubmittedDocument && <span className="mt-2 block font-semibold text-emerald-800">Pièce transmise — vérification en cours.</span>}</div>}
                              {(state.kind === "missing" || state.kind === "replace") && (onUploaded
                                ? <RequirementQuickUpload label={requirement.label} replace={state.kind === "replace"} onUploaded={onUploaded} />
                                : onOpenDocuments && <Button type="button" variant="link" className="mt-1 h-auto px-0 py-0 text-xs font-bold text-blue-800" onClick={onOpenDocuments}>Déposer cette pièce</Button>)}
                              {onRequestClarification && <Button type="button" variant="link" className="mt-1 h-auto px-0 py-0 text-xs font-bold text-slate-700" disabled={Boolean(pendingClarification)} onClick={() => onRequestClarification(requirement.label)} aria-label={pendingClarification ? `Une clarification est en attente pour ${requirement.label}` : `Demander une clarification sur ${requirement.label}`}><CircleHelp className="mr-1 h-3.5 w-3.5" aria-hidden="true" />{pendingClarification ? "Précision demandée" : "Demander une précision"}</Button>}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                );
              })}
            </div>
          );
        })()}
      </CardContent>
    </Card>
  );
}

export { buildRequirementOptions, getRequirements, summarizeChecklist };
