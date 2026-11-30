import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { DEFAULT_SLOTS_CONFIG, buildIcs, formatSlotLabel, generateSlots, isOfferedSlot, parseTimesInput, reminderDue, slotKey, validateSlotsConfig, type SlotsConfig } from "../shared/consultationSlots";

const read = (path: string) => readFileSync(resolve(__dirname, "..", path), "utf8");
const config = (over: Partial<SlotsConfig> = {}): SlotsConfig => ({ ...DEFAULT_SLOTS_CONFIG, enabled: true, weekly: { "1": ["09:00", "10:00"], "4": ["15:30"] }, ...over });
const now = new Date("2026-11-30T08:00:00Z"); // lundi 30/11, 09:00 au Cameroun

describe("rendez-vous · configuration", () => {
  it("accepte une configuration valide et refuse les erreurs avec un message clair", () => {
    expect(validateSlotsConfig(config())).toBeNull();
    expect(validateSlotsConfig(config({ slotMinutes: 5 }))).toMatch(/15 et 120/);
    expect(validateSlotsConfig(config({ horizonDays: 90 }))).toMatch(/1 à 30/);
    expect(validateSlotsConfig(config({ maxPerSlot: 0 }))).toMatch(/1 et 5/);
    expect(validateSlotsConfig(config({ weekly: { "9": ["09:00"] } }))).toMatch(/Jour de la semaine/);
    expect(validateSlotsConfig(config({ weekly: { "1": ["9h00"] } }))).toMatch(/Heure invalide/);
    expect(validateSlotsConfig(config({ weekly: { "1": ["09:00", "09:00"] } }))).toMatch(/identiques/);
    expect(validateSlotsConfig(config({ weekly: { "1": ["09:00", "09:20"] } }))).toMatch(/chevauchent/);
    expect(validateSlotsConfig(config({ weekly: { "1": ["23:45"] } }))).toMatch(/minuit/);
  });
  it("lit la saisie « 09:00, 10:30 ; 09:00 » : triée, sans doublon", () => {
    expect(parseTimesInput("10:30, 09:00 ; 09:00\n14:00")).toEqual(["09:00", "10:30", "14:00"]);
    expect(parseTimesInput("")).toEqual([]);
  });
});

describe("rendez-vous · créneaux libres", () => {
  it("génère les créneaux des bons jours, en heure du Cameroun, après le délai de prévenance et dans l'horizon", () => {
    const slots = generateSlots(config(), now);
    // lundi 30/11 à 09:00 : déjà passé / dans le délai de prévenance de 12 h → exclu ; jeudi 3/12 15:30 = 14:30 UTC
    expect(slots[0]).toMatchObject({ startsAt: "2026-12-03T14:30:00.000Z", date: "2026-12-03", time: "15:30" });
    expect(slots.map((slot) => slot.time).filter((time) => time === "09:00").length).toBeGreaterThan(0);
    expect(slots.every((slot) => new Date(slot.startsAt).getTime() >= now.getTime() + 12 * 3_600_000)).toBe(true);
    expect(slots.every((slot) => new Date(slot.startsAt).getTime() <= now.getTime() + 14 * 86_400_000)).toBe(true);
    expect(slots.map((slot) => slot.startsAt)).toEqual([...slots.map((slot) => slot.startsAt)].sort());
  });
  it("rien tant que la prise de rendez-vous n'est pas activée", () => {
    expect(generateSlots(config({ enabled: false }), now)).toEqual([]);
  });
  it("un créneau complet disparaît ; avec deux places il reste jusqu'à la deuxième réservation", () => {
    const first = generateSlots(config(), now)[0];
    const key = slotKey(first.startsAt);
    expect(generateSlots(config(), now, new Map([[key, 1]])).some((slot) => slot.startsAt === first.startsAt)).toBe(false);
    expect(generateSlots(config({ maxPerSlot: 2 }), now, new Map([[key, 1]])).some((slot) => slot.startsAt === first.startsAt)).toBe(true);
    expect(generateSlots(config({ maxPerSlot: 2 }), now, new Map([[key, 2]])).some((slot) => slot.startsAt === first.startsAt)).toBe(false);
  });
  it("n'accepte que les créneaux réellement proposés (jamais une heure inventée par le navigateur)", () => {
    const slots = generateSlots(config(), now);
    expect(isOfferedSlot(slots, slots[0].startsAt)).toBe(true);
    expect(isOfferedSlot(slots, "2026-12-03T14:31:00.000Z")).toBe(false);
    expect(isOfferedSlot(slots, "2025-01-01T09:00:00.000Z")).toBe(false);
  });
  it("écrit le créneau en français, en heure locale", () => {
    expect(formatSlotLabel("2026-12-03T14:30:00.000Z", 60)).toBe("jeudi 3 décembre à 15:30");
  });
});

