import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { openAndEvaluateUrl, parseOpenRequest } from "../client/src/lib/openAndEvaluate";

describe("« Ouvrir le dossier et commencer l'évaluation »", () => {
  it("construit le lien direct selon le type de ligne", () => {
    expect(openAndEvaluateUrl("account_12")).toBe("/admin?open=account_12&evaluation=1");
    expect(openAndEvaluateUrl("online_7")).toBe("/admin?open=online_7&evaluation=1");
    expect(openAndEvaluateUrl("agency_3")).toBe("/admin?open=agency_3&evaluation=1");
    expect(openAndEvaluateUrl("evaluation_450001")).toBe("/admin/ai-evaluations?q=evaluation_450001");
  });

  it("refuse toute référence inattendue (pas de lien fabriqué)", () => {
    for (const bad of ["", null, undefined, "x_1", "account_", "account_1; drop", "../admin", "online_1/../../x", "ACCOUNT_1"]) expect(openAndEvaluateUrl(bad as never), String(bad)).toBeNull();
  });

  it("relit la demande dans l'adresse de l'administration, et seulement si elle est valide", () => {
    expect(parseOpenRequest("?open=account_5&evaluation=1")).toEqual({ candidateId: "account_5", evaluation: true, review: false });
    expect(parseOpenRequest("?open=agency_9")).toEqual({ candidateId: "agency_9", evaluation: false, review: false });
    expect(parseOpenRequest("?tab=candidates")).toBeNull();
    expect(parseOpenRequest("?open=<script>")).toBeNull();
    expect(parseOpenRequest("?open=evaluation_3&evaluation=1")).toBeNull();
  });

  it("la liste des candidatures propose le bouton et l'entrée de menu pour chaque ligne", () => {
    const list = readFileSync("client/src/pages/CandidatesManager.tsx", "utf8");
    expect(list).toMatch(/data-testid="open-and-evaluate"/);
    expect(list).toMatch(/Ouvrir le dossier et commencer l’évaluation/);
    expect(list).toMatch(/onClick=\{\(\) => handleOpenAndEvaluate\(candidate\)\}/);
    expect((list.match(/handleOpenAndEvaluate\(candidate\)/g) ?? []).length).toBeGreaterThanOrEqual(2);
  });

  it("l'administration ouvre la fiche et l'éditeur à la lecture du lien, puis nettoie l'adresse", () => {
    const dashboard = readFileSync("client/src/pages/AdminDashboard.tsx", "utf8");
    expect(dashboard).toMatch(/parseOpenRequest\(window\.location\.search\)/);
    expect(dashboard).toMatch(/setSelectedCandidateId\(request\.candidateId\)/);
    expect(dashboard).toMatch(/setOpenEvaluationEditor\(request\.evaluation\)/);
    expect(dashboard).toMatch(/searchParams\.delete\("open"\)/);
  });
});
