import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildActivationRelanceMessage, planActivationRelance } from "../shared/activationRelance";

const settings = vi.hoisted(() => new Map<string, string>());
const email = vi.hoisted(() => ({ send: vi.fn() }));
const whatsapp = vi.hoisted(() => ({ send: vi.fn(), configured: true }));
vi.mock("./services/documentDrafts", () => ({
  readDraftSetting: async (_db: unknown, key: string) => settings.get(key) ?? null,
  writeDraftSetting: async (_db: unknown, key: string, value: string) => { settings.set(key, value); },
}));
vi.mock("./emailService", () => ({ sendActivationReminderEmail: (...args: unknown[]) => email.send(...args) }));
vi.mock("./whatsappService", () => ({ isWhatsAppConfigured: () => whatsapp.configured, sendWhatsAppMessage: (...args: unknown[]) => whatsapp.send(...args) }));
vi.mock("./routers/candidate", () => ({ issueVerificationToken: () => ({ rawToken: "raw-token-123", tokenHash: "hash-123" }) }));

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const H = 3_600_000;
const created = (hoursAgo: number, now: Date) => new Date(now.getTime() - hoursAgo * H);

describe("relance des inscrits non activés : planification", () => {
  const now = new Date("2026-11-30T10:00:00Z");
  it("trois rappels à 2 h, 24 h et 72 h, jamais avant l'heure", () => {
    expect(planActivationRelance({ createdAt: created(1, now), verified: false, reachable: true }, { count: 0 }, now)).toEqual({ due: false, reason: "too_early" });
    expect(planActivationRelance({ createdAt: created(3, now), verified: false, reachable: true }, { count: 0 }, now)).toEqual({ due: true, step: 1 });
    expect(planActivationRelance({ createdAt: created(25, now), verified: false, reachable: true }, { count: 1, at: created(20, now).toISOString() }, now)).toEqual({ due: true, step: 2 });
    expect(planActivationRelance({ createdAt: created(80, now), verified: false, reachable: true }, { count: 2, at: created(50, now).toISOString() }, now)).toEqual({ due: true, step: 3 });
  });
  it("jamais deux rappels dans les 12 h, arrêt après le troisième, à 7 jours ou dès l'activation", () => {
    expect(planActivationRelance({ createdAt: created(26, now), verified: false, reachable: true }, { count: 1, at: created(3, now).toISOString() }, now)).toEqual({ due: false, reason: "too_soon_after_last" });
    expect(planActivationRelance({ createdAt: created(100, now), verified: false, reachable: true }, { count: 3 }, now)).toEqual({ due: false, reason: "done" });
    expect(planActivationRelance({ createdAt: created(24 * 8, now), verified: false, reachable: true }, { count: 0 }, now)).toEqual({ due: false, reason: "too_late" });
    expect(planActivationRelance({ createdAt: created(30, now), verified: true, reachable: true }, { count: 0 }, now)).toEqual({ due: false, reason: "verified" });
  });
  it("le message WhatsApp ne contient jamais le lien d'activation", () => {
    for (const step of [1, 2, 3] as const) {
      const message = buildActivationRelanceMessage({ step, firstName: "Awa", helpUrl: "https://www.3mtravelagency.com/verify-email-sent?email=a%40b.fr" });
      expect(message.whatsapp).not.toContain("verify-email-link");
      expect(message.whatsapp).not.toMatch(/token=/);
      expect(message.whatsapp).toContain("verify-email-sent");
    }
  });
});

describe("relance des inscrits non activés : passage automatique", () => {
  beforeEach(() => { settings.clear(); email.send.mockReset(); whatsapp.send.mockReset(); whatsapp.configured = true; delete process.env.ACTIVATION_RELANCE_AUTO; });

  function fakeDb(accounts: Array<Record<string, unknown>>) {
    const updates: Array<Record<string, unknown>> = [];
    let call = 0;
    const db = {
      // 1er appel : comptes non activés ; 2e : compteurs de relance déjà enregistrés.
      select: () => ({ from: () => ({ where: () => ({ limit: async () => {
        if (call++ === 0) return accounts;
        return Array.from(settings.entries()).filter(([key]) => key.startsWith("activation_reminder:")).map(([key, value]) => ({ key, value }));
      } }) }) }),
      update: () => ({ set: (values: Record<string, unknown>) => { updates.push(values); return { where: async () => undefined }; } }),
    };
    return { db: db as never, updates };
  }

  it("envoie un nouveau lien par e-mail et un rappel WhatsApp sans lien, puis avance le compteur", async () => {
    const { runActivationRelances } = await import("./services/activationRelance");
    const now = new Date("2026-11-30T10:00:00Z");
    const { db, updates } = fakeDb([{ id: 5, fullName: "Awa Test", email: "awa@example.com", phone: "+237679656668", createdAt: created(3, now), evaluationDeclarationStatus: "not_declared" }]);
    email.send.mockResolvedValue(undefined);
    whatsapp.send.mockResolvedValue({ success: true });
    const report = await runActivationRelances(db, { now });
    expect(report.sent).toBe(1);
    expect(email.send).toHaveBeenCalledWith(expect.objectContaining({ to: "awa@example.com", verificationToken: "raw-token-123", redirect: "/evaluation?onboarding=registration" }));
    expect(whatsapp.send.mock.calls[0][1]).not.toContain("raw-token-123");
    expect(updates[0]).toMatchObject({ verificationToken: "hash-123" });
    expect(JSON.parse(settings.get("activation_reminder:5")!)).toMatchObject({ count: 1 });
    // Deuxième passage immédiat : rien à renvoyer.
    const again = await runActivationRelances(fakeDb([{ id: 5, fullName: "Awa Test", email: "awa@example.com", phone: "+237679656668", createdAt: created(3, now), evaluationDeclarationStatus: "not_declared" }]).db, { now });
    expect(again.due).toBe(0);
  });

  it("ne part pas la nuit, ni quand la relance est coupée, et un e-mail en échec n'est pas renvoyé en boucle", async () => {
    const { runActivationRelances } = await import("./services/activationRelance");
    const night = new Date("2026-11-30T23:00:00Z");
    expect((await runActivationRelances(fakeDb([{ id: 6, fullName: "A", email: "a@a.fr", phone: null, createdAt: created(3, night), evaluationDeclarationStatus: "not_declared" }]).db, { now: night })).sent).toBe(0);
    process.env.ACTIVATION_RELANCE_AUTO = "off";
    expect((await runActivationRelances(fakeDb([]).db)).enabled).toBe(false);
    delete process.env.ACTIVATION_RELANCE_AUTO;
    const now = new Date("2026-11-30T10:00:00Z");
    email.send.mockRejectedValue(new Error("SMTP down"));
    whatsapp.configured = false;
    const report = await runActivationRelances(fakeDb([{ id: 7, fullName: "B", email: "b@b.fr", phone: null, createdAt: created(3, now), evaluationDeclarationStatus: "validated" }]).db, { now });
    expect(report.outcomes[0]).toMatchObject({ emailSent: false, whatsappSent: false });
    expect(JSON.parse(settings.get("activation_reminder:7")!).count).toBe(1);
  });

  it("le démarrage est branché et coupable par ACTIVATION_RELANCE_AUTO", () => {
    expect(read("server/_core/index.ts")).toContain("startActivationRelanceAuto();");
    expect(read("server/services/activationRelance.ts")).toContain("ACTIVATION_RELANCE_AUTO");
  });
});
