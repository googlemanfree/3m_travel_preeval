/**
 * Tableau du jour (équipe) et affectation automatique des dossiers aux conseillers.
 *
 *  - `today` : dossiers à traiter aujourd'hui par pays et procédure, bloqués en tête (shared/dailyWorkboard), et charge par conseiller.
 *    Lecture seule ; ouvert à tous les comptes de l'équipe.
 *  - `assignment*` : règles par conseiller (pays, procédures, capacité), aperçu, application, réglage quotidien.
 *    Les écritures sont réservées à la direction (ou à un compte sans rôle d'équipe, dont les accès restent inchangés).
 *    Un dossier déjà confié n'est jamais réaffecté : seule l'affectation manuelle de la fiche 360 peut le changer.
 */
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { buildAdvisorWorkload } from "../../shared/advisorWorkload";
import { currentAdvisorLoad, isOpenDossier } from "../../shared/autoAssignment";
import { nextActionFor } from "../../shared/candidateListMeta";
import { buildDailyWorkboard, WORKBOARD_SCOPES, type WorkboardBlockInput, type WorkboardDossierInput } from "../../shared/dailyWorkboard";
import { PROCEDURE_KINDS } from "../../shared/dossierClassification";
import { DEFAULT_FOLLOW_UP_DAYS } from "../../shared/followUpAlerts";
import { publicProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { getAutoAssignmentSetting, listAssignmentRules, saveAssignmentRule, setAutoAssignmentSetting } from "../services/advisorAssignmentStore";
import { recordAdminAudit } from "../services/adminAudit";
import { getAdminTeamRole } from "../services/adminTeamRolesStore";
import { isSuperAdminEmail, requireAdminSessionFromCookie } from "./adminAuth";

async function dbOrThrow() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Base de données indisponible." });
  return db;
}

type Db = Awaited<ReturnType<typeof dbOrThrow>>;

/** Direction, super administrateur, ou compte sans rôle d'équipe (accès inchangés) : peut régler et lancer l'affectation. */
async function canManageAssignment(db: Db, admin: { id?: number | null; email: string }): Promise<boolean> {
  if (isSuperAdminEmail(admin.email)) return true;
  if (!admin.id) return false;
  const role = await getAdminTeamRole(db, admin.id);
  return role === null || role === "direction";
}

async function requireManager(cookie: string | undefined) {
  const admin = await requireAdminSessionFromCookie(cookie);
  const db = await dbOrThrow();
  if (!(await canManageAssignment(db, admin))) throw new TRPCError({ code: "FORBIDDEN", message: "Réglage réservé à la direction : l’affectation automatique ne peut pas être modifiée avec le rôle Conseiller ou Vérificateur." });
  return { admin, db };
}

