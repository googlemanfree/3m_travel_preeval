import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = resolve(import.meta.dirname, "..");
const read = (path: string) => readFileSync(resolve(root, path), "utf8");

describe("accueil : textes alignés sur la page raccourcie et l’identité légale", () => {
  it("ne dit plus que vols, assurance et CNI sont plus bas sur l’accueil", () => {
    const paths = read("client/src/components/HomePrimaryPathsSection.tsx");
    const enHome = read("client/src/pages/EnHome.tsx");
    expect(paths).not.toContain("sont plus bas");
    expect(paths).not.toContain("come further down");
    expect(paths).toContain('href="/services"');
    expect(paths).toContain("page Services");
    expect(enHome).not.toContain("come after");
    expect(enHome).toContain('href="/en/services"');
    expect(enHome).toContain("Services page");
  });

  it("dit que l’agence exerce depuis 2019, avec le RCCM actuel, sans prétendre un enregistrement depuis 2019", () => {
    const home = read("client/src/pages/Home.tsx");
    expect(home).toContain("SINCE_STATEMENT_FR");
    expect(home).toContain('from "@shared/legalIdentity"');
    expect(home).not.toContain("Agence enregistrée à Yaoundé");
    expect(home).not.toContain("registrationYear");
    expect(home).not.toMatch(/enregistrée depuis 2019|registered since 2019/i);
    expect(home).toContain("COMPANY_PROFILE.legalIdentifiers.registration");
  });
});
