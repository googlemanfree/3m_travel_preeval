import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const settings = vi.hoisted(() => new Map<string, string>());
vi.mock("./services/documentDrafts", () => ({
  readDraftSetting: async (_db: unknown, key: string) => settings.get(key) ?? null,
  writeDraftSetting: async (_db: unknown, key: string, value: string) => { settings.set(key, value); },
}));

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const db = {} as never;

describe("connexion par code à 6 chiffres", () => {
  beforeEach(() => settings.clear());

  it("émet un code à 6 chiffres stocké haché, valable 10 minutes, à usage unique", async () => {
    const { issueLoginCode, checkLoginCode, LOGIN_CODE_TTL_MS } = await import("./services/candidateLoginCode");
    const now = new Date("2026-11-30T10:00:00Z");
    const issued = await issueLoginCode(db, 9, "email", now);
    if (!("code" in issued)) throw new Error("code attendu");
    expect(issued.code).toMatch(/^\d{6}$/);
    expect(settings.get("candidate_login_code:9")).not.toContain(issued.code);
    expect(JSON.parse(settings.get("candidate_login_code:9")!).expiresAt).toBe(new Date(now.getTime() + LOGIN_CODE_TTL_MS).toISOString());
    expect(await checkLoginCode(db, 9, issued.code, new Date(now.getTime() + 60_000))).toEqual({ ok: true });
    // Usage unique.
    expect(await checkLoginCode(db, 9, issued.code, new Date(now.getTime() + 61_000))).toEqual({ ok: false, reason: "none" });
  });

  it("refuse un code faux, expiré ou après 5 essais, et un renvoi trop rapide n'émet rien", async () => {
    const { issueLoginCode, checkLoginCode } = await import("./services/candidateLoginCode");
    const now = new Date("2026-11-30T10:00:00Z");
    const issued = await issueLoginCode(db, 3, "whatsapp", now);
    if (!("code" in issued)) throw new Error("code attendu");
    expect(await issueLoginCode(db, 3, "email", new Date(now.getTime() + 30_000))).toEqual({ skipped: true });
    const wrong = issued.code === "000000" ? "111111" : "000000";
    for (let attempt = 1; attempt <= 4; attempt += 1) expect(await checkLoginCode(db, 3, wrong, now)).toEqual({ ok: false, reason: "wrong" });
    expect(await checkLoginCode(db, 3, wrong, now)).toEqual({ ok: false, reason: "locked" });
    // Le bon code ne marche plus une fois le verrou posé.
    expect(await checkLoginCode(db, 3, issued.code, now)).toMatchObject({ ok: false });
    const second = await issueLoginCode(db, 4, "email", now);
    if (!("code" in second)) throw new Error("code attendu");
    expect(await checkLoginCode(db, 4, second.code, new Date(now.getTime() + 11 * 60_000))).toEqual({ ok: false, reason: "expired" });
  });

  it("le routeur ne révèle jamais si le compte existe, limite le débit et n'accepte que les comptes confirmés", () => {
    const candidate = read("server/routers/candidate.ts");
    expect(candidate).toContain("requestLoginCode: publicProcedure");
    expect(candidate).toContain("Si ce compte existe, un code de connexion vient d’être envoyé");
    expect(candidate).toMatch(/if \(!candidate \|\| !candidate\.emailVerified\) return generic;/);
    expect(candidate).toContain("loginCodeEmailLimiter.check(input.email)");
    expect(candidate).toContain("loginCodeVerifyLimiter.check(input.email)");
    expect(candidate).toMatch(/loginWithCode: publicProcedure[\s\S]{0,2500}signCandidateToken\(candidate\.id\)/);
    // WhatsApp en échec : repli par e-mail pour ne pas laisser le candidat sans code.
    expect(candidate).toContain("WhatsApp en échec");
  });

  it("la page de connexion propose le code (e-mail ou WhatsApp) et partage la fin de connexion avec le mot de passe", () => {
    const login = read("client/src/pages/Login.tsx");
    expect(login).toContain('data-testid="login-with-code"');
    expect(login).toContain("onSuccess: completeLogin,");
    expect(login).toContain('autoComplete="one-time-code"');
  });
});
