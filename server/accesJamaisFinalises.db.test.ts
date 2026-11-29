import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { inArray, like } from "drizzle-orm";

/** Accès ouverts par l'agence et jamais finalisés : lecture sur une base JETABLE (BILAN_AUTO_TEST_DATABASE_URL), --no-file-parallelism. */
const URL = process.env.BILAN_AUTO_TEST_DATABASE_URL;

describe.skipIf(!URL)("accès ouverts par l'agence jamais finalisés", () => {
  let db: any, s: any, remote: any;
  const stamp = String(Date.now()).slice(-8);
  const ids: number[] = [];
  const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000);
  const requirement = (setAt: Date, validDays = 7) => JSON.stringify({ setAt: setAt.toISOString(), expiresAt: new Date(setAt.getTime() + validDays * 86_400_000).toISOString(), by: "agent@3m.test" });

  beforeAll(async () => {
    process.env.DATABASE_URL = URL;
    ({ getDb: db } = await import("./db"));
    db = (await db())!;
    s = await import("../drizzle/schema");
    remote = await import("../drizzle/remoteSupportSchema");
    const make = async (name: string, deletedAt: Date | null = null) => {
      const result: any = await db.insert(s.candidates).values({ fullName: `Zu ${name} ${stamp}`, email: `zu${stamp}.${name}@mail.test`, passwordHash: "x", phone: "+237655000000", deletedAt } as never);
      const id = Number(result[0]?.insertId ?? result.insertId);
      ids.push(id);
      return id;
    };
    const fresh = await make("frais"), old = await make("ancien"), connected = await make("connecte"), done = await make("fini"), trashed = await make("corbeille", new Date());
    const set = (id: number, value: string) => db.insert(s.agencySettings).values({ settingKey: `candidate_password_change:${id}`, settingValue: value } as never);
    await set(fresh, requirement(daysAgo(1)));
    await set(old, requirement(daysAgo(20)));
    await set(connected, requirement(daysAgo(3)));
    await set(done, ""); // mot de passe déjà choisi : exigence effacée
    await set(trashed, requirement(daysAgo(2)));
    await db.insert(remote.candidateLoginEvents).values({ candidateId: connected, deviceHash: "a".repeat(64), deviceLabel: "test", createdAt: daysAgo(1) } as never);
    await db.insert(remote.candidateLoginEvents).values({ candidateId: old, deviceHash: "b".repeat(64), deviceLabel: "test", createdAt: daysAgo(40) } as never); // avant l'ouverture : ne compte pas
  });

  afterAll(async () => {
    if (!db) return;
    await db.delete(s.agencySettings).where(like(s.agencySettings.settingKey, "candidate_password_change:%"));
    if (ids.length) {
      await db.delete(remote.candidateLoginEvents).where(inArray(remote.candidateLoginEvents.candidateId, ids));
      await db.delete(s.candidates).where(inArray(s.candidates.id, ids));
    }
  });

  it("liste les accès en attente, du plus ancien au plus récent, sans l'accès fini ni le compte en corbeille", async () => {
    const { loadUnusedAgencyAccesses } = await import("./services/unusedAgencyAccesses");
    const items = (await loadUnusedAgencyAccesses(db)).filter((item) => item.fullName.endsWith(stamp));
    expect(items.map((item) => item.fullName.replace(` ${stamp}`, ""))).toEqual(["Zu ancien", "Zu connecte", "Zu frais"]);
    const byName = Object.fromEntries(items.map((item) => [item.fullName.replace(` ${stamp}`, ""), item]));
    expect(byName["Zu ancien"].expired).toBe(true);
    expect(byName["Zu ancien"].connectedWithoutChoosing).toBe(false);
    expect(byName["Zu frais"].expired).toBe(false);
    expect(byName["Zu frais"].daysSinceOpened).toBe(1);
    expect(byName["Zu connecte"].connectedWithoutChoosing).toBe(true);
    expect(byName["Zu frais"].ref).toMatch(/^account_\d+$/);
  });

  it("ne renvoie aucun secret", async () => {
    const { loadUnusedAgencyAccesses } = await import("./services/unusedAgencyAccesses");
    const items = await loadUnusedAgencyAccesses(db);
    expect(JSON.stringify(items)).not.toMatch(/password|passwordHash|\"x\"/i);
  });
});
