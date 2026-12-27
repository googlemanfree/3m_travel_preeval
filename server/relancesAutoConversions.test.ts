import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { DEFAULT_RELANCE_SETTINGS, buildBalanceReminderWhatsApp, decideRelanceChannels, sanitizeRelanceSettings, summarizeRelanceJournal, type RelanceSettings } from "../shared/autoRelance";
import { buildCountryConversions, cleanVisitCountry } from "../shared/countryConversions";
import { planReminder } from "./services/documentReminders";
import { allowVisit, resetVisitRateForTests, VISIT_RATE_PER_HOUR } from "./services/countryVisitBeacon";

const read = (path: string) => readFileSync(resolve(__dirname, "..", path), "utf8");
// 10:00 à Douala
const now = new Date("2026-12-12T09:00:00Z");
const settings = (over: Partial<RelanceSettings> = {}): RelanceSettings => ({ ...DEFAULT_RELANCE_SETTINGS, ...over });
const decide = (over: Partial<Parameters<typeof decideRelanceChannels>[0]> = {}) =>
  decideRelanceChannels({ settings: settings(), kind: "documents", prefs: null, sentLast7Days: 0, phoneValid: true, whatsappConfigured: true, now, ...over });

describe("relances automatiques · réglages", () => {
  it("valeurs par défaut sûres quand rien n'est enregistré ou que le JSON est abîmé", () => {
    expect(sanitizeRelanceSettings(null)).toEqual(DEFAULT_RELANCE_SETTINGS);
    expect(sanitizeRelanceSettings("n'importe quoi")).toEqual(DEFAULT_RELANCE_SETTINGS);
  });
  it("borne le plafond, trie et dédoublonne le calendrier (3 étapes au plus)", () => {
    const clean = sanitizeRelanceSettings({ enabled: false, maxPerWeek: 99, documentScheduleDays: [14, 3, 3, 0, 200, 7, 21], minDaysBetween: -4, kinds: { paiement: false }, channels: { whatsapp: false } });
    expect(clean.enabled).toBe(false);
    expect(clean.maxPerWeek).toBe(5);
    expect(clean.documentScheduleDays).toEqual([3, 7, 14]);
    expect(clean.minDaysBetween).toBe(1);
    expect(clean.kinds).toEqual({ documents: true, paiement: false, rendez_vous: true, message: false });
    expect(clean.channels).toEqual({ email: true, whatsapp: false });
  });
});

describe("relances automatiques · canaux", () => {
  it("par défaut : e-mail et WhatsApp", () => {
    expect(decide()).toEqual({ email: { send: true }, whatsapp: { send: true }, any: true });
  });
  it("interrupteur général ou type coupé : rien ne part", () => {
    expect(decide({ settings: settings({ enabled: false }) })).toMatchObject({ any: false, email: { reason: "relances_coupees" } });
    expect(decide({ settings: settings({ kinds: { documents: false, paiement: true, rendez_vous: true, message: false } }) })).toMatchObject({ any: false, whatsapp: { reason: "type_coupe" } });
  });
  it("refus WhatsApp du candidat : seul l'e-mail part (PR 361 respectée)", () => {
    const result = decide({ prefs: { whatsappOptIn: 0 } });
    expect(result.email.send).toBe(true);
    expect(result.whatsapp).toEqual({ send: false, reason: "refus_candidat" });
  });
  it("e-mails coupés par le candidat : seul WhatsApp part", () => {
    const result = decide({ prefs: { emailEnabled: 0 } });
    expect(result.email).toEqual({ send: false, reason: "emails_coupes" });
    expect(result.whatsapp.send).toBe(true);
  });
  it("heures de silence (heure de Douala, passage de minuit compris) : rien ne part", () => {
    expect(decide({ prefs: { quietFrom: 9, quietTo: 12 } })).toMatchObject({ any: false, email: { reason: "heures_de_silence" } });
    expect(decide({ prefs: { quietFrom: 22, quietTo: 7 } }).any).toBe(true);
    expect(decide({ prefs: { quietFrom: 22, quietTo: 7 }, now: new Date("2026-12-12T23:30:00Z") }).any).toBe(false);
  });
  it("plafond hebdomadaire atteint, ou lien de désinscription utilisé : rien ne part", () => {
    expect(decide({ sentLast7Days: 2 })).toMatchObject({ any: false, email: { reason: "plafond_hebdo" } });
    expect(decide({ sentLast7Days: 2, settings: settings({ maxPerWeek: 3 }) }).any).toBe(true);
    expect(decide({ prefs: { stopLink: true } })).toMatchObject({ any: false, email: { reason: "desinscrit" } });
  });
  it("WhatsApp non configuré ou numéro invalide : jamais de faux envoi", () => {
    expect(decide({ whatsappConfigured: false }).whatsapp).toEqual({ send: false, reason: "whatsapp_non_configure" });
    expect(decide({ phoneValid: false }).whatsapp).toEqual({ send: false, reason: "numero_invalide" });
    expect(decide({ settings: settings({ channels: { email: true, whatsapp: false } }) }).whatsapp).toEqual({ send: false, reason: "canal_coupe" });
  });
});

