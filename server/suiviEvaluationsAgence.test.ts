import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const settings = vi.hoisted(() => new Map<string, string>());
vi.mock("./services/documentDrafts", () => ({
  readDraftSetting: async (_db: unknown, key: string) => settings.get(key) ?? null,
  writeDraftSetting: async (_db: unknown, key: string, value: string) => { settings.set(key, value); },
}));
vi.mock("./storage", () => ({ storagePut: async () => ({ url: "u", key: "k" }) }));
vi.mock("./emailService", () => ({ sendClientNotificationEmail: async () => true }));
vi.mock("./whatsappService", () => ({ isWhatsAppConfigured: () => false, sendWhatsAppMessage: async () => ({ success: false }) }));
vi.mock("./services/procedureCircuit", () => ({ loadCircuitContext: async () => ({}) }));

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const NOW = new Date("2026-11-30T10:00:00Z");
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000);

/** Base factice : chaque requête de lecture rend le jeu suivant, dans l'ordre où le service les pose. */
function fakeDb(datasets: unknown[][]) {
  let index = 0;
  const inserted: Array<Record<string, unknown>> = [];
  const chain: any = { from: () => chain, where: () => chain, orderBy: () => chain, limit: async () => datasets[index++] ?? [] };
  return { db: { select: () => chain, insert: () => ({ values: async (values: Record<string, unknown>) => { inserted.push(values); } }) } as never, inserted };
}

describe("suivi des évaluations de l'agence", () => {
  beforeEach(() => settings.clear());

  const datasets = () => [
    // dossiers en ligne : Belgique études (obligatoire), Canada résidence (obligatoire, déjà en cours), Luxembourg visite (aucune évaluation)
    [
      { id: 1, fullName: "Awa Test", dossierNumber: "3M-2026-0001", destination: "Belgique", visaType: "Visa d'études", candidateId: 11, createdAt: daysAgo(20) },
      { id: 2, fullName: "Jean Test", dossierNumber: "3M-2026-0002", destination: "Canada", visaType: "Résidence permanente", candidateId: 12, createdAt: daysAgo(40) },
      { id: 3, fullName: "Visiteur Test", dossierNumber: "3M-2026-0003", destination: "Luxembourg", visaType: "Visiteur", candidateId: 13, createdAt: daysAgo(40) },
    ],
    [], // dossiers agence
    [], // e-mails des dossiers en ligne
    [{ key: "agency_deliverables:online:2", value: JSON.stringify({ items: { diploma_assessment: { status: "in_progress", startedAt: daysAgo(15).toISOString() } } }) }],
    [{ candidateId: 12, fileType: "diplome" }], // Jean a déjà fourni son diplôme (pas ses relevés)
    [{ id: 100, appId: 1, agencyId: null }],
  ];

  it("liste les évaluations obligatoires à remettre, avec ancienneté et pièces manquantes ; ignore les dossiers sans évaluation", async () => {
    const { loadEvaluationsBoard } = await import("./services/agencyDeliverables");
    const board = await loadEvaluationsBoard(fakeDb(datasets()).db, NOW);
    expect(board.thresholdDays).toBeNull();
    expect(board.rows.map((row) => `${row.fullName}:${row.evaluationKey}:${row.status}`).sort()).toEqual(["Awa Test:diploma_equivalence:pending", "Jean Test:diploma_assessment:in_progress"]);
    const awa = board.rows.find((row) => row.fullName === "Awa Test")!;
    expect(awa.days).toBe(20);
    expect(awa.missingInputs).toEqual(["Diplômes", "Relevés de notes"]);
    const jean = board.rows.find((row) => row.fullName === "Jean Test")!;
    expect(jean.days).toBe(15); // depuis le début de l'évaluation, pas depuis l'ouverture du dossier
    expect(jean.missingInputs).toEqual(["Relevés de notes"]);
    expect(board.rows.every((row) => !row.late)).toBe(true);
  });

  it("sans seuil réglé : aucun rappel (aucune durée supposée) ; avec un seuil : tâche interne et rappel au candidat, une seule fois chacun", async () => {
    const { runDeliverableFollowUp } = await import("./services/agencyDeliverables");
    const off = fakeDb(datasets());
    expect(await runDeliverableFollowUp(off.db, { now: NOW })).toEqual({ enabled: false, tasks: 0, candidateReminders: 0 });
    expect(off.inserted).toHaveLength(0);

    settings.set("deliverable_reminder_days", "10");
    const on = fakeDb([...datasets(), [], [], [], []]);
    const report = await runDeliverableFollowUp(on.db, { now: NOW });
    expect(report.enabled).toBe(true);
    // Awa (20 j, case 100) et Jean (15 j, pas de case) dépassent 10 jours ; seule Awa a un dossier opérationnel pour la tâche.
    expect(report.tasks).toBe(1);
    expect(report.candidateReminders).toBe(2);
    expect(on.inserted.some((row) => String(row.title).startsWith("Évaluation en retard"))).toBe(true);
    expect(on.inserted.filter((row) => row.type === "agency_deliverable_missing").map((row) => row.candidateId).sort()).toEqual([11, 12]);
    const reminder = on.inserted.find((row) => row.candidateId === 11 && row.type === "agency_deliverable_missing")!;
    expect(String(reminder.body)).toContain("Diplômes, Relevés de notes");
    // Le compteur est tenu : un second passage immédiat ne renvoie rien.
    expect(JSON.parse(settings.get("agency_deliverable_reminder:online:1:diploma_equivalence")!)).toMatchObject({ count: 1 });
    const again = await runDeliverableFollowUp(fakeDb([...datasets(), [{ id: 9 }], [], [], []]).db, { now: NOW });
    expect(again.candidateReminders).toBe(0);
  });

  it("le seuil est réglable par l'administrateur, protégé par sa session ; l'onglet et le démarrage sont branchés", () => {
    const router = read("server/routers/adminAgencyDeliverables.ts");
    for (const name of ["board:", "reminderDays:", "setReminderDays:"]) expect(router).toContain(name);
    expect(read("client/src/pages/AdminDashboard.tsx")).toContain('<TabsContent value="agency-evaluations"');
    expect(read("server/_core/index.ts")).toContain("startDeliverablesFollowUpAuto();");
    expect(read("server/services/agencyDeliverables.ts")).toContain("DELIVERABLES_FOLLOWUP_AUTO");
  });
});
