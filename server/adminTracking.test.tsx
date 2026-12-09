// @vitest-environment jsdom
import React from "react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { buildTrackingDashboard, formatTrackingDays, stageDurations, type TrackedDossier } from "../shared/adminTracking";

(globalThis as any).React = React;

const state = vi.hoisted(() => ({ data: undefined as any, calls: [] as any[] }));
vi.mock("@/lib/trpc", () => ({
  trpc: {
    adminTracking: {
      adminTrackingDashboard: { useQuery: (input: unknown) => { state.calls.push(input); return { data: state.data, error: null, isLoading: false, isFetching: false, refetch: vi.fn() }; } },
    },
  },
}));

import { AdminTrackingDashboard } from "../client/src/components/AdminTrackingDashboard";

const read = (file: string) => readFileSync(resolve(process.cwd(), file), "utf8").replace(/\r\n/g, "\n");
const NOW = new Date("2026-12-09T12:00:00Z");
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 24 * 60 * 60 * 1000);
const dossier = (ref: string, status: string, overrides: Partial<TrackedDossier> = {}): TrackedDossier => ({
  ref, source: ref.startsWith("agency") ? "agency" : "online", reference: ref.toUpperCase(), fullName: `Candidat ${ref}`, status, destination: "luxembourg",
  createdAt: daysAgo(60), lastStatusAt: daysAgo(1), updatedAt: daysAgo(1), ...overrides,
});
const empty = { summaries: [], submissions: [], evaluations: [], candidates: [], transitions: [] };

afterEach(() => { cleanup(); state.data = undefined; state.calls = []; });

describe("tableau de bord de suivi : calculs", () => {
  it("compte les dossiers par étape avec les étapes de la liste des candidats (statuts en ligne et agence)", () => {
    const result = buildTrackingDashboard({
      ...empty, now: NOW, periodDays: 30, staleDays: 7,
      dossiers: [dossier("online_1", "en_attente_documents"), dossier("agency_2", "documents_requis"), dossier("online_3", "soumis_agences"), dossier("online_4", "visa_approuve"), dossier("agency_5", "refuse")],
    });
    const count = (stage: string) => result.stages.find((row) => row.stage === stage)!.count;
    expect(result.stages.map((row) => row.label)).toEqual(["Nouveau", "Évaluation", "Paiement", "Documents", "En traitement", "Approuvé", "Refusé"]);
    expect(count("documents")).toBe(2);
    expect(count("traitement")).toBe(1);
    expect(result.totals).toEqual({ dossiers: 5, open: 3, stale: 0 });
  });

  it("dossier bloqué : en cours et sans action depuis N jours ; un dossier approuvé ou refusé ne l'est jamais", () => {
    const result = buildTrackingDashboard({
      ...empty, now: NOW, periodDays: 30, staleDays: 7,
      dossiers: [
        dossier("online_1", "en_attente_documents", { lastStatusAt: daysAgo(20), updatedAt: daysAgo(12) }),
        dossier("online_2", "en_attente_paiement", { lastStatusAt: daysAgo(30), updatedAt: daysAgo(2) }),
        dossier("online_3", "visa_approuve", { lastStatusAt: daysAgo(90), updatedAt: daysAgo(90) }),
        dossier("agency_4", "en_cours", { lastStatusAt: null, updatedAt: daysAgo(40), createdAt: daysAgo(40) }),
      ],
    });
    expect(result.staleDossiers.map((row) => [row.ref, row.idleDays])).toEqual([["agency_4", 40], ["online_1", 12]]);
    expect(result.staleDossiers[1].statusLabel).toBe("Documents attendus");
    expect(result.staleDossiers[1].stageLabel).toBe("Documents");
    expect(result.stages.find((row) => row.stage === "documents")!.stale).toBe(1);
  });

  it("délai moyen par étape : reconstitué depuis le journal ; un changement de statut dans la même étape ne coupe pas la durée", () => {
    const dossiers = [dossier("online_1", "documents_recus", { createdAt: daysAgo(20) }), dossier("online_2", "en_attente_documents", { createdAt: daysAgo(10) })];
    const transitions = [
      { ref: "online_1", from: "nouveau", to: "en_attente_paiement", at: daysAgo(16) },
      { ref: "online_1", from: "en_attente_paiement", to: "paye", at: daysAgo(12) },
      { ref: "online_1", from: "paye", to: "en_attente_documents", at: daysAgo(11) },
      { ref: "online_1", from: "en_attente_documents", to: "documents_recus", at: daysAgo(6) },
      { ref: "online_2", from: "nouveau", to: "en_attente_paiement", at: daysAgo(8) },
      { ref: "online_2", from: "SUCCESS", to: "PENDING", at: daysAgo(7) },
    ];
    const durations = stageDurations(dossiers, transitions, daysAgo(30).getTime());
    expect(durations.get("nouveau")!.map(Math.round)).toEqual([4, 2]);
    expect(durations.get("paiement")!.map(Math.round)).toEqual([4]);
    expect(durations.get("documents")!.map(Math.round)).toEqual([6]);
    const result = buildTrackingDashboard({ ...empty, now: NOW, periodDays: 30, staleDays: 7, dossiers, transitions });
    const nouveau = result.stages.find((row) => row.stage === "nouveau")!;
    expect(nouveau.averageDays).toBe(3);
    expect(nouveau.exits).toBe(2);
  });

  it("fiches synthèse, présentations aux agences et employeurs, et réponses en attente", () => {
    const result = buildTrackingDashboard({
      ...empty, now: NOW, periodDays: 30, staleDays: 7, dossiers: [],
      summaries: [
        { summaryStatus: "approved", summaryValidatedAt: daysAgo(3), createdAt: daysAgo(10) },
        { summaryStatus: "approved", summaryValidatedAt: daysAgo(80), createdAt: daysAgo(90) },
        { summaryStatus: "needs_revalidation", summaryValidatedAt: null, createdAt: daysAgo(5) },
      ],
      submissions: [
        { status: "submitted", organizationType: "placement_partner", submittedAt: daysAgo(10), lastResponseAt: null },
        { status: "shortlisted", organizationType: "employer", submittedAt: daysAgo(4), lastResponseAt: daysAgo(2) },
        { status: "under_review", organizationType: "placement_partner", submittedAt: daysAgo(2), lastResponseAt: null },
        { status: "selected", organizationType: "employer", submittedAt: daysAgo(100), lastResponseAt: daysAgo(90) },
      ],
    });
    expect(result.summaries.validatedInPeriod).toBe(1);
    expect(result.summaries.createdInPeriod).toBe(2);
    expect(result.summaries.byStatus.find((row) => row.status === "needs_revalidation")).toEqual({ status: "needs_revalidation", label: "À revalider", count: 1 });
    expect(result.submissions).toMatchObject({ inPeriod: 3, toPlacementAgencies: 2, toEmployers: 1, answeredPercent: 33, positiveInPeriod: 1, awaitingResponse: 2, awaitingOverdue: 1 });
    expect(result.submissions.byStatus.map((row) => row.label)).toEqual(["Soumis", "En revue", "Présélectionné"]);
  });

  it("conversion : une personne compte une fois, reliée par compte ou par e-mail ; délai médian jusqu'à l'activation", () => {
    const result = buildTrackingDashboard({
      ...empty, now: NOW, periodDays: 30, staleDays: 7, dossiers: [],
      evaluations: [
        { candidateId: 1, email: "a@test.cm", createdAt: daysAgo(20) },
        { candidateId: null, email: "A@test.cm ", createdAt: daysAgo(15) },
        { candidateId: null, email: "b@test.cm", createdAt: daysAgo(10) },
        { candidateId: null, email: "c@test.cm", createdAt: daysAgo(5) },
        { candidateId: null, email: "old@test.cm", createdAt: daysAgo(60) },
      ],
      candidates: [
        { id: 1, email: "a@test.cm", activeDossierSetAt: daysAgo(14) },
        { id: 2, email: "B@test.cm", activeDossierSetAt: daysAgo(8) },
        { id: 3, email: "c@test.cm", activeDossierSetAt: null },
      ],
    });
    expect(result.conversion).toEqual({ evaluatedPeople: 3, activated: 2, ratePercent: 67, medianDaysToActivation: 4 });
  });

  it("délais lisibles en français, jamais « NaN »", () => {
    expect(formatTrackingDays(null)).toBe("—");
    expect(formatTrackingDays(Number.NaN)).toBe("—");
    expect(formatTrackingDays(12)).toBe("12 j");
    expect(formatTrackingDays(2.5)).toBe("2,5 j");
  });
});