describe("relances automatiques · pièces manquantes avec le calendrier réglé", () => {
  const base = { email: "a@b.cm", fullName: "Awa", lastActivityAt: new Date("2026-12-01T09:00:00Z"), remindersSinceActivity: 0, lastReminderAt: null, missing: 2, replace: 0, total: 6, optedOut: false };
  it("respecte les jours réglés et l'écart minimal", () => {
    expect(planReminder(base, now, [5, 10]).due).toBe(true);
    expect(planReminder(base, now, [12]).reason).toBe("trop tôt");
    expect(planReminder({ ...base, remindersSinceActivity: 1 }, now, [5]).reason).toBe("relances épuisées");
    expect(planReminder({ ...base, remindersSinceActivity: 1, lastReminderAt: new Date("2026-12-10T09:00:00Z") }, now, [3, 7], 5).reason).toBe("relance trop récente");
  });
  it("jamais sans pièce réellement manquante", () => {
    expect(planReminder({ ...base, missing: 0, replace: 0 }, now, [1]).due).toBe(false);
  });
});

describe("relances automatiques · messages et journal", () => {
  it("WhatsApp du solde : montant et échéance réels, sans pénalité inventée", () => {
    const text = buildBalanceReminderWhatsApp({ fullName: "Awa", dossierNumber: "3M-2026-0042", balanceLabel: "150 000 FCFA", dueLabel: "10 décembre 2026", late: true, clientSpaceUrl: "https://www.3mtravelagency.com/mon-espace" });
    expect(text).toContain("150 000 FCFA");
    expect(text).toContain("échéance du 10 décembre 2026 dépassée");
    expect(text).not.toMatch(/pénalit|annul|suspen/i);
  });
  it("résumé du journal par type et canal", () => {
    const summary = summarizeRelanceJournal([
      { kind: "documents", channel: "email", status: "sent", count: 4 },
      { kind: "documents", channel: "whatsapp", status: "sent", count: 2 },
      { kind: "paiement", channel: "whatsapp", status: "skipped", count: 3 },
      { kind: "rendez_vous", channel: "email", status: "failed", count: 1 },
    ]);
    expect(summary.sent.documents).toEqual({ email: 4, whatsapp: 2 });
    expect(summary).toMatchObject({ totalSent: 6, skipped: 3, failed: 1 });
  });
});

describe("conversions par pays", () => {
  it("regroupe « Canada » / « canada », calcule les taux et met les pays sans nom à part", () => {
    const result = buildCountryConversions({
      visits: [{ country: "Canada", count: 40 }, { country: "Allemagne", count: 10 }],
      evaluations: [{ country: "Canada" }, { country: "canada" }, { country: "CANADA" }, { country: "Allemagne" }, { country: null }, { country: "Autre" }],
      dossiers: [{ country: "canada" }, { country: "Luxembourg" }],
    });
    const canada = result.rows.find((row) => row.key === "canada")!;
    expect(canada).toMatchObject({ label: "Canada", visits: 40, evaluations: 3, dossiers: 1, visitToEvaluation: 7.5, evaluationToDossier: 33.3 });
    expect(result.rows.find((row) => row.key === "luxembourg")).toMatchObject({ visits: 0, evaluations: 0, dossiers: 1, visitToEvaluation: null, evaluationToDossier: null });
    expect(result.unknownCountry).toEqual({ evaluations: 2, dossiers: 0 });
    expect(result.totals).toMatchObject({ visits: 50, evaluations: 6, dossiers: 2 });
    expect(result.rows[0].key).toBe("canada");
  });
  it("compteur public : seulement un nom de pays plausible", () => {
    expect(cleanVisitCountry("Côte d’Ivoire")).toBe("Côte d’Ivoire");
    expect(cleanVisitCountry("Tanzanie & Zanzibar")).toBe("Tanzanie & Zanzibar");
    expect(cleanVisitCountry("<script>")).toBeNull();
    expect(cleanVisitCountry("x".repeat(61))).toBeNull();
    expect(cleanVisitCountry(42)).toBeNull();
  });
  it("limite les envois par adresse et par heure", () => {
    resetVisitRateForTests();
    const t = Date.now();
    for (let index = 0; index < VISIT_RATE_PER_HOUR; index += 1) expect(allowVisit("1.2.3.4", t)).toBe(true);
    expect(allowVisit("1.2.3.4", t)).toBe(false);
    expect(allowVisit("5.6.7.8", t)).toBe(true);
    expect(allowVisit("1.2.3.4", t + 3_600_001)).toBe(true);
  });
});

describe("branchements", () => {
  it("les trois relances existantes passent par les réglages communs et le journal", () => {
    for (const path of ["server/scheduled/documentReminderJob.ts", "server/scheduled/balanceDueReminders.ts", "server/services/consultationSlots.ts"]) {
      const source = read(path);
      expect(source).toMatch(/readRelanceSettings/);
      expect(source).toMatch(/decideRelanceChannels/);
      expect(source).toMatch(/logRelance/);
    }
  });
  it("le routeur est monté, l'onglet admin affiche les deux panneaux et la fiche pays compte la visite", () => {
    expect(read("server/routers.ts")).toMatch(/autoRelance: autoRelanceRouter/);
    const dashboard = read("client/src/pages/AdminDashboard.tsx");
    expect(dashboard).toMatch(/<AdminCountryConversions \/>/);
    expect(dashboard).toMatch(/<AdminAutoRelances \/>/);
    expect(read("client/src/pages/CountryDetailPage.tsx")).toMatch(/trackCountryVisit\(baseCountry\.name\)/);
    expect(read("server/_core/index.ts")).toMatch(/\/api\/track\/country-visit/);
  });
  it("tables additives créées au premier usage, sans migration", () => {
    expect(read("server/services/autoRelanceStore.ts")).toMatch(/CREATE TABLE IF NOT EXISTS candidate_relance_log/);
    expect(read("server/services/countryConversionsLoader.ts")).toMatch(/CREATE TABLE IF NOT EXISTS country_page_visits/);
  });
});