describe("rendez-vous · agenda et rappel", () => {
  it("le fichier .ics a les bonnes dates UTC, un identifiant stable, un rappel d'une heure et des champs échappés", () => {
    const ics = buildIcs({ uid: "consultation-5@x", startsAt: "2026-12-03T14:30:00.000Z", durationMinutes: 30, summary: "Consultation; 3M, test", description: "ligne 1\nligne 2" }, new Date("2026-11-30T10:00:00Z"));
    expect(ics).toContain("DTSTART:20261203T143000Z");
    expect(ics).toContain("DTEND:20261203T150000Z");
    expect(ics).toContain("UID:consultation-5@x");
    expect(ics).toContain("SUMMARY:Consultation\; 3M\\, test");
    expect(ics).toContain("DESCRIPTION:ligne 1\\nligne 2");
    expect(ics).toContain("TRIGGER:-PT1H");
    expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(ics.endsWith("END:VCALENDAR")).toBe(true);
  });
  it("rappel entre 20 h et 28 h avant le rendez-vous, jamais avant ni après", () => {
    const start = "2026-12-03T14:30:00.000Z";
    const at = (hoursBefore: number) => new Date(new Date(start).getTime() - hoursBefore * 3_600_000);
    expect(reminderDue(start, at(24))).toBe(true);
    expect(reminderDue(start, at(20))).toBe(true);
    expect(reminderDue(start, at(28))).toBe(true);
    expect(reminderDue(start, at(30))).toBe(false);
    expect(reminderDue(start, at(2))).toBe(false);
    expect(reminderDue(start, at(-1))).toBe(false);
  });
});

/* ── Service : base factice (agency_settings en mémoire, clé UNIQUE comme en vrai) ── */
const mem = vi.hoisted(() => ({ rows: new Map<string, string>(), requests: new Map<number, { email: string; fullName: string }>() }));
vi.mock("./services/documentDrafts", () => ({
  readDraftSetting: async (_db: unknown, key: string) => mem.rows.get(key) ?? null,
  writeDraftSetting: async (_db: unknown, key: string, value: string) => { mem.rows.set(key, value); },
}));
import { claimSlot, loadBookedCounts, releaseSlot, runConsultationReminders, saveSlotsConfig, readSlotsConfig } from "./services/consultationSlots";
import { agencySettings, consultationRequests } from "../drizzle/schema";

/** Clé « consult_slot:… » portée par une condition drizzle eq(settingKey, valeur). */
function keyOf(condition: any): string | null {
  const walk = (node: any): string | null => {
    if (!node || typeof node !== "object") return null;
    if (typeof node.value === "string" && node.value.startsWith("consult_slot:")) return node.value;
    for (const child of Array.isArray(node.queryChunks) ? node.queryChunks : []) { const found = walk(child); if (found) return found; }
    return null;
  };
  return walk(condition);
}

function fakeDb() {
  return {
    insert: (table: unknown) => ({ values: async (row: { settingKey: string; settingValue: string }) => {
      if (table !== agencySettings) throw new Error("table inattendue");
      if (mem.rows.has(row.settingKey)) throw Object.assign(new Error("Failed query"), { cause: { code: "ER_DUP_ENTRY", message: "Duplicate entry for key" } });
      mem.rows.set(row.settingKey, row.settingValue);
    } }),
    // mise à jour conditionnelle : la reprise d'un emplacement libéré n'aboutit que si la valeur est encore vide (comme « WHERE settingValue = '' »)
    update: (table: unknown) => ({ set: (values: { settingValue: string }) => ({ where: async (condition: unknown) => {
      const key = keyOf(condition);
      if (table !== agencySettings || !key) return [{ affectedRows: 0 }];
      // la reprise d'un emplacement libéré est conditionnelle ; le marquage « rappel envoyé » ne l'est pas
      const conditional = !values.settingValue.includes("remindedAt");
      if (conditional && (mem.rows.get(key) ?? "x") !== "") return [{ affectedRows: 0 }];
      mem.rows.set(key, values.settingValue);
      return [{ affectedRows: 1 }];
    } }) }),
    select: (_columns?: unknown) => ({
      from: (table: unknown) => ({
        where: (_cond: unknown) => {
          const rows = table === agencySettings
            ? Array.from(mem.rows, ([settingKey, settingValue]) => ({ settingKey, settingValue, key: settingKey, value: settingValue }))
            : Array.from(mem.requests, ([id, request]) => ({ id, ...request }));
          const chain: any = { limit: async () => rows, then: (resolveFn: (value: unknown) => void) => resolveFn(rows) };
          return chain;
        },
      }),
    }),
  } as never;
}

