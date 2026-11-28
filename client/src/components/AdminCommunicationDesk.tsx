import React from "react";
import { BellRing, FileWarning, MessageSquareWarning, VolumeX } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";

type Props = { sessionToken: string; onOpenCandidate: (candidateId: string) => void };

const LEVEL_TONE = { ok: "border-slate-200 bg-white", late: "border-amber-300 bg-amber-50", critical: "border-rose-300 bg-rose-50" } as const;
const STATUS_LABEL: Record<string, string> = { nouveau: "Nouveau", evaluation: "Évaluation", documents: "Pièces", traitement: "Traitement", soumis: "Soumis" };

/**
 * Bureau « Communication » : ce qui attend une réponse ou un signe de l'agence.
 * — messages de clients sans réponse (24 h : à répondre ; 72 h : critique) ;
 * — silence de l'agence : dossiers actifs sans nouvelle depuis plus longtemps que le délai de leur étape ;
 * — demandes de pièces dont l'échéance est dépassée ;
 * — point d'étape automatique (désactivé par défaut) : activation et aperçu.
 */
export function AdminCommunicationDesk({ sessionToken, onOpenCandidate }: Props) {
  const utils = trpc.useUtils();
  const query = trpc.adminOps.adminCommunicationDesk.useQuery({ sessionToken }, { enabled: Boolean(sessionToken), refetchInterval: 60_000, refetchIntervalInBackground: false, retry: false });
  const preview = trpc.adminOps.adminPreviewProgressUpdates.useQuery({ sessionToken }, { enabled: Boolean(sessionToken), retry: false, staleTime: 5 * 60_000 });
  const toggle = trpc.adminOps.adminSetProgressUpdateAuto.useMutation({
    onSuccess: (result) => { toast.success(result.enabled ? "Point d'étape automatique activé" : "Point d'étape automatique désactivé"); void utils.adminOps.adminCommunicationDesk.invalidate(); },
    onError: (error) => toast.error("Réglage non enregistré", { description: error.message }),
  });
  const data = query.data;
  if (query.isLoading) return <p className="py-6 text-center text-sm text-slate-600">Chargement…</p>;
  if (query.isError || !data) return <p className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-900" role="alert">{query.error?.message ?? "Bureau indisponible."}</p>;
  const open = (candidateId: number) => onOpenCandidate(`account_${candidateId}`);

  return (
    <div className="space-y-5" data-testid="communication-desk">
      <section className="rounded-xl border border-slate-200 bg-white p-4" aria-label="Messages de clients sans réponse">
        <h2 className="flex items-center gap-2 font-black text-slate-950"><MessageSquareWarning className="h-5 w-5 text-amber-700" />Messages de clients sans réponse <span className="text-sm font-semibold text-slate-500">({data.counts.unanswered})</span></h2>
        {data.unanswered.length === 0 ? <p className="mt-2 text-sm text-emerald-800" data-testid="unanswered-empty">Tous les messages ont reçu une réponse.</p> : (
          <ul className="mt-3 space-y-2" data-testid="unanswered-list">
            {data.unanswered.map((item) => (
              <li key={item.candidateId} className={`rounded-lg border p-3 text-sm ${LEVEL_TONE[item.level]}`} data-testid={`unanswered-${item.candidateId}`}>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span><strong>{item.fullName}</strong>{item.dossierRef ? <span className="ml-2 font-mono text-xs text-slate-600">{item.dossierRef}</span> : null}</span>
                  <span className={`text-xs font-bold ${item.level === "critical" ? "text-rose-800" : item.level === "late" ? "text-amber-800" : "text-slate-600"}`}>attend depuis {item.waitLabel}</span>
                </div>
                <p className="mt-1 text-slate-700">« {item.preview} »</p>
                <Button type="button" size="sm" variant="outline" className="mt-2 h-7 px-2 text-xs" onClick={() => open(item.candidateId)}>Ouvrir la fiche et répondre</Button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-4" aria-label="Silence de l'agence">
        <h2 className="flex items-center gap-2 font-black text-slate-950"><VolumeX className="h-5 w-5 text-violet-700" />Dossiers sans nouvelle de l'agence <span className="text-sm font-semibold text-slate-500">({data.counts.silent})</span></h2>
        <p className="text-xs text-slate-600">Le délai dépend de l'étape et de la procédure du dossier (par exemple : e-Visa 2 à 3 jours, attente chez des employeurs ou une autorité de résidence 21 jours).</p>
        {data.silent.length === 0 ? <p className="mt-2 text-sm text-emerald-800">Aucun dossier actif ne manque de nouvelles.</p> : (
          <ul className="mt-3 space-y-2" data-testid="silent-list">
            {data.silent.map((item) => (
              <li key={item.candidateId} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-2 text-sm" data-testid={`silent-${item.candidateId}`}>
                <span><strong>{item.fullName}</strong> <span className="font-mono text-xs text-slate-600">{item.dossierRef}</span> · {item.procedure ? `${item.procedure} · ` : ""}{STATUS_LABEL[item.status] ?? item.status} · <span className="font-semibold text-violet-800">{item.days} j sans nouvelle (cible {item.target} j)</span></span>
                <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => open(item.candidateId)}>Écrire au client</Button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-4" aria-label="Demandes de pièces en retard">
        <h2 className="flex items-center gap-2 font-black text-slate-950"><FileWarning className="h-5 w-5 text-rose-700" />Demandes de pièces en retard <span className="text-sm font-semibold text-slate-500">({data.counts.overdueRequests})</span></h2>
        {data.overdueRequests.length === 0 ? <p className="mt-2 text-sm text-emerald-800">Aucune demande de pièce en retard.</p> : (
          <ul className="mt-3 space-y-2" data-testid="overdue-list">
            {data.overdueRequests.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 p-2 text-sm">
                <span><strong>{item.fullName}</strong> · « {item.documentLabel} » · échéance dépassée de {item.overdueHours < 48 ? `${item.overdueHours} h` : `${Math.floor(item.overdueHours / 24)} j`}</span>
                <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => open(item.candidateId)}>Relancer</Button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-xl border border-indigo-200 bg-indigo-50 p-4" aria-label="Point d'étape automatique">
        <h2 className="flex items-center gap-2 font-black text-indigo-950"><BellRing className="h-5 w-5" />Point d'étape automatique</h2>
        <p className="mt-1 text-sm text-indigo-950">Tous les 14 jours, chaque client actif reçoit l'étape de son dossier et ce qu'il doit faire, sauf si l'agence lui a écrit récemment. E-mail ; WhatsApp seulement avec son accord ; heures de silence respectées ; aucun résultat n'est promis.</p>
        <p className="mt-1 text-xs text-indigo-900" data-testid="progress-preview">{preview.data ? `Aujourd'hui : ${preview.data.due} client(s) en recevraient un maintenant.` : "Calcul de l'aperçu…"}</p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${data.progressUpdateEnabled ? "bg-emerald-100 text-emerald-900" : "bg-slate-200 text-slate-800"}`} data-testid="progress-status">{data.progressUpdateEnabled ? "Activé" : "Désactivé"}</span>
          <Button type="button" size="sm" disabled={toggle.isPending} data-testid="progress-toggle"
            onClick={() => { if (data.progressUpdateEnabled || window.confirm("Activer le point d'étape automatique ? Les clients actifs recevront un message tous les 14 jours (aucun envoi hors heures de bureau).")) toggle.mutate({ sessionToken, enabled: !data.progressUpdateEnabled }); }}>
            {data.progressUpdateEnabled ? "Désactiver" : "Activer"}
          </Button>
        </div>
      </section>
    </div>
  );
}
