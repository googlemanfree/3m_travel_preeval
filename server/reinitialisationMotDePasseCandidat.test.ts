import { readFileSync } from "node:fs";
import bcrypt from "bcryptjs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { candidatePasswordError, generateTemporaryPassword } from "../shared/candidatePasswordPolicy";

const settings = vi.hoisted(() => new Map<string, string>());
vi.mock("./services/documentDrafts", () => ({
  readDraftSetting: async (_db: unknown, key: string) => settings.get(key) ?? null,
  writeDraftSetting: async (_db: unknown, key: string, value: string) => { settings.set(key, value); },
}));

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

function fakeDb(row: Record<string, unknown> | null) {
  const updates: Array<Record<string, unknown>> = [];
  const db = {
    select: () => ({ from: () => ({ where: () => ({ limit: async () => (row ? [row] : []) }) }) }),
    update: () => ({ set: (values: Record<string, unknown>) => { updates.push(values); return { where: async () => undefined }; } }),
  };
  return { db: db as never, updates };
}

describe("réinitialisation du mot de passe d'un candidat par l'agence", () => {
  beforeEach(() => settings.clear());

  it("génère un mot de passe provisoire lisible et conforme à la règle", () => {
    for (let i = 0; i < 200; i += 1) {
      const password = generateTemporaryPassword((max) => Math.floor(Math.random() * max));
      expect(password).toMatch(/^3M-[A-HJ-NP-Za-km-z2-9]{8}$/);
      expect(candidatePasswordError(password)).toBeNull();
    }
    expect(candidatePasswordError("court1A")).toMatch(/8 caractères/);
    expect(candidatePasswordError("sansmajuscule1")).toMatch(/majuscule/);
  });

  it("remplace le mot de passe (haché), annule les liens en cours et exige un changement dans les 7 jours", async () => {
    const { resetCandidatePassword, readPasswordChangeRequirement } = await import("./services/candidatePasswordReset");
    const { db, updates } = fakeDb({ id: 7, fullName: "Arnold", email: "a@example.com", emailVerified: true, deletedAt: null });
    const result = await resetCandidatePassword(db, 7, "admin@3m.test");
    expect(result.generated).toBe(true);
    expect(await bcrypt.compare(result.password, String(updates[0].passwordHash))).toBe(true);
    expect(updates[0]).toMatchObject({ passwordResetToken: null, passwordResetExpiresAt: null });
    const requirement = await readPasswordChangeRequirement(db, 7);
    expect(requirement?.by).toBe("admin@3m.test");
    const days = (new Date(requirement!.expiresAt).getTime() - new Date(requirement!.setAt).getTime()) / 86_400_000;
    expect(Math.round(days)).toBe(7);
  });

  it("un mot de passe choisi par l'agence doit respecter la règle ; compte absent ou en corbeille refusé", async () => {
    const { resetCandidatePassword } = await import("./services/candidatePasswordReset");
    await expect(resetCandidatePassword(fakeDb({ id: 1, fullName: "A", email: "a@a.fr", emailVerified: true, deletedAt: null }).db, 1, "admin@3m.test", { customPassword: "faible" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(resetCandidatePassword(fakeDb(null).db, 1, "admin@3m.test")).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(resetCandidatePassword(fakeDb({ id: 1, fullName: "A", email: "a@a.fr", emailVerified: true, deletedAt: new Date() }).db, 1, "admin@3m.test")).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("le changement par le candidat efface l'obligation, la connexion la signale et l'expire", () => {
    const candidate = read("server/routers/candidate.ts");
    expect(candidate).toContain("mustChangePassword: Boolean(passwordChange)");
    expect(candidate).toContain("Ce mot de passe provisoire a expiré");
    expect(candidate).toContain("changePassword: candidateProcedure");
    expect(candidate).toContain("clearPasswordChangeRequirement(db, candidate.id)");
    const router = read("server/routers/adminCandidateManagement.ts");
    expect(router).toContain("resetCandidatePassword: publicProcedure");
    expect(router).toContain('action: "candidate_password_reset"');
    // Le mot de passe n'est jamais écrit au journal.
    expect(router).toMatch(/details: \{ mode: result\.generated \? "genere" : "saisi", expiresAt: result\.expiresAt \}/);
  });

  it("le candidat est dirigé vers le choix de son mot de passe, et l'administrateur dispose du bouton", () => {
    expect(read("client/src/pages/Login.tsx")).toContain("/changer-mot-de-passe");
    expect(read("client/src/App.tsx")).toContain('"/changer-mot-de-passe"');
    expect(read("client/src/pages/EvaluationSpace.tsx")).toContain("3m_candidate_must_change_password");
    expect(read("client/src/components/Candidate360Workspace.tsx")).toContain("<AdminCandidatePasswordReset");
  });
});
