import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { isTestRecord } from "../shared/candidateListMeta";
import { TEST_EMAIL_PATTERN, buildTemporaryPassword, buildTestIdentity, isManagedTestEmail } from "../shared/testAccounts";

const read = (path: string) => readFileSync(path, "utf8");

describe("comptes de test créés par l'équipe", () => {
  it("l'adresse est stricte : seul test.<6 hex>@example.invalid est géré (jamais un vrai client)", () => {
    expect(isManagedTestEmail("test.a1b2c3@example.invalid")).toBe(true);
    expect(isManagedTestEmail("TEST.A1B2C3@EXAMPLE.INVALID")).toBe(true);
    for (const real of ["test@gmail.com", "test.a1b2c3@gmail.com", "test.a1b2c3@example.invalid.com", "xtest.a1b2c3@example.invalid", "test.zzzzzz@example.invalid", "test.a1b2c@example.invalid", "client.test@example.invalid", "", null, undefined]) expect(isManagedTestEmail(real as string)).toBe(false);
    expect(TEST_EMAIL_PATTERN.test("test.a1b2c3@example.invalid\nautre@x.fr")).toBe(false);
  });
  it("l'identité fabriquée est un test pour le reste du site (exclue des compteurs)", () => {
    const identity = buildTestIdentity("a1b2c3");
    expect(identity).toEqual({ email: "test.a1b2c3@example.invalid", fullName: "Test Candidat A1B2C3" });
    expect(isTestRecord(identity)).toBe(true);
    expect(isManagedTestEmail(buildTestIdentity("zz").email)).toBe(true); // complété en hexadécimal valide
  });
  it("le mot de passe provisoire est lisible, sans caractères ambigus, et différent à chaque tirage", () => {
    const first = buildTemporaryPassword(Uint8Array.from({ length: 12 }, (_, i) => i * 17 + 3));
    const second = buildTemporaryPassword(Uint8Array.from({ length: 12 }, (_, i) => i * 29 + 11));
    expect(first).toMatch(/^[A-Za-z2-9]{4}-[A-Za-z2-9]{4}-[A-Za-z2-9]{4}$/);
    expect(first).not.toMatch(/[01OlIo]/);
    expect(first).not.toBe(second);
  });
  it("les procédures sont réservées à l'administration, limitées en nombre, et ne touchent qu'aux comptes gérés", () => {
    const router = read("server/routers/adminCandidateManagement.ts");
    for (const name of ["testAccounts", "createTestAccount", "archiveTestAccounts"]) {
      const start = router.indexOf(`  ${name}: publicProcedure`);
      expect(start, name).toBeGreaterThan(0);
      expect(router.slice(start, start + 1500), name).toContain("requireAdminSessionFromCookie");
    }
    expect(router).toContain("TEST_ACCOUNT_LIMIT_PER_HOUR");
    const service = read("server/services/testAccounts.ts");
    expect(service).not.toMatch(/\.delete\(/); // archivage doux seulement
    expect(service).not.toMatch(/sendEmail|sendGenericEmail|sendWhatsApp/); // aucun envoi
    expect(service).toContain("isManagedTestEmail(row.email)");
    expect(service).toContain("isManagedTestEmail(dossier.email)");
    expect(service).toContain("bcrypt.hash(temporaryPassword");
    expect(service).not.toMatch(/console\.(log|info)\([^)]*temporaryPassword/); // le mot de passe n'est jamais journalisé
  });
  it("l'écran montre le mot de passe une seule fois et propose l'archivage avec confirmation", () => {
    const panel = read("client/src/components/TestAccountsPanel.tsx");
    expect(panel).toContain("il ne sera plus affiché");
    expect(panel).toContain("window.confirm(");
    expect(panel).toContain("Rien n'est supprimé");
    expect(read("client/src/components/PilotageCenterDialog.tsx")).toContain('data-testid="pilotage-tab-tests"');
  });
});
