/**
 * Affectation automatique : charge les dossiers, les comptes actifs et leurs règles, calcule le plan (shared/autoAssignment)
 * et, si demandé, l'applique dossier par dossier avec une écriture conditionnelle (jamais de réaffectation).
 * Utilisé par l'écran « Tableau du jour » (aperçu puis application) et par l'automatisation quotidienne du pilotage (si activée).
 */
import { adminAccounts } from "../../drizzle/schema";
import { planAutoAssignment, type AssignmentPlan, type AssignmentProposal, type AssignmentRule } from "../../shared/autoAssignment";
import type { getDb } from "../db";
import { recordAdminAudit } from "./adminAudit";
import { listAssignmentRules, writeProposedAssignment } from "./advisorAssignmentStore";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

export async function loadAssignmentRules(db: Db): Promise<{ rules: AssignmentRule[]; accounts: Array<{ id: number; email: string; fullName: string; status: string }> }> {
  const [accounts, stored] = await Promise.all([
    db.select({ id: adminAccounts.id, email: adminAccounts.email, fullName: adminAccounts.fullName, status: adminAccounts.status }).from(adminAccounts).orderBy(adminAccounts.fullName),
    listAssignmentRules(db),
  ]);
  const rules: AssignmentRule[] = [];
  for (const account of accounts) {
    const rule = stored.get(account.id);
    // un compte inactif ou suspendu ne reçoit jamais de dossier, même si sa règle est restée active
    if (!rule || account.status !== "active") continue;
    rules.push({ adminEmail: account.email.toLowerCase(), adminName: account.fullName, countries: rule.countries, procedures: rule.procedures, maxOpen: rule.maxOpen, active: rule.active });
  }
  return { rules, accounts };
}

export async function computeAssignmentPlan(db: Db, options: { onlyRefs?: string[] } = {}): Promise<AssignmentPlan> {
  const { loadCandidateRecords } = await import("../routers/adminCandidateManagement");
  const records = (await loadCandidateRecords()).filter((record) => !record.isTest);
  const { rules } = await loadAssignmentRules(db);
  return planAutoAssignment({
    dossiers: records.map((record) => ({ ref: record.id, reference: record.applicationNumber, fullName: record.fullName, source: record.source, stage: record.stage, destination: record.destination, visaType: record.visaType, assignedTo: record.assignedTo, createdAt: record.createdAt })),
    rules,
    onlyRefs: options.onlyRefs,
  });
}

export type AssignmentRunResult = { plan: AssignmentPlan; assigned: AssignmentProposal[]; skipped: AssignmentProposal[] };

/** Applique le plan : chaque dossier n'est écrit que s'il est toujours sans responsable ; chaque affectation est inscrite au journal d'audit. */
export async function runAutoAssignment(db: Db, options: { actorEmail: string; actorId?: number | null; onlyRefs?: string[]; dryRun?: boolean; origin: "manual" | "daily" }): Promise<AssignmentRunResult> {
  const plan = await computeAssignmentPlan(db, { onlyRefs: options.onlyRefs });
  if (options.dryRun) return { plan, assigned: [], skipped: [] };
  const assigned: AssignmentProposal[] = [];
  const skipped: AssignmentProposal[] = [];
  for (const proposal of plan.proposals) {
    const written = await writeProposedAssignment(db, proposal).catch((error) => { console.error("[affectation] écriture impossible", proposal.ref, error); return false; });
    if (!written) { skipped.push(proposal); continue; }
    assigned.push(proposal);
    await recordAdminAudit({ adminAccountId: options.actorId ?? null, adminEmail: options.actorEmail, action: "dossier_advisor_auto_assigned", category: "mutation", resourceType: "dossier", resourceId: proposal.ref, details: { assignee: proposal.advisorEmail, origin: options.origin, reason: proposal.reason } } as any);
  }
  if (assigned.length) {
    const { resetCandidateRecordsShareForTests } = await import("../routers/adminCandidateManagement");
    resetCandidateRecordsShareForTests();
  }
  return { plan, assigned, skipped };
}
