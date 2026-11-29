import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { bootstrapTestInstance, MIN_TEST_TOKEN_LENGTH, testInstanceEnabled } from "./services/testInstanceBootstrap";

const migrateMock = vi.fn(async () => undefined);
vi.mock("drizzle-orm/mysql2/migrator", () => ({ migrate: (...args: unknown[]) => migrateMock(...(args as [])) }));

describe("instance de test : migrations et compte de test au démarrage", () => {
  it("ne touche à rien sans RUN_MIGRATIONS=1 (production)", async () => {
    const db = { execute: vi.fn() };
    expect(testInstanceEnabled(undefined)).toBe(false);
    expect(await bootstrapTestInstance(db as never, {})).toEqual({ migrated: false, adminReady: false });
    expect(migrateMock).not.toHaveBeenCalled();
    expect(db.execute).not.toHaveBeenCalled();
  });

  it("migre, puis crée le compte de test seulement avec un jeton assez long", async () => {
    const db = { execute: vi.fn(async () => undefined) };
    expect(await bootstrapTestInstance(db as never, { RUN_MIGRATIONS: "1" })).toEqual({ migrated: true, adminReady: false });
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
