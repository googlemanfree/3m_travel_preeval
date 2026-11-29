import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("build : mémoire suffisante pour la compilation du site", () => {
  it("fixe la limite de mémoire de Node pour la compilation du client (l'abandon « code 134 » vient d'un tas trop petit)", () => {
    const script = (JSON.parse(readFileSync("package.json", "utf8")) as { scripts: Record<string, string> }).scripts.build;
    expect(script).toMatch(/NODE_ENV=production NODE_OPTIONS=--max-old-space-size=(\d+) vite build/);
    const limit = Number(/max-old-space-size=(\d+)/.exec(script)?.[1]);
    // La compilation du site demande environ 1,2 Go : garder une marge confortable.
    expect(limit).toBeGreaterThanOrEqual(2048);
  });
});
