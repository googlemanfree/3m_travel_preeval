import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { publicProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { addCircuitDeadline, createAfterDecisionTasks, loadCircuitBoard, loadCircuitState, moveCircuitStep, parseCircuitRef, setCircuitMarker, setCountryStep, updateCircuitDeadline } from "../services/procedureCircuit";
import { requireValidAdminSession } from "./adminAuth";
import { OFFICIAL_DEADLINE_KINDS } from "../../shared/officialDeadlines";

/** Circuit d'étapes métier par procédure : état d'un dossier, passage d'étape (conditions et dérogation motivée), éléments, étapes du pays, échéances, tableau. */
const session = z.string().min(1).max(512);
const dossier = z.string().regex(/^(online|agency)_\d+$/, "Dossier en ligne ou agence attendu.");

async function requireDb() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
  return db;
}
const refOf = (value: string) => {
  const ref = parseCircuitRef(value);
  if (!ref) throw new TRPCError({ code: "BAD_REQUEST", message: "Dossier invalide." });
  return ref;
};

export const adminProcedureCircuitRouter = router({
  state: publicProcedure.input(z.object({ sessionToken: session, dossier })).query(async ({ input }) => {
    await requireValidAdminSession(input.sessionToken);
    return loadCircuitState(await requireDb(), refOf(input.dossier));
  }),

  move: publicProcedure
    .input(z.object({ sessionToken: session, dossier, toKey: z.string().min(1).max(60), overrideReason: z.string().trim().max(500).optional(), note: z.string().trim().max(500).optional() }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);
      return moveCircuitStep(await requireDb(), refOf(input.dossier), input.toKey, { id: admin.id ?? 0, email: admin.email }, { overrideReason: input.overrideReason, note: input.note });
    }),

  setMarker: publicProcedure
    .input(z.object({ sessionToken: session, dossier, key: z.string().min(1).max(60), done: z.boolean() }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);
      return setCircuitMarker(await requireDb(), refOf(input.dossier), input.key, input.done, { id: admin.id ?? 0, email: admin.email });
    }),

  setCountryStep: publicProcedure
    .input(z.object({ sessionToken: session, dossier, stepId: z.string().min(1).max(80), done: z.boolean(), proof: z.string().trim().max(300).optional() }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);
      return setCountryStep(await requireDb(), refOf(input.dossier), input.stepId, input.done, input.proof ?? null, { id: admin.id ?? 0, email: admin.email });
    }),

  addDeadline: publicProcedure
    .input(z.object({
      sessionToken: session, dossier,
      // Libellé facultatif pour un délai officiel typé (le libellé du type est repris), obligatoire pour une échéance libre (contrôlé par le service).
      label: z.string().trim().max(140).optional(),
      dueOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      kind: z.enum(OFFICIAL_DEADLINE_KINDS).optional(),
      eventOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);
      return addCircuitDeadline(await requireDb(), refOf(input.dossier), { label: input.label, dueOn: input.dueOn, kind: input.kind ?? null, eventOn: input.eventOn ?? null }, { id: admin.id ?? 0, email: admin.email });
    }),

  updateDeadline: publicProcedure
    .input(z.object({ sessionToken: session, dossier, id: z.string().min(1).max(60), action: z.enum(["done", "reopen", "remove"]) }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);
      return updateCircuitDeadline(await requireDb(), refOf(input.dossier), input.id, input.action, { id: admin.id ?? 0, email: admin.email });
    }),

  createAfterDecisionTasks: publicProcedure.input(z.object({ sessionToken: session, dossier })).mutation(async ({ input }) => {
    const admin = await requireValidAdminSession(input.sessionToken);
    return createAfterDecisionTasks(await requireDb(), refOf(input.dossier), { id: admin.id ?? 0, email: admin.email });
  }),

  /** Tableau par procédure : colonnes (effectifs, durée moyenne), dossiers incohérents, échéances proches ou dépassées. */
  board: publicProcedure.input(z.object({ sessionToken: session })).query(async ({ input }) => {
    await requireValidAdminSession(input.sessionToken);
    return loadCircuitBoard(await requireDb());
  }),
});
