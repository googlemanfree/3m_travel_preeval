import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("étape de déploiement Railway (migrations)", () => {
  it("ne touche à aucune base sans RUN_MIGRATIONS=1", () => {
    const run = spawnSync("node", ["scripts/railway-predeploy.mjs"], { encoding: "utf8", env: { PATH: process.env.PATH, DATABASE_URL: "mysql://x:y@127.0.0.1:1/z" } });
    expect(run.status).toBe(0);
    expect(run.stdout).toMatch(/aucune migration appliquée/);
  });
  it("refuse de migrer sans DATABASE_URL", () => {
    const run = spawnSync("node", ["scripts/railway-predeploy.mjs"], { encoding: "utf8", env: { PATH: process.env.PATH, RUN_MIGRATIONS: "1" } });
    expect(run.status).toBe(1);
  });
  it("railway.toml appelle l'étape avant le démarrage", () => {
    expect(readFileSync("railway.toml", "utf8")).toMatch(/preDeployCommand = \["node scripts\/railway-predeploy\.mjs"\]/);
  });
});

describe("compte administrateur de test (instance de test seulement)", () => {
  const script = readFileSync("scripts/railway-predeploy.mjs", "utf8");
  it("n'est créé que derrière RUN_MIGRATIONS=1, avec un jeton long, sur une adresse non réelle", () => {
    expect(script.indexOf("RUN_MIGRATIONS")).toBeLessThan(script.indexOf("TEST_ADMIN_SESSION_TOKEN"));
    expect(script).toMatch(/token\.length < 40/);
    expect(script).toMatch(/admin-test@instance-de-test\.invalid/);
    expect(script).toMatch(/INTERVAL 7 DAY/);
  });
  it("le serveur journalise l'état du schéma au démarrage", () => {
    expect(readFileSync("server/_core/index.ts", "utf8")).toMatch(/\[db\] schéma/);
  });
});
