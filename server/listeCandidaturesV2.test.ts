import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { filterCandidateRecords } from "./routers/adminCandidateManagement";

const base = { phone: "", destination: "Luxembourg", visaType: "Travail", scoringTotal: 0, scoringBadge: "faible", status: "nouveau", stage: "nouveau", statusLabel: "Nouveau", paymentStatus: "non_paye", createdAt: new Date("2026-11-01"), documentsCount: 0, avatarVerificationStatus: "missing", avatarFaceCount: 0, cvReceived: false, bilanSent: false, evaluated: false, scoreKnown: false, campaign: null };
const rows = [
  { ...base, id: "account_1", applicationNumber: "COMPTE-1", fullName: "Moïse Fabrice", email: "m@gmail.com", source: "compte", channel: "facebook", isTest: false },
  { ...base, id: "online_2", applicationNumber: "EV-2", fullName: "TEST E2E QA 2026", email: "t@gmail.com", source: "web", channel: "direct", isTest: true },
  { ...base, id: "agency_3", applicationNumber: "AGN-3", fullName: "Kanmo", email: "k@gmail.com", source: "agence", channel: "whatsapp", isTest: false },
] as never[];
const filter = (overrides: Record<string, unknown> = {}) => ({ search: "", status: "all", paymentStatus: "all", scoreBand: "all", destination: "all", portraitStatus: "all", cvStatus: "all", evaluationStatus: "all", channel: "all", includeTest: false, sortBy: "createdAt", sortDirection: "desc", page: 1, pageSize: 25, ...overrides }) as never;

describe("liste des candidatures : données de test et canal", () => {
  it("masque les enregistrements de test par défaut et les affiche à la demande", () => {
    expect((filterCandidateRecords(rows, filter()) as Array<{ id: string }>).map((row) => row.id).sort()).toEqual(["account_1", "agency_3"]);
    expect(filterCandidateRecords(rows, filter({ includeTest: true }))).toHaveLength(3);
  });
  it("filtre par canal d'arrivée", () => {
    expect((filterCandidateRecords(rows, filter({ channel: "facebook" })) as Array<{ id: string }>).map((row) => row.id)).toEqual(["account_1"]);
    expect((filterCandidateRecords(rows, filter({ channel: "whatsapp" })) as Array<{ id: string }>).map((row) => row.id)).toEqual(["agency_3"]);
    expect(filterCandidateRecords(rows, filter({ channel: "direct" }))).toHaveLength(0); // le seul « direct » est un enregistrement de test, masqué
    expect(filterCandidateRecords(rows, filter({ channel: "direct", includeTest: true }))).toHaveLength(1);
  });
});

describe("liste des candidatures v2 : câblage", () => {
  const manager = readFileSync("client/src/pages/CandidatesManager.tsx", "utf8");
  const router = readFileSync("server/routers/adminCandidateManagement.ts", "utf8");
  it("score non calculé affiché « — », jamais « 0 »", () => {
    expect(manager).toMatch(/candidate\.scoreKnown === false/);
    expect(manager).toMatch(/data-testid="score-unknown"/);
    expect(router).toMatch(/scoreKnown: application\.scoringTotal != null \|\| application\.evaluationScore != null/);
  });
  it("pays précis du candidat plutôt que la catégorie large", () => {
    expect(router).toMatch(/parsePreferredDestinations\(candidate\.preferredDestinations\)\[0\] \|\| candidate\.destination/);
  });
  it("prochaine action, canal et données de test dans l'écran", () => {
    expect(manager).toMatch(/data-testid="next-action"/);
    expect(manager).toMatch(/data-testid="channel-badge"/);
    expect(manager).toMatch(/data-testid="channel-filter"/);
    expect(manager).toMatch(/data-testid="show-test-records"/);
    expect(manager).toMatch(/includeTest: showTestRecords/);
  });
  it("évaluer en série : procédure protégée, éditeur et fiche câblés, comptes de test écartés", () => {
    expect(router).toMatch(/nextToEvaluate: publicProcedure[\s\S]{0,400}requireValidAdminSession\(input\.sessionToken\)/);
    expect(router).toMatch(/records\.filter\(\(record\) => !record\.isTest\)/);
    const editor = readFileSync("client/src/components/EvaluationDeliveryEditor.tsx", "utf8");
    expect(editor).toMatch(/data-testid="evaluation-next"/);
    const dashboard = readFileSync("client/src/pages/AdminDashboard.tsx", "utf8");
    expect(dashboard).toMatch(/onEvaluateNext=\{evaluateNext\}/);
    expect(dashboard).toMatch(/nextToEvaluate\.fetch\(/);
  });
  it("la liste réelle (SQL) applique les mêmes règles : données de test, canal, score connu, pays précis", () => {
    const query = readFileSync("server/services/candidateListQuery.ts", "utf8");
    expect(query).toMatch(/if \(!filter\.includeTest\)/);
    expect(query).toMatch(/\(test\|e2e\|qa\)/);
    expect(query).toMatch(/filter\.channel && filter\.channel !== "all"/);
    expect(query).toMatch(/\$\{def\.scoreKnown\} AS scoreknown/);
    expect(query).toMatch(/JSON_VALID\(s\.preferredDestinations\)/);
    expect(query).toMatch(/isTest: isTestRecord\(/);
  });
  it("l'entonnoir et le rapport du lundi ignorent les comptes de test", () => {
    expect(readFileSync("server/services/registrationFunnel.ts", "utf8")).toMatch(/allAccounts\.filter\(\(account\) => !isTestRecord\(account\)\)/);
  });
});
