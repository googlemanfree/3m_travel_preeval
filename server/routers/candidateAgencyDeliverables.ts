import { router } from "../_core/trpc";
import { getDb } from "../db";
import { loadCandidateDeliverables } from "../services/agencyDeliverables";
import { resolveCandidateCircuitRef } from "../services/procedureCircuit";
import { candidateProcedure } from "./candidate";

/** Évaluations réalisées par l'agence pour SON dossier : en préparation, en cours ou remises (avec téléchargement). */
export const candidateAgencyDeliverablesRouter = router({
  mine: candidateProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) return [];
    const ref = await resolveCandidateCircuitRef(db, ctx.candidate as { id: number; email: string; activeDossierNumber?: string | null });
    if (!ref) return [];
    return loadCandidateDeliverables(db, ref).catch(() => []);
  }),
});