describe("tableau de bord de suivi : écran et branchement", () => {
  it("affiche les indicateurs, les étapes en français et ouvre la fiche 360 d'un dossier bloqué", () => {
    state.data = buildTrackingDashboard({
      ...empty, now: NOW, periodDays: 30, staleDays: 7,
      dossiers: [dossier("online_7", "en_attente_documents", { fullName: "Aïcha Diallo", lastStatusAt: daysAgo(15), updatedAt: daysAgo(15) }), dossier("online_8", "soumis_agences")],
    });
    const open = vi.fn();
    render(<AdminTrackingDashboard sessionToken={"t".repeat(40)} onOpenCandidate={open} />);
    expect(screen.getByTestId("tracking-stage-documents").textContent).toMatch(/Documents/);
    const stale = screen.getByTestId("tracking-stale-online_7");
    expect(stale.textContent).toMatch(/Aïcha Diallo/);
    expect(stale.textContent).toMatch(/Documents attendus/);
    expect(stale.textContent).toMatch(/15 j sans action/);
    expect(stale.textContent).not.toMatch(/en_attente_documents/);
    fireEvent.click(screen.getByText("Ouvrir la fiche 360"));
    expect(open).toHaveBeenCalledWith("online_7");
    fireEvent.click(screen.getByTestId("tracking-stale-14"));
    expect(state.calls.at(-1)).toMatchObject({ days: 30, staleDays: 14 });
  });

  it("routeur en lecture seule, protégé par la session administrateur, et premier onglet du pilotage", () => {
    const router = read("server/routers/adminTracking.ts");
    expect(router).toContain("await requireValidAdminSession(input.sessionToken);");
    expect(router).not.toMatch(/\.(insert|update|delete)\(/);
    expect(router).not.toMatch(/phone|contactEmail/);
    expect(read("server/routers.ts")).toContain("adminTracking: adminTrackingRouter");
    const insights = read("client/src/components/AdminInsights.tsx");
    expect(insights).toContain('{ id: "tracking", label: "Tableau de bord de suivi" }');
    expect(insights).toContain('useState<Section>("tracking")');
  });
});
