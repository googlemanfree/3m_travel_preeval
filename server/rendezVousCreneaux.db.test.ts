import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { like } from "drizzle-orm";

/** Réservation de créneaux sur une vraie base (colonne settingKey UNIQUE) : BILAN_AUTO_TEST_DATABASE_URL, base JETABLE, --no-file-parallelism. */
const URL = process.env.BILAN_AUTO_TEST_DATABASE_URL;

describe.skipIf(!URL)("rendez-vous · réservation atomique sur une vraie base", () => {
  let db: any, agencySettings: any;
  const startsAt = "2031-03-03T14:30:00.000Z"; // loin dans le futur : jamais en conflit avec de vraies données

  beforeAll(async () => {
    process.env.DATABASE_URL = URL;
    const mod = await import("./db");
    db = (await mod.getDb())!;
    ({ agencySettings } = await import("../drizzle/schema"));
    await db.delete(agencySettings).where(like(agencySettings.settingKey, "consult_slot:20310303%"));
  });
  afterAll(async () => { if (db) await db.delete(agencySettings).where(like(agencySettings.settingKey, "consult_slot:20310303%")); });

  it("12 réservations simultanées d'un créneau à 2 places : exactement 2 réussissent", async () => {
    const { claimSlot, loadBookedCounts } = await import("./services/consultationSlots");
    const { slotKey } = await import("../shared/consultationSlots");
    const results = await Promise.all(Array.from({ length: 12 }, (_, i) => claimSlot(db, startsAt, 2, 9000 + i)));
    expect(results.filter((place) => place !== null).sort()).toEqual([1, 2]);
    expect(results.filter((place) => place === null)).toHaveLength(10);
    expect((await loadBookedCounts(db)).get(slotKey(startsAt))).toBe(2);
  });

  it("un créneau libéré (valeur vide) redevient réservable, et une seule fois", async () => {
    const { claimSlot, releaseSlot, loadBookedCounts } = await import("./services/consultationSlots");
    const { slotKey } = await import("../shared/consultationSlots");
    await releaseSlot(db, startsAt, 9000);
    await releaseSlot(db, startsAt, 9001);
    // l'un des deux demandeurs d'origine était l'un de ces numéros : au moins une place se libère
    const freed = 2 - ((await loadBookedCounts(db)).get(slotKey(startsAt)) ?? 0);
    expect(freed).toBeGreaterThanOrEqual(1);
    const again = await Promise.all(Array.from({ length: 5 }, (_, i) => claimSlot(db, startsAt, 2, 9100 + i)));
    expect(again.filter((place) => place !== null)).toHaveLength(freed);
  });
});
