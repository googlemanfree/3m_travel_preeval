import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { pickNextToReview } from "../shared/candidateListMeta";
import { parseOpenRequest, reviewSeriesUrl } from "../client/src/lib/openAndEvaluate";

const read = (path: string) => readFileSync(resolve(__dirname, "..", path), "utf8");
const item = (openId: string, ageDays: number) => ({ openId, ageDays });

describe("pièces en série · file", () => {
  it("la plus ancienne attente passe en premier ; les dossiers déjà passés ne reviennent pas", () => {
    const items = [item("account_1", 2), item("agency_7", 9), item("online_3", 5)];
    expect(pickNextToReview(items)).toEqual({ next: item("agency_7", 9), remaining: 3 });
    expect(pickNextToReview(items, ["agency_7"])).toEqual({ next: item("online_3", 5), remaining: 2 });
    expect(pickNextToReview(items, ["agency_7", "online_3", "account_1"])).toEqual({ next: null, remaining: 0 });
  });
  it("ignore les références qui ne sont pas des dossiers", () => {
    expect(pickNextToReview([item("evaluation_4", 30), item("weird", 40), item("account_2", 1)]).next?.openId).toBe("account_2");
  });
});

describe("pièces en série · liens", () => {
  it("construit et relit le lien de la série", () => {
    expect(reviewSeriesUrl("account_12")).toBe("/admin?open=account_12&review=1");
    expect(reviewSeriesUrl("evaluation_3")).toBeNull();
    expect(reviewSeriesUrl(null)).toBeNull();
    expect(parseOpenRequest("?open=agency_5&review=1")).toEqual({ candidateId: "agency_5", evaluation: false, review: true });
    expect(parseOpenRequest("?open=agency_5&evaluation=1")).toEqual({ candidateId: "agency_5", evaluation: true, review: false });
    expect(parseOpenRequest("?open=../x&review=1")).toBeNull();
  });
});

describe("pièces en série · câblage", () => {
  it("la fiche affiche la barre de série et ouvre l'onglet des documents", () => {
    const page = read("client/src/pages/AdminDashboard.tsx");
    expect(page).toContain('data-testid="review-series-bar"');
    expect(page).toContain('data-testid="review-series-next"');
    expect(page).toMatch(/if \(reviewSeries && candidateId\) open360Tab\("documents"\)/);
    expect(page).toContain("nextDocumentsToReview.fetch");
  });
  it("le bouton de la liste lance la série et la procédure est en lecture seule", () => {
    expect(read("client/src/pages/CandidatesManager.tsx")).toContain('data-testid="review-series-start"');
    const router = read("server/routers/adminCandidateManagement.ts");
    const block = router.slice(router.indexOf("nextDocumentsToReview: publicProcedure"), router.indexOf("existingDossierKeys: publicProcedure"));
    expect(block).toContain("requireValidAdminSession");
    expect(block).not.toMatch(/\.(update|delete|insert)\(/);
  });
});
