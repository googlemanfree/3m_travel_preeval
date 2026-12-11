import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { processingDelay, STAGE_TARGET_DAYS } from "../shared/processingDelay";
import { ADMIN_STAGE_SLA_DAYS } from "../shared/journeyStepSla";

const read = (path: string) => readFileSync(resolve(__dirname, "..", path), "utf8");
const now = new Date("2026-11-30T12:00:00Z");
const ago = (days: number) => new Date(now.getTime() - days * 86_400_000);

describe("délais de traitement", () => {
  it("reprend les délais indicatifs du parcours (une seule source de vérité)", () => {
    expect(STAGE_TARGET_DAYS.nouveau).toBe(ADMIN_STAGE_SLA_DAYS.PENDING_48H);
    expect(STAGE_TARGET_DAYS.evaluation).toBe(ADMIN_STAGE_SLA_DAYS.PENDING_48H);
    expect(STAGE_TARGET_DAYS.paiement).toBe(ADMIN_STAGE_SLA_DAYS.PUBLISHED);
    expect(STAGE_TARGET_DAYS.documents).toBe(ADMIN_STAGE_SLA_DAYS.DOCUMENTS_CHECK);
    expect(STAGE_TARGET_DAYS.traitement).toBe(ADMIN_STAGE_SLA_DAYS.SUBMITTED);
  });
  it("en retard : jours depuis le dernier mouvement au-delà du délai de l'étape", () => {
    expect(processingDelay({ stage: "documents", lastMovementAt: ago(14), now })).toMatchObject({ tone: "late", daysIn: 14, targetDays: 10, daysLate: 4, label: "En retard de 4 j" });
  });
  it("bientôt : le dernier jour avant l'échéance, puis le jour même", () => {
    expect(processingDelay({ stage: "documents", lastMovementAt: ago(9), now })).toMatchObject({ tone: "soon", label: "Échéance demain" });
    expect(processingDelay({ stage: "documents", lastMovementAt: ago(10), now })).toMatchObject({ tone: "soon", label: "Échéance aujourd’hui" });
  });
  it("dans les délais sinon", () => {
    expect(processingDelay({ stage: "traitement", lastMovementAt: ago(3), now }).tone).toBe("ok");
  });
  it("pas de délai pour un compte sans dossier, un dossier décidé ou une date inconnue", () => {
    expect(processingDelay({ stage: "documents", source: "compte", lastMovementAt: ago(90), now }).tone).toBe("none");
    expect(processingDelay({ stage: "approuve", lastMovementAt: ago(90), now }).tone).toBe("none");
    expect(processingDelay({ stage: "refuse", lastMovementAt: ago(90), now }).tone).toBe("none");
    expect(processingDelay({ stage: "documents", lastMovementAt: null, now }).tone).toBe("none");
    expect(processingDelay({ stage: "documents", lastMovementAt: "pas une date", now }).tone).toBe("none");
  });
  it("une date dans le futur ne donne jamais un retard négatif", () => {
    expect(processingDelay({ stage: "paiement", lastMovementAt: new Date(now.getTime() + 86_400_000), now })).toMatchObject({ daysIn: 0, tone: "ok" });
  });
});

describe("responsable et délais · câblage", () => {
  it("la liste filtre par responsable (SQL et mémoire), trie par retard et expose le dernier mouvement", () => {
    const sql = read("server/services/candidateListQuery.ts");
    expect(sql).toContain('filter.assignee === "none"');
    expect(sql).toContain('filter.sortBy === "retard"');
    expect(sql).toContain("${def.lastMovement} AS lastmovement");
    const router = read("server/routers/adminCandidateManagement.ts");
    expect(router).toContain('assignee: z.string().trim().toLowerCase().max(320).default("all")');
    expect(router).toContain('rawInput.assignee === "mine"');
    expect(router).toContain('"retard", "pays"]).default("createdAt")');
    expect(read("server/routers/adminSavedViews.ts")).toContain('"retard"');
  });
  it("l'écran propose le filtre « Mes dossiers / Sans responsable », l'assignation par lot (avec confirmation) et la pastille de retard", () => {
    const client = read("client/src/pages/CandidatesManager.tsx");
    for (const id of ["assignee-filter", "assign-select", "assign-run", "delay-badge", "assignee-badge"]) expect(client).toContain(`data-testid="${id}"`);
    expect(client).toContain("trpc.admin.assignDossierAdvisor.useMutation");
    expect(client).toMatch(/window\.confirm\(email \?/);
  });
  it("la liste des conseillers est réservée aux administrateurs connectés", () => {
    const router = read("server/routers/adminCandidateManagement.ts");
    const block = router.slice(router.indexOf("advisorsList: publicProcedure"), router.indexOf("nextDocumentsToReview: publicProcedure"));
    expect(block).toContain("requireAdminSessionFromCookie");
    expect(block).not.toMatch(/\.(update|delete|insert)\(/);
  });
});
