import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { testInstanceEntryHandler } from "./_core/testInstanceEntry";

const TOKEN = "t".repeat(64);
const run = (env: NodeJS.ProcessEnv, key?: string) => {
  const res: any = { statusCode: 200, headers: {} as Record<string, string>, body: "" };
  res.status = vi.fn((code: number) => { res.statusCode = code; return res; });
  res.type = vi.fn(() => res);
  res.setHeader = vi.fn((name: string, value: string) => { res.headers[name] = value; });
  res.send = vi.fn((body: string) => { res.body = body; return res; });
  testInstanceEntryHandler(env)({ query: key === undefined ? {} : { key } } as never, res);
  return res;
};

describe("porte d'entrée de l'instance de test", () => {
  it("ouvre la session de test avec le bon jeton seulement", () => {
    const ok = run({ RUN_MIGRATIONS: "1", TEST_ADMIN_SESSION_TOKEN: TOKEN }, TOKEN);
    expect(ok.statusCode).toBe(200);
    expect(ok.body).toContain(`localStorage.setItem("adminSessionToken", "${TOKEN}")`);
    expect(ok.body).toContain('location.replace("/admin")');
    expect(ok.headers["Cache-Control"]).toBe("no-store");
    expect(run({ RUN_MIGRATIONS: "1", TEST_ADMIN_SESSION_TOKEN: TOKEN }, "x".repeat(64)).statusCode).toBe(404);
    expect(run({ RUN_MIGRATIONS: "1", TEST_ADMIN_SESSION_TOKEN: TOKEN }).statusCode).toBe(404);
  });

  it("répond 404 en production (variables absentes) ou avec un jeton trop court", () => {
    expect(run({}, TOKEN).statusCode).toBe(404);
    expect(run({ TEST_ADMIN_SESSION_TOKEN: TOKEN }, TOKEN).statusCode).toBe(404);
    expect(run({ RUN_MIGRATIONS: "1", TEST_ADMIN_SESSION_TOKEN: "court" }, "court").statusCode).toBe(404);
  });

  it("est branchée sur le serveur", () => {
    expect(readFileSync("server/_core/index.ts", "utf8")).toMatch(/registerTestInstanceEntry\(app\)/);
  });
});
