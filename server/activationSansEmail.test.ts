import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const settings = vi.hoisted(() => new Map<string, string>());
vi.mock("./services/documentDrafts", () => ({
  readDraftSetting: async (_db: unknown, key: string) => settings.get(key) ?? null,
  writeDraftSetting: async (_db: unknown, key: string, value: string) => { settings.set(key, value); },
}));

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const db = {} as never;

describe("l'e-mail d'activation n'arrive pas : les solutions de repli", () => {
  beforeEach(() => settings.clear());

  it("le code d'activation est distinct du code de connexion : l'un ne vaut pas pour l'autre", async () => {
    const { issueLoginCode, checkLoginCode } = await import("./services/candidateLoginCode");
    const now = new Date("2026-11-30T10:00:00Z");
    const activation = await issueLoginCode(db, 12, "whatsapp", now, "activation");
    if (!("code" in activation)) throw new Error("code attendu");
    expect(settings.has("candidate_activation_code:12")).toBe(true);
    expect(settings.has("candidate_login_code:12")).toBe(false);
    // Un code d'activation ne se présente pas comme code de connexion.
    expect(await checkLoginCode(db, 12, activation.code, now, "login")).toEqual({ ok: false, reason: "none" });
    expect(await checkLoginCode(db, 12, activation.code, now, "activation")).toEqual({ ok: true });
  });

  it("le routeur candidat : correction d'adresse protégée par le mot de passe, activation par code, repli du renvoi", () => {
    const candidate = read("server/routers/candidate.ts");
    expect(candidate).toContain("correctUnverifiedEmail: publicProcedure");
    expect(candidate).toContain("bcrypt.compare(input.password, candidate.passwordHash)");
    expect(candidate).toContain("Archivés compris : l'adresse est unique dans toute la base.");
    expect(candidate).toContain("activateWithCode: publicProcedure");
    expect(candidate).toContain("export async function finalizeEmailVerification");
    expect((candidate.match(/await finalizeEmailVerification\(db, candidate\)/g) ?? []).length).toBeGreaterThanOrEqual(2);
    // La demande de code ne révèle jamais si le compte existe.
    expect(candidate).toContain("Si ce compte existe et n'est pas encore activé");
    // Le nouvel essai du lien après échec ne renvoie pas un lien périmé.
    expect(candidate).toContain("current.verificationToken !== tokenHash");
  });

  it("l'agence peut renvoyer le lien, corriger l'adresse ou confirmer l'e-mail après vérification d'identité (motif obligatoire, journalisé)", () => {
    const router = read("server/routers/adminCandidateManagement.ts");
    expect(router).toContain("accountEmailAssist: publicProcedure");
    expect(router).toContain("candidate_email_confirmed_by_admin");
    expect(router).toContain("reason.length < 10");
    expect(router).toMatch(/accountEmailAssist: publicProcedure[\s\S]{0,900}requireValidAdminSession\(input\.sessionToken\)/);
    expect(read("client/src/components/Candidate360Workspace.tsx")).toContain("<AdminAccountEmailAssist");
    expect(read("server/routers/admin.ts")).toContain("clientAccountEmailVerified");
  });

  it("la page « vérifiez votre e-mail » propose de corriger l'adresse et le code WhatsApp ; la connexion y renvoie", () => {
    const page = read("client/src/pages/VerifyEmailSent.tsx");
    expect(page).toContain('data-testid="correct-email-form"');
    expect(page).toContain('data-testid="whatsapp-activation"');
    expect(page).toContain("options.data?.whatsapp");
    expect(read("client/src/pages/Login.tsx")).toContain('data-testid="login-email-help-link"');
  });
});
