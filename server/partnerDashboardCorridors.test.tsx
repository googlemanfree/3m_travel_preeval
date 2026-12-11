// @vitest-environment jsdom
import React from "react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { buildCorridorStats, destinationKey, type CorridorDossier } from "../shared/corridorStats";
import { buildPartnerOverview, buildUniversityOverview, partnerIdentity, universityApplicationCode } from "../shared/partnerDashboard";

(globalThis as any).React = React;

const state = vi.hoisted(() => ({ overview: undefined as any, corridors: undefined as any }));
vi.mock("@/lib/trpc", () => ({
  trpc: {
    partnerDashboard: { employerOverview: { useQuery: () => ({ data: state.overview, error: null, isLoading: false, isFetching: false, refetch: vi.fn() }) } },
    adminCorridorStats: { adminCorridorStats: { useQuery: () => ({ data: state.corridors, error: null, isLoading: false, isFetching: false, refetch: vi.fn() }) } },
  },
}));
vi.mock("@/contexts/LanguageContext", () => ({ useLanguage: () => ({ t: (fr: string) => fr, language: "fr" }) }));

import { PartnerOverview } from "../client/src/components/PartnerOverview";
import { AdminCorridorStats } from "../client/src/components/AdminCorridorStats";

const read = (file: string) => readFileSync(resolve(process.cwd(), file), "utf8");
const NOW = new Date("2026-12-10T12:00:00Z");
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 24 * 60 * 60 * 1000);
const dossier = (ref: string, status: string, destination: string, procedure: string | null, overrides: Partial<CorridorDossier> = {}): CorridorDossier => ({
  ref, source: ref.startsWith("agency") ? "agency" : "online", reference: ref, fullName: "", status, destination, procedure,
  createdAt: daysAgo(60), lastStatusAt: daysAgo(1), updatedAt: daysAgo(1), ...overrides,
});

afterEach(() => { cleanup(); state.overview = undefined; state.corridors = undefined; });

