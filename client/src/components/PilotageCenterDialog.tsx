import { buildProtocolTwoReminderMessage } from "@shared/protocolTwoFollowUps";
import { useState } from "react";
import { AlertTriangle, CheckCircle2, MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { backupStatus } from "@shared/advisorWorkload";
import { buildAccessReminderMessage, buildRelanceMessage, whatsappLink } from "@shared/candidateRelance";
import { openAndEvaluateUrl } from "@/lib/openAndEvaluate";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import CashJournalPanel from "@/components/CashJournalPanel";
import PageReviewRegistry from "@/components/PageReviewRegistry";
import HiringNeedsPanel from "@/components/HiringNeedsPanel";
import AgendaPanel from "@/components/AgendaPanel";
import TransparencyReportPanel from "@/components/TransparencyReportPanel";
import TestAccountsPanel from "@/components/TestAccountsPanel";
import { getAdminSessionToken } from "@/lib/adminSession";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

const STAGE_LABELS: Record<string, string> = { nouveau: "Nouveau", evaluation: "Évaluation", paiement: "Paiement", documents: "Documents", traitement: "Traitement" };
const openUrl = (id: string) => (/^(online|agency|account)_\d+$/.test(id) ? `/admin?open=${id}` : null);

function messageFor(sectionKey: string, item: { fullName: string; detail: string; id: string; protocolTwo?: { employer: string; position: string } }, phoneLink: boolean): string | null {
  if (!phoneLink) return null;
  const url = `${window.location.origin}/mon-espace`;
  if (sectionKey === "payments_relaunch") return buildRelanceMessage("relaunch_payment", { fullName: item.fullName, url });
  if (sectionKey === "payments_validate") return buildRelanceMessage("validate_payment", { fullName: item.fullName, url });
  if (sectionKey === "documents_silent") return buildRelanceMessage("follow", { fullName: item.fullName, url });
  if (sectionKey === "protocol2_waiting" && item.protocolTwo) return buildProtocolTwoReminderMessage({ fullName: item.fullName, employer: item.protocolTwo.employer, position: item.protocolTwo.position, url });
  if (sectionKey === "access") return buildAccessReminderMessage({ fullName: item.fullName, loginEmail: item.detail.split(" · ")[0], url: `${window.location.origin}/login`, expired: item.detail.includes("expiré") });
  return null;
}

function RefundChoice({ candidateId, entryId, onDone }: { candidateId: string; entryId: string; onDone: () => void }) {
  const mutation = trpc.adminPaymentLedger.setRefundPolicy.useMutation({
    onSuccess: () => { toast.success("Remboursabilité enregistrée"); onDone(); },
    onError: (error) => toast.error("Remboursabilité non enregistrée", { description: error.message }),
  });
  const choose = (refundPolicy: "refundable" | "non_refundable") => mutation.mutate({ sessionToken: getAdminSessionToken() ?? "", candidateId, entryId, refundPolicy });
  return (
    <span className="flex gap-1" data-testid="pilotage-refund-choice">
      <Button type="button" size="sm" variant="outline" className="h-9 border-emerald-300 bg-white text-emerald-900 hover:bg-emerald-50" disabled={mutation.isPending} data-testid="pilotage-refund-yes" onClick={() => choose("refundable")}>Remboursable</Button>
      <Button type="button" size="sm" variant="outline" className="h-9 border-rose-300 bg-white text-rose-900 hover:bg-rose-50" disabled={mutation.isPending} data-testid="pilotage-refund-no" onClick={() => choose("non_refundable")}>Non remboursable</Button>
    </span>
  );
}

function TodayTab() {
  const utils = trpc.useUtils();
  const query = trpc.adminCandidateManagement.todayCenter.useQuery(undefined, { staleTime: 60_000, retry: false });
  if (query.isLoading) return <p role="status" className="text-sm text-slate-700">Chargement…</p>;
  if (query.error) return <p role="alert" className="text-sm text-red-800">Impossible de charger : {query.error.message}</p>;
  const sections = query.data?.sections ?? [];
  const total = sections.reduce((sum, section) => sum + section.count, 0);
  return (
    <div className="space-y-4" data-testid="pilotage-today">
      <p className="text-sm font-semibold text-slate-900" data-testid="pilotage-today-total">{total === 0 ? "Rien en attente : tout est à jour." : `${total} point(s) en attente.`}</p>
      {sections.filter((section) => section.count > 0).map((section) => (
        <section key={section.key} className="space-y-1.5 rounded-xl border border-slate-200 p-3" data-testid={`pilotage-section-${section.key}`}>
          <div className="flex items-baseline justify-between gap-2"><h4 className="font-bold text-slate-950">{section.title} <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs">{section.count}</span></h4><p className="text-xs text-slate-600">{section.hint}</p></div>
          <ul className="space-y-1">
            {section.items.map((item) => {
              const href = openUrl(item.id);
              const message = messageFor(section.key, item, Boolean(item.phone));
              const wa = message ? whatsappLink(item.phone, message) : null;
              return (
                <li key={`${section.key}-${item.id}`} className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 p-2 text-sm">
                  <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{item.fullName}</span><span className="block truncate text-xs text-slate-600">{item.detail}</span></span>
                  {item.refund && <RefundChoice candidateId={item.refund.candidateId} entryId={item.refund.entryId} onDone={() => void utils.adminCandidateManagement.todayCenter.invalidate()} />}
                  {wa && <Button asChild size="sm" className="bg-green-600 text-white hover:bg-green-700"><a href={wa} target="_blank" rel="noopener noreferrer"><MessageCircle className="mr-1 h-4 w-4" aria-hidden="true" />Relancer</a></Button>}
                  {href && <Button asChild size="sm" variant="outline" className="bg-white"><a href={href}>Ouvrir</a></Button>}
                </li>
              );
            })}
          </ul>
          {section.count > section.items.length && <p className="text-xs text-slate-600">… et {section.count - section.items.length} autre(s) dans la liste des candidatures.</p>}
        </section>
      ))}
    </div>
  );
}

function WorkloadTab() {
  const query = trpc.adminCandidateManagement.advisorWorkload.useQuery(undefined, { staleTime: 60_000, retry: false });
  if (query.isLoading) return <p role="status" className="text-sm text-slate-700">Chargement…</p>;
  if (query.error) return <p role="alert" className="text-sm text-red-800">Impossible de charger : {query.error.message}</p>;
  const rows = query.data?.rows ?? [];
  if (rows.length === 0) return <p className="text-sm text-slate-700">Aucun dossier ouvert en cours.</p>;
  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200" data-testid="pilotage-workload">
      <table className="w-full text-left text-sm">
        <thead className="bg-slate-50 text-xs"><tr><th className="px-3 py-2">Conseiller</th><th className="px-3 py-2">Dossiers en cours</th><th className="px-3 py-2">En retard</th><th className="px-3 py-2">Échéance proche</th><th className="px-3 py-2">Dernier mouvement (moy.)</th><th className="px-3 py-2">Répartition</th></tr></thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.advisor ?? "none"} className={`border-t ${row.advisor === null ? "bg-amber-50/60" : ""}`} data-testid="pilotage-workload-row">
              <td className="px-3 py-2 font-semibold">{row.advisorName ?? "Sans responsable"}</td>
              <td className="px-3 py-2">{row.total}</td>
              <td className={`px-3 py-2 font-semibold ${row.late > 0 ? "text-red-800" : ""}`}>{row.late}</td>
              <td className="px-3 py-2">{row.soon}</td>
              <td className="px-3 py-2">{row.avgDaysSinceMovement} j</td>
              <td className="px-3 py-2 text-xs text-slate-700">{Object.entries(row.byStage).map(([stage, n]) => `${STAGE_LABELS[stage] ?? stage} ${n}`).join(" · ")}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function HealthTab() {
  const utils = trpc.useUtils();
  const query = trpc.adminCandidateManagement.dataHealth.useQuery(undefined, { staleTime: 60_000, retry: false });
  const record = trpc.adminCandidateManagement.recordBackup.useMutation({ onSuccess: () => { toast.success("Sauvegarde inscrite au journal."); void utils.adminCandidateManagement.dataHealth.invalidate(); }, onError: (error) => toast.error(error.message) });
  const [note, setNote] = useState("");
  if (query.isLoading) return <p role="status" className="text-sm text-slate-700">Chargement…</p>;
  if (query.error || !query.data) return <p role="alert" className="text-sm text-red-800">Impossible de charger : {query.error?.message}</p>;
  const health = query.data;
  const status = backupStatus(health.backup.log, new Date());
  return (
    <div className="space-y-4" data-testid="pilotage-health">
      <section className="grid gap-2 sm:grid-cols-4">
        {([["Dossiers en ligne", health.totals.applications], ["Dossiers agence", health.totals.agencyDossiers], ["Comptes clients", health.totals.accounts], ["Documents", health.totals.documents]] as const).map(([label, value]) => (
          <div key={label} className="rounded-lg border border-slate-200 p-2"><p className="text-xs text-slate-600">{label}</p><p className="text-lg font-bold">{value < 0 ? "—" : value}</p></div>
        ))}
      </section>
      <AddressDiagnostic />
      <p className="text-xs text-slate-600">Base de données : réponse en {health.databaseMs} ms · stockage des fichiers : {health.storageDriver === "s3" ? "S3" : "Manus"}.</p>
      <section className="space-y-1" aria-label="Anomalies">
        <h4 className="font-bold text-slate-950">Anomalies à traiter</h4>
        {health.anomalies.map((anomaly) => (
          <p key={anomaly.key} className={`flex items-center gap-2 rounded-lg border p-2 text-sm ${anomaly.count > 0 ? (anomaly.severity === "high" ? "border-red-300 bg-red-50" : "border-amber-200 bg-amber-50") : "border-emerald-200 bg-emerald-50"}`} data-testid={`pilotage-anomaly-${anomaly.key}`} data-count={anomaly.count}>
            {anomaly.count > 0 ? <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" /> : <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />}
            <span className="flex-1">{anomaly.label}</span><strong>{anomaly.count < 0 ? "—" : anomaly.count}</strong>
          </p>
        ))}
      </section>
      <section className="space-y-2 rounded-xl border border-slate-200 p-3" aria-label="Sauvegardes">
        <h4 className="font-bold text-slate-950">Sauvegardes de la base</h4>
        <p className={`text-sm font-semibold ${status.state === "ok" ? "text-emerald-800" : "text-red-800"}`} data-testid="pilotage-backup-state">
          {status.state === "none" ? "Aucune sauvegarde inscrite au journal." : status.state === "stale" ? `Dernière sauvegarde il y a ${status.ageDays} jours : refaites-en une.` : `Dernière sauvegarde il y a ${status.ageDays} jour(s).`}
        </p>
        <p className="text-xs text-slate-600">Ce journal ne fait pas la sauvegarde : il garde la trace de celles que vous faites (voir « scripts/backup-database.sh »). Inscrivez-la ici juste après.</p>
        <div className="flex flex-wrap gap-2">
          <input value={note} onChange={(event) => setNote(event.target.value)} maxLength={200} placeholder="Note (facultatif) : où est rangé le fichier…" aria-label="Note de sauvegarde" className="min-w-0 flex-1 rounded-md border border-slate-300 px-2 py-1 text-sm" data-testid="pilotage-backup-note" />
          <Button type="button" size="sm" disabled={record.isPending} onClick={() => record.mutate({ note })} data-testid="pilotage-backup-record">J’ai fait une sauvegarde</Button>
        </div>
        {health.backup.log.length > 0 && <ul className="text-xs text-slate-700">{health.backup.log.map((entry) => <li key={entry.at}>{new Date(entry.at).toLocaleString("fr-FR")} · {entry.by}{entry.note ? ` · ${entry.note}` : ""}</li>)}</ul>}
      </section>
    </div>
  );
}

function AddressDiagnostic() {
  const query = trpc.adminCandidateManagement.clientAddressCheck.useQuery(undefined, { retry: false, staleTime: 60_000 });
  const data = query.data;
  if (!data) return null;
  return (
    <p className="rounded-lg border border-slate-200 p-2 text-xs text-slate-700" data-testid="pilotage-address-check">
      Limites anti-abus : le serveur voit {data.forwardedEntries} relais ; première adresse {data.first ?? "—"}, dernière {data.last ?? "—"}, connexion directe {data.socket ?? "—"}.
      {data.sameFirstAndLast ? " Un seul relais : les adresses se confondent, les limites par adresse sont fiables." : " Plusieurs relais : la première adresse peut être fixée par l'appelant ; un plafond large sur la dernière adresse protège contre un balayage."}
    </p>
  );
}

export function PilotageCenterDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[88vh] max-w-4xl overflow-y-auto" data-testid="pilotage-dialog">
        <DialogHeader>
          <DialogTitle>Pilotage du jour</DialogTitle>
          <DialogDescription>Ce qui attend une action, la charge de l’équipe et la santé des données. Rien ne part sans votre clic.</DialogDescription>
        </DialogHeader>
        <Tabs defaultValue="today">
          <TabsList><TabsTrigger value="today" data-testid="pilotage-tab-today">À faire aujourd’hui</TabsTrigger><TabsTrigger value="workload" data-testid="pilotage-tab-workload">Charge des conseillers</TabsTrigger><TabsTrigger value="health" data-testid="pilotage-tab-health">Santé des données</TabsTrigger><TabsTrigger value="cash" data-testid="pilotage-tab-cash">Caisse du jour</TabsTrigger><TabsTrigger value="review" data-testid="pilotage-tab-review">Relecture des pages</TabsTrigger><TabsTrigger value="hiring" data-testid="pilotage-tab-hiring">Besoins employeurs</TabsTrigger><TabsTrigger value="agenda" data-testid="pilotage-tab-agenda">Agenda</TabsTrigger><TabsTrigger value="transparency" data-testid="pilotage-tab-transparency">Transparence</TabsTrigger><TabsTrigger value="tests" data-testid="pilotage-tab-tests">Comptes de test</TabsTrigger></TabsList>
          <TabsContent value="today" className="pt-3">{open && <TodayTab />}</TabsContent>
          <TabsContent value="workload" className="pt-3"><WorkloadTab /></TabsContent>
          <TabsContent value="health" className="pt-3"><HealthTab /></TabsContent>
          <TabsContent value="cash" className="pt-3">{open && <CashJournalPanel />}</TabsContent>
          <TabsContent value="tests" className="pt-3">{open && <TestAccountsPanel />}</TabsContent>
          <TabsContent value="transparency" className="pt-3">{open && <TransparencyReportPanel />}</TabsContent>
          <TabsContent value="agenda" className="pt-3">{open && <AgendaPanel />}</TabsContent>
          <TabsContent value="hiring" className="pt-3">{open && <HiringNeedsPanel sessionToken={getAdminSessionToken() ?? ""} />}</TabsContent>
          <TabsContent value="review" className="pt-3">{open && <PageReviewRegistry sessionToken={getAdminSessionToken() ?? ""} />}</TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
