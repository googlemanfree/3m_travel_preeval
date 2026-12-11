import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { Eye, RefreshCw, Users } from "lucide-react";
import {
  ACCESS_ACTION_LABELS,
  ADMIN_PERMISSIONS,
  ADMIN_PERMISSION_LABELS,
  ADMIN_TEAM_ROLES,
  ADMIN_TEAM_ROLE_DESCRIPTIONS,
  ADMIN_TEAM_ROLE_LABELS,
  ROLE_PERMISSIONS,
  type AdminTeamRole,
} from "@shared/adminTeamRoles";

type Props = { sessionToken: string };

const formatDate = (value: Date | string | null | undefined) => (value ? new Date(value).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" }) : "—");

/**
 * Rôles d'équipe (conseiller, vérificateur, direction) et journal des accès.
 * L'attribution des rôles est réservée au super administrateur ; le journal suit la permission « audit.read ».
 */
export default function AdminTeamRolesPanel({ sessionToken }: Props) {
  const utils = trpc.useUtils();
  const me = trpc.adminTeamRoles.me.useQuery({ sessionToken }, { enabled: Boolean(sessionToken), retry: false, staleTime: 60_000 });
  const canAssign = Boolean(me.data?.canAssignRoles);
  const canReadJournal = Boolean(me.data?.permissions?.["audit.read"]);
  const team = trpc.adminTeamRoles.list.useQuery({ sessionToken }, { enabled: canAssign, retry: false });
  const [emailFilter, setEmailFilter] = useState("");
  const [resourceFilter, setResourceFilter] = useState("");
  const journal = trpc.adminTeamRoles.accessLog.useQuery({ sessionToken, adminEmail: emailFilter, resource: resourceFilter, limit: 100 }, { enabled: canReadJournal, retry: false, staleTime: 15_000 });
  const setRole = trpc.adminTeamRoles.setRole.useMutation({
    onSuccess: () => { toast.success("Rôle mis à jour."); utils.adminTeamRoles.list.invalidate(); utils.adminTeamRoles.accessLog.invalidate(); },
    onError: (error) => toast.error(error.message || "Impossible de modifier le rôle."),
  });

  if (me.isLoading) return null;

  return (
    <Card className="border-0 shadow-sm" data-testid="admin-team-roles-panel">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg"><Users className="h-5 w-5 text-blue-800" aria-hidden="true" />Rôles de l’équipe et journal des accès</CardTitle>
        <p className="text-sm text-slate-600">
          Votre rôle : <strong>{me.data?.role ? ADMIN_TEAM_ROLE_LABELS[me.data.role] : "Non attribué (accès complets, comme avant)"}</strong>.
          Un compte sans rôle garde tous ses accès actuels : les restrictions ne s’appliquent qu’une fois un rôle attribué.
        </p>
      </CardHeader>
      <CardContent className="space-y-6">
        <section aria-labelledby="team-roles-matrix">
          <h3 id="team-roles-matrix" className="mb-2 text-sm font-semibold text-slate-800">Ce que chaque rôle peut faire</h3>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead><tr className="border-b text-left text-xs uppercase tracking-wide text-slate-500"><th className="py-2 pr-3">Action</th>{ADMIN_TEAM_ROLES.map((role) => <th key={role} className="py-2 pr-3">{ADMIN_TEAM_ROLE_LABELS[role]}</th>)}</tr></thead>
              <tbody>
                {ADMIN_PERMISSIONS.map((permission) => (
                  <tr key={permission} className="border-b last:border-0">
                    <td className="py-2 pr-3 text-slate-700">{ADMIN_PERMISSION_LABELS[permission]}</td>
                    {ADMIN_TEAM_ROLES.map((role) => <td key={role} className="py-2 pr-3">{ROLE_PERMISSIONS[role].includes(permission) ? "Oui" : "Non"}</td>)}
                  </tr>
                ))}
                <tr><td className="py-2 pr-3 text-slate-700">Consulter et suivre les dossiers, relancer, déposer des pièces</td>{ADMIN_TEAM_ROLES.map((role) => <td key={role} className="py-2 pr-3">Oui</td>)}</tr>
              </tbody>
            </table>
          </div>
          <ul className="mt-2 space-y-1 text-xs text-slate-600">
            {ADMIN_TEAM_ROLES.map((role) => <li key={role}><strong>{ADMIN_TEAM_ROLE_LABELS[role]}</strong> : {ADMIN_TEAM_ROLE_DESCRIPTIONS[role]}</li>)}
          </ul>
        </section>

        {canAssign && (
          <section aria-labelledby="team-roles-list">
            <h3 id="team-roles-list" className="mb-2 text-sm font-semibold text-slate-800">Attribuer les rôles</h3>
            {team.isLoading ? <p className="text-sm text-slate-500">Chargement…</p> : (
              <ul className="divide-y rounded-lg border">
                {(team.data ?? []).map((account) => (
                  <li key={account.id} className="flex flex-wrap items-center justify-between gap-3 p-3" data-testid={`team-role-row-${account.id}`}>
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900">{account.fullName} {account.status !== "active" && <Badge variant="outline" className="ml-1">{account.status === "suspended" ? "Suspendu" : "Inactif"}</Badge>}</p>
                      <p className="truncate text-xs text-slate-600">{account.email} · dernière connexion {formatDate(account.lastLoginAt)}</p>
                    </div>
                    {account.superAdmin ? <Badge className="bg-blue-900 text-white">Direction (compte principal)</Badge> : (
                      <Select value={account.teamRole ?? "none"} disabled={setRole.isPending} onValueChange={(value) => setRole.mutate({ sessionToken, adminAccountId: account.id, teamRole: value === "none" ? null : (value as AdminTeamRole) })}>
                        <SelectTrigger className="w-56" aria-label={`Rôle de ${account.fullName}`}><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">Non attribué (accès complets)</SelectItem>
                          {ADMIN_TEAM_ROLES.map((role) => <SelectItem key={role} value={role}>{ADMIN_TEAM_ROLE_LABELS[role]}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {canReadJournal && (
          <section aria-labelledby="team-access-journal">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h3 id="team-access-journal" className="flex items-center gap-2 text-sm font-semibold text-slate-800"><Eye className="h-4 w-4" aria-hidden="true" />Journal des accès</h3>
              <Button type="button" variant="outline" size="sm" onClick={() => journal.refetch()} disabled={journal.isFetching}><RefreshCw className="mr-1 h-4 w-4" aria-hidden="true" />Actualiser</Button>
            </div>
            <p className="mb-2 text-xs text-slate-600">Qui a ouvert quelle fiche candidat, consulté une identité passeport ou exporté un dossier. Une même consultation n’est inscrite qu’une fois par quart d’heure.</p>
            <div className="mb-3 grid gap-2 sm:grid-cols-2">
              <Input value={emailFilter} onChange={(event) => setEmailFilter(event.target.value)} placeholder="E-mail du membre de l’équipe" aria-label="Filtrer par membre de l’équipe" />
              <Input value={resourceFilter} onChange={(event) => setResourceFilter(event.target.value)} placeholder="Référence du dossier (ex. agency_12)" aria-label="Filtrer par dossier" />
            </div>
            {journal.isLoading ? <p className="text-sm text-slate-500">Chargement…</p> : (journal.data?.rows ?? []).length === 0 ? <p className="text-sm text-slate-500">Aucun accès enregistré pour ces critères.</p> : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-sm">
                  <thead><tr className="border-b text-left text-xs uppercase tracking-wide text-slate-500"><th className="py-2 pr-3">Date</th><th className="py-2 pr-3">Membre</th><th className="py-2 pr-3">Action</th><th className="py-2 pr-3">Dossier</th></tr></thead>
                  <tbody>
                    {(journal.data?.rows ?? []).map((row) => (
                      <tr key={row.id} className="border-b last:border-0">
                        <td className="py-2 pr-3 whitespace-nowrap">{formatDate(row.createdAt)}</td>
                        <td className="py-2 pr-3">{row.adminEmail}</td>
                        <td className="py-2 pr-3">{ACCESS_ACTION_LABELS[row.action] ?? row.action}{row.outcome === "failure" && <Badge variant="outline" className="ml-2 border-red-200 text-red-700">refusé</Badge>}</td>
                        <td className="py-2 pr-3">{row.resourceId ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
      </CardContent>
    </Card>
  );
}
