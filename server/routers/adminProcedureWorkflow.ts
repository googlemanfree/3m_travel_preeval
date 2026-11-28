import { TRPCError } from "@trpc/server";
import { and, asc, eq, inArray, isNull, or } from "drizzle-orm";
import { z } from "zod";
import { candidates } from "../../drizzle/schema";
import { caseActivityLogs, caseTasks, cases } from "../../drizzle/caseTrackingSchema";
import { AUTO_TASK_PREFIX, validateValidityRules, type ValidityRule } from "../../shared/procedureWorkflow";
import { TARIFF_KINDS } from "../../shared/openingFeeTariff";
import { publicProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { loadValidityAlerts, planProcedureTasks, readValidityRules, saveValidityRules } from "../services/procedureWorkflow";
import { requireValidAdminSession } from "./adminAuth";

/** Circuit de traitement par procédure : mes tâches, génération des tâches de l'étape, alertes et règles de validité du passeport. */
const session = z.string().min(1).max(512);

async function requireDb() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
  return db;
}

const stripTag = (description: string | null): string => String(description ?? "").replace(/^\[auto:[^\]]*\]\s*/, "");

export const adminProcedureWorkflowRouter = router({
  /** Tâches ouvertes qui m'attendent : les miennes et celles que personne n'a encore prises. */
  myTasks: publicProcedure.input(z.object({ sessionToken: session })).query(async ({ input }) => {
    const admin = await requireValidAdminSession(input.sessionToken);
    const db = await requireDb();
    const rows = await db
      .select({ id: caseTasks.id, title: caseTasks.title, description: caseTasks.description, dueAt: caseTasks.dueAt, assignedAdminId: caseTasks.assignedAdminId, caseNumber: cases.caseNumber, country: cases.countryTarget, visaType: cases.visaType, candidateId: cases.candidateId, fullName: candidates.fullName })
      .from(caseTasks)
      .innerJoin(cases, eq(cases.id, caseTasks.caseId))
      .leftJoin(candidates, eq(candidates.id, cases.candidateId))
      .where(and(inArray(caseTasks.taskStatus, ["open", "in_progress"]), or(eq(caseTasks.assignedAdminId, admin.id), isNull(caseTasks.assignedAdminId))))
      .orderBy(asc(caseTasks.dueAt))
      .limit(300);
    const now = Date.now();
    const tasks = rows.map((row) => ({
      id: row.id, title: row.title, description: stripTag(row.description), auto: String(row.description ?? "").startsWith(AUTO_TASK_PREFIX),
      dueAt: row.dueAt ? new Date(row.dueAt).toISOString() : null, overdue: row.dueAt ? new Date(row.dueAt).getTime() < now : false,
      mine: row.assignedAdminId === admin.id, dossier: row.caseNumber, procedure: [row.country, row.visaType].filter(Boolean).join(" · ") || null,
      candidateId: row.candidateId ?? null, fullName: row.fullName ?? null,
    }));
    return { tasks, counts: { total: tasks.length, overdue: tasks.filter((task) => task.overdue).length } };
  }),

  completeTask: publicProcedure.input(z.object({ sessionToken: session, taskId: z.number().int().positive() })).mutation(async ({ input }) => {
    const admin = await requireValidAdminSession(input.sessionToken);
    const db = await requireDb();
    const [task] = await db.select().from(caseTasks).where(eq(caseTasks.id, input.taskId)).limit(1);
    if (!task) throw new TRPCError({ code: "NOT_FOUND", message: "Tâche introuvable." });
    await db.update(caseTasks).set({ taskStatus: "completed" }).where(eq(caseTasks.id, task.id));
    await db.insert(caseActivityLogs).values({ caseId: task.caseId, actorRole: "admin", actorId: admin.id, actionType: "task_completed", entityType: "task", entityId: String(task.id), description: `Tâche terminée : ${task.title}` }).catch(() => undefined);
    return { success: true as const };
  }),

  /** Prend une tâche non attribuée. */
  claimTask: publicProcedure.input(z.object({ sessionToken: session, taskId: z.number().int().positive() })).mutation(async ({ input }) => {
    const admin = await requireValidAdminSession(input.sessionToken);
    const db = await requireDb();
    await db.update(caseTasks).set({ assignedAdminId: admin.id, taskStatus: "in_progress" }).where(and(eq(caseTasks.id, input.taskId), isNull(caseTasks.assignedAdminId)));
    return { success: true as const };
  }),

  previewTasks: publicProcedure.input(z.object({ sessionToken: session })).query(async ({ input }) => {
    await requireValidAdminSession(input.sessionToken);
    return planProcedureTasks(await requireDb(), { dryRun: true });
  }),

  generateTasks: publicProcedure.input(z.object({ sessionToken: session })).mutation(async ({ input }) => {
    await requireValidAdminSession(input.sessionToken);
    return planProcedureTasks(await requireDb());
  }),

  validityAlerts: publicProcedure.input(z.object({ sessionToken: session })).query(async ({ input }) => {
    await requireValidAdminSession(input.sessionToken);
    return loadValidityAlerts(await requireDb());
  }),

  validityRules: publicProcedure.input(z.object({ sessionToken: session })).query(async ({ input }) => {
    await requireValidAdminSession(input.sessionToken);
    return { rules: await readValidityRules(await requireDb()) };
  }),

  saveValidityRules: publicProcedure.input(z.object({ sessionToken: session, rules: z.array(z.object({ country: z.string().trim().max(80).nullable(), kind: z.enum(TARIFF_KINDS as [string, ...string[]]).nullable(), months: z.number().int().min(0).max(24) })).max(200) })).mutation(async ({ input }) => {
    await requireValidAdminSession(input.sessionToken);
    const rules = input.rules.map((rule) => ({ country: rule.country?.trim() ? rule.country.trim() : null, kind: rule.kind as never, months: rule.months })) as ValidityRule[];
    const error = validateValidityRules(rules);
    if (error) throw new TRPCError({ code: "BAD_REQUEST", message: error });
    await saveValidityRules(await requireDb(), rules);
    return { saved: rules.length };
  }),
});
