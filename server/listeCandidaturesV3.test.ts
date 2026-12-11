import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { NEXT_ACTION_CHIP_LABELS, NEXT_ACTION_KEYS, nextActionFor } from "../shared/candidateListMeta";

const read = (path: string) => readFileSync(resolve(__dirname, "..", path), "utf8");

describe("liste v3 · filtre par prochaine action", () => {
  it("chaque action a une pastille et nextActionFor ne produit que des actions connues", () => {
    const rows = [
      { source: "evaluation" }, { source: "web", evaluated: false, cvReceived: true }, { source: "web", evaluated: false }, { source: "compte", evaluated: true },
      { source: "web", evaluated: true, paymentStatus: "paye" }, { source: "web", evaluated: true, paymentStatus: "en_attente" }, { source: "agence", evaluated: true, paymentStatus: "non_paye" },
    ];
    const seen = new Set(rows.map((row) => nextActionFor(row).key));
    expect([...seen].sort()).toEqual([...NEXT_ACTION_KEYS].sort());
    for (const key of NEXT_ACTION_KEYS) expect(NEXT_ACTION_CHIP_LABELS[key]).toBeTruthy();
  });
  it("le filtre est branché de bout en bout : écran → routeur → SQL et mémoire", () => {
    const client = read("client/src/pages/CandidatesManager.tsx");
    const router = read("server/routers/adminCandidateManagement.ts");
    const sqlService = read("server/services/candidateListQuery.ts");
    expect(client).toContain('data-testid="filtre-prochaine-action"');
    expect(client).toContain("data?.actionCounts?.[key]");
    expect(client).toMatch(/channelFilter, showTestRecords, actionFilter, assigneeFilter, ageFilter, idleFilter, sortBy/);
    expect(router).toContain('action: z.enum(["all", ...NEXT_ACTION_KEYS])');
    expect(router).toContain("nextActionFor(candidate).key === filter.action");
    expect(sqlService).toContain("function actionExpression");
    expect(sqlService).toContain("actionCountsFor");
    expect(sqlService).toContain("GROUP BY act");
  });
  it("le SQL reprend la règle de nextActionFor (même ordre de décision)", () => {
    const sqlService = read("server/services/candidateListQuery.ts");
    const body = sqlService.slice(sqlService.indexOf("function actionExpression"), sqlService.indexOf("/** Conditions communes"));
    expect(body).toContain("'evaluate_account_free'");
    expect(body).toMatch(/WHEN \$\{evaluatedExpression\(def\)\} THEN \$\{afterEvaluation\} WHEN \$\{hasCv\} THEN 'evaluate_cv' ELSE 'evaluate'/);
    expect(body).toContain("'open_dossier'");
    expect(body).toMatch(/'paye' THEN 'follow' WHEN 'en_attente' THEN 'validate_payment' ELSE 'relaunch_payment'/);
  });
});
