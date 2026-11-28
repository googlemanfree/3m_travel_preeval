import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { computeRegistrationFunnel, type FunnelAccount } from "../shared/registrationFunnel";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const now = new Date("2026-11-30T00:00:00Z");
const account = (overrides: Partial<FunnelAccount> = {}): FunnelAccount => ({
  createdAt: new Date("2026-11-20T00:00:00Z"), country: "Canada", procedure: "Visa d'études", activated: false, evaluated: false, bilan: false, opened: false, signed: false, ...overrides,
});

describe("entonnoir d'inscription", () => {
  it("compte chaque compte à chaque étape atteinte et désigne le plus gros point de fuite", () => {
    const funnel = computeRegistrationFunnel([
      account(), account(), account(), account({ activated: true }), account({ activated: true, evaluated: true }), account({ opened: true }),
    ], { days: 30, now });
    expect(funnel.total).toBe(6);
    expect(funnel.stages.map((stage) => stage.count)).toEqual([6, 3, 2, 1, 1, 0]);
    expect(funnel.stages[1]).toMatchObject({ percentOfRegistered: 50, lost: 3 });
    // Un dossier ouvert implique les étapes précédentes, même si leurs indicateurs manquent.
    expect(funnel.stages[3].count).toBe(1);
    expect(funnel.biggestLoss).toMatchObject({ from: "Inscrits", to: "E-mail confirmé", lost: 3 });
  });

  it("filtre par période, pays et procédure", () => {
    const accounts = [
      account({ createdAt: new Date("2026-06-01T00:00:00Z") }),
      account({ country: "Luxembourg", procedure: "Travail" }),
      account({ country: "canada", procedure: "Résidence permanente", activated: true }),
    ];
    expect(computeRegistrationFunnel(accounts, { days: 30, now }).total).toBe(2);
    expect(computeRegistrationFunnel(accounts, { days: 365, now }).total).toBe(3);
    expect(computeRegistrationFunnel(accounts, { days: 30, country: "Canada", now }).total).toBe(1);
    expect(computeRegistrationFunnel(accounts, { days: 30, kind: "travail", now }).total).toBe(1);
    expect(computeRegistrationFunnel([], { days: 30, now })).toMatchObject({ total: 0, biggestLoss: null });
  });

  it("ventile par pays et reste lisible sans pays précisé", () => {
    const funnel = computeRegistrationFunnel([account({ country: null }), account({ country: "France", activated: true, opened: true }), account({ country: "France" })], { days: 30, now });
    expect(funnel.byCountry).toEqual([{ country: "France", registered: 2, activated: 1, opened: 1 }, { country: "Pays non précisé", registered: 1, activated: 0, opened: 0 }]);
  });

  it("l'onglet « Entonnoir » est branché côté admin, protégé par la session administrateur", () => {
    expect(read("client/src/pages/AdminDashboard.tsx")).toContain('<TabsContent value="funnel"');
    const router = read("server/routers/adminCandidateManagement.ts");
    expect(router).toMatch(/registrationFunnel: publicProcedure[\s\S]{0,700}requireValidAdminSession\(input\.sessionToken\)/);
  });
});
