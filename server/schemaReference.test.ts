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

describe("schéma de référence : compatible MySQL 8 (clés de 3 072 octets au plus, utf8mb4 = 4 octets par caractère)", () => {
  const content = readFileSync(BASELINE_FILE, "utf8");
  const tables = new Map<string, Record<string, number>>();
  for (const match of content.matchAll(/CREATE TABLE `(\w+)` \(([\s\S]*?)\n\);/g)) {
    tables.set(match[1], Object.fromEntries([...match[2].matchAll(/^\t`(\w+)` varchar\((\d+)\)/gm)].map((column) => [column[1], Number(column[2])])));
  }
  const keyBytes = (table: string, spec: string) =>
    [...spec.matchAll(/`(\w+)`(?:\((\d+)\))?/g)].reduce((sum, column) => sum + ((column[2] ? Number(column[2]) : tables.get(table)?.[column[1]]) ?? 0) * 4, 0);

  it("aucune contrainte UNIQUE ni aucun index ne dépasse la limite", () => {
    const tooLong: string[] = [];
    for (const match of content.matchAll(/CREATE TABLE `(\w+)` \(([\s\S]*?)\n\);/g)) {
      for (const key of match[2].matchAll(/(?:UNIQUE|PRIMARY KEY)\((.*)\),?$/gm)) if (keyBytes(match[1], key[1]) > 3072) tooLong.push(`${match[1]} ${key[1]}`);
    }
    for (const index of content.matchAll(/CREATE (?:UNIQUE )?INDEX `\w+` ON `(\w+)` \(([^;]*)\);/g)) if (keyBytes(index[1], index[2]) > 3072) tooLong.push(`${index[1]} ${index[2]}`);
    expect(tooLong).toEqual([]);
  });

  it("la clé unique de external_link_checks.url (varchar 2000) est écrite avec un préfixe", () => {
    expect(content).toContain("UNIQUE(`url`(512))");
  });
});