describe("statistiques par pays et par corridor", () => {
  it("regroupe « Canada » et « canada » et sépare les corridors par type de procédure", () => {
    expect(destinationKey("Canada")).toBe(destinationKey("canada"));
    expect(destinationKey("  ")).toBe("non-precisee");
    const stats = buildCorridorStats({
      now: NOW, periodDays: 90, staleDays: 7, transitions: [],
      dossiers: [
        dossier("online_1", "en_attente_documents", "canada", "travail"),
        dossier("agency_2", "documents_requis", "Canada", "Études"),
        dossier("online_3", "visa_approuve", "luxembourg", "travail"),
        dossier("online_4", "refuse", "luxembourg", "travail"),
        dossier("online_5", "nouveau", "luxembourg", null),
      ],
    });
    expect(stats.byCountry.map((row) => [row.label, row.total, row.open])).toEqual([["Canada", 2, 2], ["Luxembourg", 3, 1]]);
    expect(stats.byCorridor.map((row) => row.label).sort()).toEqual(["Canada · Travail", "Canada · Études", "Luxembourg · Procédure à qualifier", "Luxembourg · Travail"].sort());
    const luxWork = stats.byCorridor.find((row) => row.label === "Luxembourg · Travail")!;
    expect([luxWork.approved, luxWork.refused, luxWork.approvalPercent]).toEqual([1, 1, 50]);
    expect(stats.totals.unqualifiedProcedure).toBe(1);
  });

  it("« bloque à » = étape qui concentre les dossiers sans action ; aucun délai inventé sans sortie d'étape", () => {
    const stats = buildCorridorStats({
      now: NOW, periodDays: 90, staleDays: 7, transitions: [],
      dossiers: [
        dossier("online_1", "en_attente_documents", "canada", "travail", { lastStatusAt: daysAgo(20), updatedAt: daysAgo(20) }),
        dossier("online_2", "paye", "canada", "travail", { lastStatusAt: daysAgo(15), updatedAt: daysAgo(15) }),
        dossier("online_3", "en_attente_paiement", "canada", "travail", { lastStatusAt: daysAgo(30), updatedAt: daysAgo(30) }),
        dossier("online_4", "visa_approuve", "canada", "travail", { lastStatusAt: daysAgo(90), updatedAt: daysAgo(90) }),
      ],
    });
    const row = stats.byCountry[0];
    expect(row.stale).toBe(3);
    expect(row.bottleneck).toEqual({ stage: "documents", label: "Documents", stale: 2 });
    expect(row.slowest).toBeNull();
    expect(row.stages.every((cell) => cell.averageDays === null)).toBe(true);
  });

  it("délai moyen par étape et dossiers qui avancent, à partir du journal des statuts", () => {
    const stats = buildCorridorStats({
      now: NOW, periodDays: 30, staleDays: 7,
      dossiers: [dossier("online_1", "documents_recus", "canada", "travail", { createdAt: daysAgo(20) }), dossier("online_2", "en_attente_documents", "canada", "travail", { createdAt: daysAgo(100) })],
      transitions: [
        { ref: "online_1", from: "nouveau", to: "en_attente_paiement", at: daysAgo(16) },
        { ref: "online_1", from: "en_attente_paiement", to: "paye", at: daysAgo(10) },
        { ref: "online_1", from: "paye", to: "documents_recus", at: daysAgo(4) },
        { ref: "online_2", from: "paye", to: "en_attente_documents", at: daysAgo(60) },
      ],
    });
    const row = stats.byCountry[0];
    const cell = (stage: string) => row.stages.find((item) => item.stage === stage)!;
    expect(cell("nouveau").averageDays).toBe(4);
    expect(cell("paiement").averageDays).toBe(6);
    expect(cell("documents").averageDays).toBe(6);
    expect(row.movedInPeriod).toBe(1);
    expect(row.slowest?.averageDays).toBe(6);
  });

  it("corridor admission : par pays de l'établissement, délais vérification 3M et réponse mesurés sur les événements", () => {
    const stats = buildCorridorStats({
      now: NOW, periodDays: 90, staleDays: 7, dossiers: [], transitions: [], countryLabel: (code) => (code === "CA" ? "Canada" : code),
      admissionApplications: [
        { id: 1, status: "offer_unconditional", countryCode: "CA", submittedAt: daysAgo(40), lastStatusAt: daysAgo(10) },
        { id: 2, status: "agency_review", countryCode: "CA", submittedAt: daysAgo(30), lastStatusAt: daysAgo(30) },
        { id: 3, status: "submitted_to_institution", countryCode: "ca", submittedAt: daysAgo(20), lastStatusAt: daysAgo(12) },
      ],
      admissionEvents: [
        { applicationId: 1, action: "status:submitted_to_institution", at: daysAgo(30) },
        { applicationId: 1, action: "status:offer_unconditional", at: daysAgo(10) },
        { applicationId: 3, action: "status:submitted_to_institution", at: daysAgo(12) },
      ],
    });
    expect(stats.admissions).toHaveLength(1);
    const row = stats.admissions[0];
    expect(row.countryLabel).toBe("Canada");
    expect(row.byGroup).toEqual({ verification: 1, awaiting_institution: 1, admitted: 1, rejected: 0, withdrawn: 0 });
    expect(row.stale).toBe(2);
    expect([row.verificationDays, row.verificationCount]).toEqual([9, 2]);
    expect([row.answerDays, row.answerCount]).toEqual([20, 1]);
  });

  it("écran admin : pays, bascule corridors, détail des étapes", () => {
    state.corridors = buildCorridorStats({ now: NOW, periodDays: 90, staleDays: 7, transitions: [], dossiers: [dossier("online_1", "en_attente_documents", "canada", "travail", { lastStatusAt: daysAgo(20), updatedAt: daysAgo(20) })] });
    render(<AdminCorridorStats sessionToken="s" />);
    expect(screen.getByText("Par pays de destination")).toBeTruthy();
    expect(screen.getByTestId("corridor-row-canada").textContent).toContain("Documents (1)");
    fireEvent.click(screen.getByTestId("corridor-view-corridor"));
    expect(screen.getByTestId("corridor-row-canada|travail").textContent).toContain("Canada · Travail");
    fireEvent.click(screen.getByText("Étapes"));
    expect(screen.getByText("1 bloqué", { exact: false })).toBeTruthy();
  });

  it("le serveur lit les vraies tables, en lecture seule, sans nom ni coordonnée", () => {
    const source = read("server/routers/adminCorridorStats.ts") + read("server/services/corridorStatsLoader.ts");
    expect(source).toContain("requireValidAdminSession");
    expect(source).not.toMatch(/\.(insert|update|delete)\(/);
    expect(source).not.toMatch(/applications\.(email|whatsappNumber|fullName)|agencyDossiers\.(email|phone|fullName)/);
    expect(read("client/src/components/AdminInsights.tsx")).toContain("Pays et corridors");
  });
});

describe("tableau de bord des employeurs et agences", () => {
  const overview = () => buildPartnerOverview({
    now: NOW,
    needs: [
      { id: 1, title: "Aide-soignant", country: "Luxembourg", status: "verified", createdAt: daysAgo(20), updatedAt: daysAgo(3) },
      { id: 2, title: "Cuisinier", country: "Belgique", status: "needs_info", createdAt: daysAgo(5), updatedAt: daysAgo(5) },
      { id: 3, title: "Chauffeur", country: "Canada", status: "closed", createdAt: daysAgo(90), updatedAt: daysAgo(60) },
    ],
    needCandidates: [
      { needId: 1, status: "presented", employerDecision: "pending", updatedAt: daysAgo(2) },
      { needId: 1, status: "candidate_contacted", employerDecision: "pending", updatedAt: daysAgo(2) },
      { needId: 1, status: "employer_selected", employerDecision: "selected", updatedAt: daysAgo(1) },
      { needId: 99, status: "presented", employerDecision: "pending", updatedAt: daysAgo(1) },
    ],
    submissions: [
      { status: "submitted", submittedAt: daysAgo(4), lastResponseAt: null },
      { status: "shortlisted", submittedAt: daysAgo(10), lastResponseAt: daysAgo(7) },
      { status: "selected", submittedAt: daysAgo(20), lastResponseAt: daysAgo(15) },
      { status: "withdrawn", submittedAt: daysAgo(20), lastResponseAt: null },
    ],
    interviews: [
      { status: "scheduled", scheduledAt: new Date(NOW.getTime() + 2 * 86400000) },
      { status: "received", scheduledAt: null },
      { status: "done", scheduledAt: daysAgo(3) },
    ],
  });

  it("compte besoins, profils présentés, décisions attendues et entretiens (présentations retirées exclues)", () => {
    const result = overview();
    expect([result.needs.total, result.needs.open, result.needs.needsInfo]).toEqual([3, 2, 1]);
    expect(result.needs.rows[0].title).toBe("Cuisinier");
    const need1 = result.needs.rows.find((row) => row.id === 1)!;
    expect([need1.preparing, need1.presented, need1.awaitingDecision, need1.selected]).toEqual([1, 2, 1, 1]);
    expect(result.presentedViaNeeds.presented).toBe(2);
    expect(result.submissions.total).toBe(3);
    expect(result.submissions.awaitingDecision).toBe(1);
    expect(result.submissions.medianResponseDays).toBe(4);
    expect(result.actions).toEqual({ profilesAwaitingDecision: 2, needsAwaitingInfo: 1 });
    expect([result.interviews.pending, result.interviews.upcoming, result.interviews.done]).toEqual([1, 1, 1]);
  });

  it("écran : actions à faire, besoins, rappel de confidentialité, onglet par défaut du portail", () => {
    state.overview = { organizationType: "employer", ...overview() };
    const onOpen = vi.fn();
    render(<PartnerOverview sessionToken={"x".repeat(40)} onOpen={onOpen} />);
    expect(screen.getByTestId("partner-overview-actions").textContent).toContain("2 profil(s) attendent votre décision.");
    expect(screen.getByTestId("partner-overview-awaiting").textContent).toContain("2");
    expect(screen.getByTestId("partner-overview-need-1").textContent).toContain("Aide-soignant");
    expect(screen.getByText(/ne communique jamais le téléphone ni l’e-mail/)).toBeTruthy();
    fireEvent.click(screen.getByText("Ouvrir les besoins"));
    expect(onOpen).toHaveBeenCalledWith("needs");
    const portal = read("client/src/pages/EmployerPortal.tsx");
    expect(portal).toContain('useState<WorkspaceTab>("overview")');
    expect(portal).toContain("<PartnerOverview");
  });
});

describe("espace de suivi des universités", () => {
  const app = (id: number, status: string, extra: Record<string, unknown> = {}) => ({ id, status, fullName: "awa ndiaye fall", nationality: "Camerounaise", programName: "Master Informatique", intakeLabel: "Septembre 2027", institutionReference: null, submittedAt: daysAgo(40), lastStatusAt: daysAgo(5), ...extra });

  it("« prénom + initiale » seulement ; une candidature n'apparaît qu'une fois déposée par 3M", () => {
    expect(partnerIdentity("awa ndiaye fall")).toBe("Awa N.");
    expect(partnerIdentity("")).toBe("Candidat");
    const result = buildUniversityOverview({
      now: NOW,
      applications: [app(1, "agency_review"), app(2, "submitted_to_institution"), app(3, "offer_conditional"), app(4, "rejected"), app(5, "rejected"), app(6, "withdrawn")],
      events: [
        { applicationId: 2, action: "status:submitted_to_institution", at: daysAgo(12) },
        { applicationId: 3, action: "status:submitted_to_institution", at: daysAgo(20) },
        { applicationId: 3, action: "status:offer_conditional", at: daysAgo(10) },
        { applicationId: 4, action: "status:submitted_to_institution", at: daysAgo(30) },
        { applicationId: 4, action: "status:rejected", at: daysAgo(10) },
        { applicationId: 5, action: "status:rejected", at: daysAgo(30) },
      ],
    });
    expect(result.inVerification).toBe(1);
    expect(result.applications.map((row) => row.code).sort()).toEqual([2, 3, 4].map(universityApplicationCode).sort());
    expect(result.totals).toEqual({ filed: 3, awaitingDecision: 1, admitted: 1, notAdmitted: 1 });
    expect([result.averageDecisionDays, result.decisionsMeasured]).toEqual([15, 2]);
    const serialized = JSON.stringify(result);
    expect(serialized).not.toContain("ndiaye");
    expect(serialized).not.toContain("fall");
  });

  it("le serveur ne lit ni e-mail ni téléphone de candidat ; le lien est réservé aux collaborations engagées et tracé", () => {
    const source = read("server/routers/partnerDashboard.ts");
    expect(source).not.toMatch(/candidates\.(email|phone|whatsapp)/i);
    expect(source).toContain("resolveUniversityLink");
    expect(source).toContain("UNIVERSITY_LINK_ALLOWED_STATUSES");
    expect(source).toContain("university_partnership.link_issued");
    expect(read("server/services/universityPartnerLinkStore.ts")).toContain("hashToken(token)");
    expect(read("drizzle/0103_university_partner_links.sql")).toContain("CREATE TABLE IF NOT EXISTS university_partner_links");
    expect(read("client/src/App.tsx")).toContain('"/universites-partenaires/suivi"');
    expect(read("server/publicPrerender.ts")).toContain('"/universites-partenaires/suivi": privateShell(');
  });
});