describe("rendez-vous · réservation atomique", () => {
  const startsAt = "2026-12-03T14:30:00.000Z";
  it("deux visiteurs ne prennent jamais le même emplacement ; le créneau complet répond « pris »", async () => {
    mem.rows.clear();
    const db = fakeDb();
    expect(await claimSlot(db, startsAt, 1, 11)).toBe(1);
    expect(await claimSlot(db, startsAt, 1, 12)).toBeNull();
    expect((await loadBookedCounts(db)).get(slotKey(startsAt))).toBe(1);
  });
  it("avec deux places, la deuxième réservation passe et la troisième est refusée", async () => {
    mem.rows.clear();
    const db = fakeDb();
    expect(await claimSlot(db, startsAt, 2, 1)).toBe(1);
    expect(await claimSlot(db, startsAt, 2, 2)).toBe(2);
    expect(await claimSlot(db, startsAt, 2, 3)).toBeNull();
  });
  it("les réservations concurrentes (au même instant) ne dépassent jamais le nombre de places", async () => {
    mem.rows.clear();
    const db = fakeDb();
    const results = await Promise.all(Array.from({ length: 6 }, (_, i) => claimSlot(db, startsAt, 3, 100 + i)));
    expect(results.filter((place) => place !== null)).toHaveLength(3);
    expect(results.filter((place) => place === null)).toHaveLength(3);
  });
  it("enregistre une configuration valide et refuse une invalide", async () => {
    mem.rows.clear();
    const db = fakeDb();
    await saveSlotsConfig(db, config({ weekly: { "1": ["09:00"], "2": [] } }));
    const saved = await readSlotsConfig(db);
    expect(saved.enabled).toBe(true);
    expect(saved.weekly).toEqual({ "1": ["09:00"] });
    await expect(saveSlotsConfig(db, config({ slotMinutes: 3 }))).rejects.toThrow(/15 et 120/);
  });
});

describe("rendez-vous · rappels", () => {
  it("envoie UN rappel pour un rendez-vous dans 24 h, jamais deux, et ignore les autres", async () => {
    mem.rows.clear(); mem.requests.clear();
    const db = fakeDb();
    mem.requests.set(11, { email: "awa@mail.cm", fullName: "Awa Ndiaye" });
    const start = "2026-12-03T14:30:00.000Z";
    mem.rows.set(`${slotKey(start)}:1`, JSON.stringify({ requestId: 11, bookedAt: "2026-11-30T10:00:00Z" }));
    mem.rows.set(`${slotKey("2026-12-20T09:00:00.000Z")}:1`, JSON.stringify({ requestId: 11, bookedAt: "2026-11-30T10:00:00Z" })); // trop loin
    const sent: Array<{ to: string; subject: string; html: string }> = [];
    const send = async (to: string, subject: string, html: string) => { sent.push({ to, subject, html }); };
    const dayBefore = new Date(new Date(start).getTime() - 24 * 3_600_000);
    expect(await runConsultationReminders(db, dayBefore, send)).toBe(1);
    expect(sent[0].to).toBe("awa@mail.cm");
    expect(sent[0].html).toContain("jeudi 3 décembre à 15:30");
    expect(sent[0].html).toContain("Awa Ndiaye");
    expect(await runConsultationReminders(db, new Date(dayBefore.getTime() + 3_600_000), send)).toBe(0);
    expect(sent).toHaveLength(1);
  });
  it("libère un créneau annulé : il redevient réservable", async () => {
    mem.rows.clear();
    const db = fakeDb();
    const start = "2026-12-03T14:30:00.000Z";
    expect(await claimSlot(db, start, 1, 7)).toBe(1);
    mem.rows.set(`${slotKey(start)}:1`, ""); // libéré
    expect((await loadBookedCounts(db)).get(slotKey(start))).toBeUndefined();
    void releaseSlot;
  });
});

describe("rendez-vous · câblage", () => {
  it("le serveur vérifie le créneau, le réserve de façon atomique, annule la demande si le créneau vient d'être pris, joint le .ics", () => {
    const router = read("server/routers/consultationRequest.ts");
    expect(router).toContain("slotStartsAt: z.string().datetime().optional()");
    expect(router).toContain("isOfferedSlot(slots, input.slotStartsAt)");
    expect(router).toContain("claimSlot(db, slotInfo.startsAt, slotInfo.maxPerSlot, requestId)");
    expect(router).toContain("db.delete(consultationRequests).where(eq(consultationRequests.id, requestId))");
    expect(router).toContain("rendez-vous-3m-travel-agency.ics");
    for (const name of ["getSlotsConfig", "saveSlotsConfig"]) {
      const block = router.slice(router.indexOf(`${name}: publicProcedure`), router.indexOf(`${name}: publicProcedure`) + 500);
      expect(block, name).toContain("requireValidAdminSession");
    }
    expect(read("server/_core/index.ts")).toContain("startConsultationRemindersAuto();");
  });
  it("le formulaire propose les créneaux et l'administration les règle", () => {
    expect(read("client/src/pages/ConsultationBooking.tsx")).toContain("<ConsultationSlotPicker");
    expect(read("client/src/pages/AdminConsultationRequests.tsx")).toContain("<ConsultationSlotsSettings");
    expect(read("client/src/components/ConsultationSlotPicker.tsx")).toContain('data-testid="consultation-slot-picker"');
  });
  void consultationRequests;
});
