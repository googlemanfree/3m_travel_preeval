import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

const execMock = vi.fn((_file: string, _args: string[], _options: unknown, callback: (error: Error | null, result: { stdout: string; stderr: string }) => void) => callback(null, { stdout: "Changes applied", stderr: "" }));
vi.mock("node:child_process", () => ({ execFile: (...args: unknown[]) => (execMock as any)(...args) }));

import { bootstrapTestInstance, MIN_TEST_TOKEN_LENGTH, testInstanceEnabled } from "./services/testInstanceBootstrap";

describe("instance de test : schéma et compte de test au démarrage", () => {
  it("ne touche à rien sans RUN_MIGRATIONS=1 (production)", async () => {
    const db = { execute: vi.fn() };
    expect(testInstanceEnabled(undefined)).toBe(false);
    expect(await bootstrapTestInstance(db as never, {})).toEqual({ migrated: false, adminReady: false });
    expect(execMock).not.toHaveBeenCalled();
    expect(db.execute).not.toHaveBeenCalled();
  });

  it("crée le schéma depuis le code, puis le compte de test seulement avec un jeton assez long", async () => {
    const db = { execute: vi.fn(async () => undefined) };
    expect(await bootstrapTestInstance(db as never, { RUN_MIGRATIONS: "1" })).toEqual({ migrated: true, adminReady: false });
    expect(execMock.mock.calls[0].slice(0, 2)).toEqual(["npx", ["drizzle-kit", "push", "--force"]]);
    expect(await bootstrapTestInstance(db as never, { RUN_MIGRATIONS: "1", TEST_ADMIN_SESSION_TOKEN: "court" })).toEqual({ migrated: true, adminReady: false });
    expect(db.execute).not.toHaveBeenCalled();
    expect(await bootstrapTestInstance(db as never, { RUN_MIGRATIONS: "1", TEST_ADMIN_SESSION_TOKEN: "x".repeat(MIN_TEST_TOKEN_LENGTH) })).toEqual({ migrated: true, adminReady: true });
    expect(db.execute).toHaveBeenCalledTimes(1);
  });

  it("est appelé au démarrage du serveur, avant d'accepter du trafic, et jamais par railway.toml", () => {
    const index = readFileSync("server/_core/index.ts", "utf8");
    expect(index.indexOf("bootstrapTestInstance")).toBeLessThan(index.indexOf("findAvailablePort(preferredPort)"));
    expect(readFileSync("railway.toml", "utf8")).not.toMatch(/preDeployCommand/);
    expect(readFileSync("server/services/testInstanceBootstrap.ts", "utf8")).toMatch(/instance-de-test\.invalid/);
  });
});

describe("instance de test : un échec de création du schéma est lisible dans les journaux", () => {
  it("journalise la sortie de drizzle-kit sans l'adresse de la base", async () => {
    execMock.mockImplementationOnce((_f: string, _a: string[], _o: unknown, callback: (error: Error | null, result?: { stdout: string; stderr: string }) => void) => {
      const error = Object.assign(new Error("Command failed"), { code: 1, stdout: "", stderr: "connect ECONNREFUSED mysql://root:secret@host:3306/railway" });
      callback(error);
    });
    const logged: string[] = [];
    const spy = vi.spyOn(console, "error").mockImplementation((message: string) => { logged.push(String(message)); });
    const { pushSchema } = await import("./services/testInstanceBootstrap");
    await expect(pushSchema({})).rejects.toThrow("Command failed");
    spy.mockRestore();
    expect(logged.join(" ")).toMatch(/ECONNREFUSED/);
    expect(logged.join(" ")).not.toMatch(/secret/);
  });
});
