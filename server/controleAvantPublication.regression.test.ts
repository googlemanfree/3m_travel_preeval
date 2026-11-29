import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("contrôle avant publication", () => {
  const script = readFileSync("scripts/pre-publish-check.mjs", "utf8");
  it("est lançable par « pnpm check:publish »", () => {
    expect(JSON.parse(readFileSync("package.json", "utf8")).scripts["check:publish"]).toBe("node scripts/pre-publish-check.mjs");
  });
  it("vérifie la mémoire du build, la compilation sous mémoire limitée, le poids d'ouverture et l'ouverture des pages", () => {
    expect(script).toMatch(/max-old-space-size/);
    expect(script).toMatch(/--max-old-space-size=1024/);
    expect(script).toMatch(/BUDGET_KB/);
    expect(script).toMatch(/pageerror/);
    expect(script).toMatch(/page blanche/);
    expect(script).toMatch(/process\.exit\(failed\.length \? 1 : 0\)/);
  });
  it("simule un serveur d'API injoignable (le site doit rester affichable)", () => {
    expect(script).toMatch(/req\.socket\.destroy\(\)/);
  });
});