export const dailyWorkboardRouter = router({
  today: publicProcedure
    .input(z.object({ scope: z.enum(WORKBOARD_SCOPES).default("all") }))
    .query(async ({ input, ctx }) => {
      const admin = await requireAdminSessionFromCookie(ctx.req.headers.cookie);
      const db = await dbOrThrow();
      const now = new Date();
      const { loadCandidateRecords } = await import("./adminCandidateManagement");
      const { loadFollowUpAlerts } = await import("../services/followUpAlertsLoader");
      const { loadWorkboardClientSignals } = await import("../services/workboardClientSignals");
      const [records, followUp, accounts, clientSignals] = await Promise.all([
        loadCandidateRecords().then((rows) => rows.filter((row) => !row.isTest)),
        loadFollowUpAlerts(db, { staleDays: DEFAULT_FOLLOW_UP_DAYS, now, limit: 500 }).catch((error) => { console.warn("[tableau du jour] relances indisponibles :", (error as Error)?.message ?? error); return null; }),
        import("../services/autoAssignmentRunner").then(({ loadAssignmentRules }) => loadAssignmentRules(db)).then((result) => result.accounts).catch(() => [] as Array<{ email: string; fullName: string }>),
        loadWorkboardClientSignals(db, now).catch((error) => { console.warn("[tableau du jour] gestes des clients indisponibles :", (error as Error)?.message ?? error); return null; }),
      ]);
      const names = new Map(accounts.map((account) => [account.email.toLowerCase(), account.fullName] as const));
      const dossiers: WorkboardDossierInput[] = records.map((record) => ({
        ref: record.id, reference: record.applicationNumber, fullName: record.fullName, source: record.source, stage: record.stage, statusLabel: record.statusLabel,
        destination: record.destination, visaType: record.visaType, assignedTo: record.assignedTo ?? null, lastMovementAt: record.lastMovementAt, createdAt: record.createdAt,
        nextActionLabel: nextActionFor(record).label, email: record.email,
      }));
      const blocks: WorkboardBlockInput[] = (followUp?.alerts ?? []).map((alert) => ({
        ref: alert.ref, kind: alert.kind, idleDays: alert.idleDays, missingDocuments: alert.missingDocuments, fullName: alert.fullName, reference: alert.reference, statusLabel: alert.statusLabel, institutionName: alert.study?.institutionName ?? null,
      }));
      const me = admin.email.toLowerCase();
      const signals = clientSignals ?? [];
      const board = buildDailyWorkboard({ now, dossiers, blocks, clientSignals: signals, scope: input.scope, me });
      const team = input.scope === "all" ? board : buildDailyWorkboard({ now, dossiers, blocks, clientSignals: signals, scope: "all", me });
      const todayByAdvisor: Record<string, { items: number; blocked: number }> = {};
      for (const item of team.groups.flatMap((group) => group.items)) {
        const key = item.assignedTo ?? "";
        const entry = todayByAdvisor[key] ?? { items: 0, blocked: 0 };
        entry.items += 1;
        if (item.reasons[0] === "blocked") entry.blocked += 1;
        todayByAdvisor[key] = entry;
      }
      const workload = buildAdvisorWorkload(records.map((record) => ({ source: record.source, stage: record.stage, assignedTo: record.assignedTo, lastMovementAt: record.lastMovementAt })), now)
        .map((row) => ({ advisor: row.advisor, advisorName: row.advisor ? names.get(row.advisor) ?? row.advisor : null, total: row.total, late: row.late, today: todayByAdvisor[row.advisor ?? ""]?.items ?? 0, blocked: todayByAdvisor[row.advisor ?? ""]?.blocked ?? 0 }));
      return {
        generatedAt: now.toISOString(),
        me,
        scope: input.scope,
        blockedSourceAvailable: followUp !== null,
        clientSourceAvailable: clientSignals !== null,
        staleDays: DEFAULT_FOLLOW_UP_DAYS,
        totals: board.totals,
        groups: board.groups.map((group) => ({ ...group, items: group.items.map((item) => ({ ...item, assignedToName: item.assignedTo ? names.get(item.assignedTo) ?? item.assignedTo : null })) })),
        workload,
      };
    }),

  /** Règles d'affectation par conseiller, charge actuelle et réglage quotidien. Lecture : toute l'équipe. */
  assignmentSettings: publicProcedure.query(async ({ ctx }) => {
    const admin = await requireAdminSessionFromCookie(ctx.req.headers.cookie);
    const db = await dbOrThrow();
    const { loadCandidateRecords } = await import("./adminCandidateManagement");
    const { loadAssignmentRules } = await import("../services/autoAssignmentRunner");
    const [{ accounts }, stored, setting, records, canManage] = await Promise.all([
      loadAssignmentRules(db), listAssignmentRules(db), getAutoAssignmentSetting(db),
      loadCandidateRecords().then((rows) => rows.filter((row) => !row.isTest)), canManageAssignment(db, admin),
    ]);
    const load = currentAdvisorLoad(records.map((record) => ({ ref: record.id, reference: record.applicationNumber, fullName: record.fullName, source: record.source, stage: record.stage, destination: record.destination, visaType: record.visaType, assignedTo: record.assignedTo })));
    const unassignedOpen = records.filter((record) => isOpenDossier(record) && !record.assignedTo).length;
    // pays déjà présents dans les dossiers ouverts : suggestions de saisie
    const countryOptions = Array.from(new Set(records.filter((record) => isOpenDossier(record)).map((record) => String(record.destination ?? "").trim()).filter((value) => value && !/^non sp[eé]cifi/i.test(value)))).sort((a, b) => a.localeCompare(b, "fr")).slice(0, 200);
    return {
      canManage,
      autoEnabled: setting.autoEnabled,
      autoUpdatedBy: setting.updatedBy,
      autoUpdatedAt: setting.updatedAt,
      unassignedOpen,
      countryOptions,
      procedureKinds: [...PROCEDURE_KINDS],
      advisors: accounts.map((account) => {
        const rule = stored.get(account.id) ?? null;
        return { id: account.id, email: account.email.toLowerCase(), fullName: account.fullName, status: account.status, openLoad: load[account.email.toLowerCase()] ?? 0, rule };
      }),
    };
  }),

  saveAssignmentRule: publicProcedure
    .input(z.object({
      adminAccountId: z.number().int().positive(),
      rule: z.object({ countries: z.array(z.string().trim().min(1).max(120)).max(60), procedures: z.array(z.enum(PROCEDURE_KINDS)).max(PROCEDURE_KINDS.length), maxOpen: z.number().int().min(1).max(500).nullable(), active: z.boolean() }).nullable(),
    }))
    .mutation(async ({ input, ctx }) => {
      const { admin, db } = await requireManager(ctx.req.headers.cookie);
      await saveAssignmentRule(db, input.adminAccountId, input.rule, admin.email);
      await recordAdminAudit({ adminAccountId: admin.id ?? null, adminEmail: admin.email, action: "assignment_rule_changed", category: "mutation", resourceType: "admin_account", resourceId: String(input.adminAccountId), details: { rule: input.rule } } as any);
      return { success: true };
    }),

  setAutoAssignment: publicProcedure
    .input(z.object({ autoEnabled: z.boolean() }))
    .mutation(async ({ input, ctx }) => {
      const { admin, db } = await requireManager(ctx.req.headers.cookie);
      await setAutoAssignmentSetting(db, input.autoEnabled, admin.email);
      await recordAdminAudit({ adminAccountId: admin.id ?? null, adminEmail: admin.email, action: "auto_assignment_toggled", category: "mutation", resourceType: "setting", resourceId: "advisor_assignment", details: { autoEnabled: input.autoEnabled } } as any);
      return { success: true, autoEnabled: input.autoEnabled };
    }),

  /** Aperçu : qui recevrait quel dossier sans responsable. Rien n'est écrit. */
  previewAssignment: publicProcedure.query(async ({ ctx }) => {
    await requireAdminSessionFromCookie(ctx.req.headers.cookie);
    const db = await dbOrThrow();
    const { computeAssignmentPlan } = await import("../services/autoAssignmentRunner");
    return computeAssignmentPlan(db);
  }),

  /** Applique les propositions cochées (ou toutes) : seulement aux dossiers toujours sans responsable. */
  applyAssignment: publicProcedure
    .input(z.object({ refs: z.array(z.string().regex(/^(online|agency)_\d+$/)).min(1).max(500) }))
    .mutation(async ({ input, ctx }) => {
      const { admin, db } = await requireManager(ctx.req.headers.cookie);
      const { runAutoAssignment } = await import("../services/autoAssignmentRunner");
      const result = await runAutoAssignment(db, { actorEmail: admin.email, actorId: admin.id ?? null, onlyRefs: input.refs, origin: "manual" });
      return {
        assigned: result.assigned.map((proposal) => ({ ref: proposal.ref, fullName: proposal.fullName, advisorEmail: proposal.advisorEmail, advisorName: proposal.advisorName })),
        skipped: result.skipped.length,
        unmatched: result.plan.unmatched.length,
      };
    }),
});
