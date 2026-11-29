import { readFileSync } from "node:fs";
import { getTableName, is } from "drizzle-orm";
import { MySqlTable } from "drizzle-orm/mysql-core";
import { describe, expect, it, vi } from "vitest";
import * as schema from "../drizzle/schema";
import { applyBaselineSchema, BASELINE_FILE, splitStatements } from "./services/baselineSchema";

describe("schéma de référence (baseline)", () => {
  const content = readFileSync(BASELINE_FILE, "utf8");
  const baselineTables = new Set([...content.matchAll(/CREATE TABLE `(\w+)`/g)].map((match) => match[1]));
  const codeTables = Object.values(schema).filter((value): value is MySqlTable => is(value, MySqlTable)).map((table) => getTableName(table));

  it("contient toutes les tables du schéma du code (sinon : pnpm db:baseline pour le régénérer)", () => {
    const missing = codeTables.filter((name) => !baselineTables.has(name));
    expect(missing).toEqual([]);
    expect(codeTables.length).toBeGreaterThan(150);
  });

  it("découpe les instructions et applique chacune séparément, un échec n'arrêtant pas les autres", async () => {
    expect(splitStatements("A;\n--> statement-breakpoint\nB;\n--> statement-breakpoint\n\n")).toEqual(["A;", "B;"]);
    const calls: string[] = [];
    const db = {
      execute: vi.fn(async (query: { queryChunks?: Array<{ value?: string[] }> }) => {
        const text = JSON.stringify(query);
        calls.push(text);
        if (text.includes("BAD")) throw Object.assign(new Error("Failed query"), { cause: { sqlMessage: "Specified key was too long; max key length is 3072 bytes" } });
      }),
    };
    const result = await applyBaselineSchema(db as never, "CREATE TABLE `a` (id int);\n--> statement-breakpoint\nCREATE TABLE `BAD` (id int);\n--> statement-breakpoint\nCREATE TABLE `c` (id int);");
    expect(result.total).toBe(3);
    expect(result.applied).toBe(2);
    expect(result.failures).toEqual([{ statement: "CREATE TABLE `BAD` (id int);", message: "Specified key was too long; max key length is 3072 bytes" }]);
    expect(calls[0]).toContain("FOREIGN_KEY_CHECKS = 0");
    expect(calls[calls.length - 1]).toContain("FOREIGN_KEY_CHECKS = 1");
  });
});
