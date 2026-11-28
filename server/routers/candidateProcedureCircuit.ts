import { router } from "../_core/trpc";
import { getDb } from "../db";
import { loadCandidateCircuitView, resolveCandidateCircuitRef } from "../services/procedureCircuit";
import { candidateProcedure } from "./candidate";

/** Avancement de SA procédure pour le candidat : étapes validées, progression du pays (avec la date de chaque étape), échéances à venir. */
export const candidateProcedureCircuitRouter = router({
  mine: candidateProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) return null;
    const candidate = ctx.candidate as { id: number; email: string; activeDossierNumber?: string | null };
    const ref = await resolveCandidateCircuitRef(db, candidate);
    if (!ref) return null;
    return loadCandidateCircuitView(db, ref).catch(() => null);
  }),
});
