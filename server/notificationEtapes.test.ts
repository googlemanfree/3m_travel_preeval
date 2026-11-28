import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const settings = vi.hoisted(() => new Map<string, string>());
const out = vi.hoisted(() => ({ email: vi.fn(), whatsapp: vi.fn(), configured: true }));
vi.mock("./services/documentDrafts", () => ({
  readDraftSetting: async (_db: unknown, key: string) => settings.get(key) ?? null,
  writeDraftSetting: async (_db: unknown, key: string, value: string) => { settings.set(key, value); },
}));
vi.mock("./emailService", () => ({ sendClientNotificationEmail: (...args: unknown[]) => out.email(...args) }));
vi.mock("./whatsappService", () => ({ isWhatsAppConfigured: () => out.configured, sendWhatsAppMessage: (...args: unknown[]) => out.whatsapp(...args) }));

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const input = { candidateId: 7, fullName: "Awa Test", email: "awa@example.com", dossierNumber: "3M-2026-0007", procedureLabel: "Belgique · Études", step: { key: "documents", label: { fr: "Collecte et contrôle des pièces scolaires", en: "Collecting and checking academic documents" } } };

/** 1er select : compte (téléphone, langue) ; 2e : préférences de contact. */
function fakeDb(account: Record<string, unknown>, prefs: Record<string, unknown> | null) {
  let call = 0;
  const inserted: Array<Record<string, unknown>> = [];
  const chain: any = { from: () => chain, where: () => chain, limit: async () => [call++ === 0 ? account : prefs].filter(Boolean) };
  return { db: { select: () => chain, insert: () => ({ values: async (values: Record<string, unknown>) => { inserted.push(values); } }) } as never, inserted };
}

describe("notification à chaque avancée de l'étape", () => {
  beforeEach(() => { settings.clear(); out.email.mockReset(); out.whatsapp.mockReset(); out.configured = true; out.email.mockResolvedValue(true); out.whatsapp.mockResolvedValue({ success: true }); });
  const noon = new Date("2026-11-30T11:00:00Z");

  it("texte dans la langue du candidat, avec le vocabulaire de sa procédure et la prochaine action de l'étape", async () => {
    const { buildStepNotice } = await import("./services/stepNotification");
    const fr = buildStepNotice({ ...input, language: "fr" });
    expect(fr.title).toBe("Votre dossier avance");
    expect(fr.body).toContain("Belgique · Études");
    expect(fr.body).toContain("Collecte et contrôle des pièces scolaires");
    expect(fr.body).toContain("Déposez les pièces demandées");
    const en = buildStepNotice({ ...input, language: "en" });
    expect(en.title).toBe("Your file is moving forward");
    expect(en.body).toContain("Collecting and checking academic documents");
    expect(en.body).not.toMatch(/dossier|étape/);
    // Aucun employeur, aucun engagement de résultat.
    expect(buildStepNotice({ ...input, language: "fr", step: { key: "decision", label: { fr: "Décision de l'autorité", en: "Authority decision" } } }).body).not.toMatch(/employeur|garanti|accord(é|e) /i);
  });

  it("espace client toujours ; e-mail sauf refus ; WhatsApp seulement avec l'accord explicite du candidat", async () => {
    const { notifyCandidateStepAdvance } = await import("./services/stepNotification");
    const withConsent = fakeDb({ phone: "+237679656668", language: "fr" }, { emailEnabled: 1, whatsappOptIn: 1, quietFrom: null, quietTo: null });
    expect(await notifyCandidateStepAdvance(withConsent.db, input, noon)).toEqual({ notified: true, emailSent: true, whatsappSent: true });
    expect(withConsent.inserted[0]).toMatchObject({ candidateId: 7, type: "dossier_step" });

    settings.clear(); out.email.mockClear(); out.whatsapp.mockClear();
    const noConsent = fakeDb({ phone: "+237679656668", language: "fr" }, { emailEnabled: 0, whatsappOptIn: null, quietFrom: null, quietTo: null });
    expect(await notifyCandidateStepAdvance(noConsent.db, input, noon)).toEqual({ notified: true, emailSent: false, whatsappSent: false });
    expect(out.email).not.toHaveBeenCalled();
    expect(out.whatsapp).not.toHaveBeenCalled();

    const noPrefs = fakeDb({ phone: "+237679656668", language: "en" }, null);
    expect(await notifyCandidateStepAdvance(noPrefs.db, input, noon)).toEqual({ notified: true, emailSent: true, whatsappSent: false });
    expect(String(out.email.mock.calls.at(-1)?.[0].title)).toBe("Your file is moving forward");
  });

  it("pas d'e-mail ni de WhatsApp pendant les heures de silence, ni plus d'un par heure", async () => {
    const { notifyCandidateStepAdvance } = await import("./services/stepNotification");
    // 22 h–6 h à Douala : à 22 h 30 UTC+1 = 21 h 30 UTC.
    const night = new Date("2026-11-30T21:30:00Z");
    const quiet = fakeDb({ phone: "+237679656668", language: "fr" }, { emailEnabled: 1, whatsappOptIn: 1, quietFrom: 22, quietTo: 6 });
    expect(await notifyCandidateStepAdvance(quiet.db, input, night)).toEqual({ notified: true, emailSent: false, whatsappSent: false });
    const first = fakeDb({ phone: "+237679656668", language: "fr" }, { emailEnabled: 1, whatsappOptIn: 1, quietFrom: null, quietTo: null });
    expect((await notifyCandidateStepAdvance(first.db, input, noon)).emailSent).toBe(true);
    const second = fakeDb({ phone: "+237679656668", language: "fr" }, { emailEnabled: 1, whatsappOptIn: 1, quietFrom: null, quietTo: null });
    expect(await notifyCandidateStepAdvance(second.db, input, new Date(noon.getTime() + 20 * 60_000))).toEqual({ notified: true, emailSent: false, whatsappSent: false });
    const later = fakeDb({ phone: "+237679656668", language: "fr" }, { emailEnabled: 1, whatsappOptIn: 1, quietFrom: null, quietTo: null });
    expect((await notifyCandidateStepAdvance(later.db, input, new Date(noon.getTime() + 61 * 60_000))).emailSent).toBe(true);
  });

  it("le circuit passe par ce service quand l'étape avance", () => {
    expect(read("server/services/procedureCircuit.ts")).toContain("notifyCandidateStepAdvance");
    expect(read("server/services/procedureCircuit.ts")).not.toContain('type: "dossier_step", title: "Votre dossier avance"');
  });
});
