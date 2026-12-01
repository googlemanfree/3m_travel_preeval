import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { like } from "drizzle-orm";

/** Registre de relecture sur une vraie base JETABLE (BILAN_AUTO_TEST_DATABASE_URL), --no-file-parallelism. */
const URL = process.env.BILAN_AUTO_TEST_DATABASE_URL;

describe.skipIf(!URL)("registre de relecture des pages (vraie base)", () => {
  let db: any, s: any, svc: any;
  beforeAll(async () => {
    process.env.DATABASE_URL = URL;
    ({ getDb: db } = await import("./db"));
    db = (await db())!;
    s = await import("../drizzle/schema");
    svc = await import("./services/pageReviews");
    await db.delete(s.agencySettings).where(like(s.agencySettings.settingKey, "page_review:%"));
  });
  afterAll(async () => { if (db) await db.delete(s.agencySettings).where(like(s.agencySettings.settingKey, "page_review:%")); });

  it("marquer, relire, remplacer et retirer une relecture", async () => {
    expect(await svc.readPageReviews(db)).toEqual([]);
    await svc.markPageReviewed(db, "/Canada/", "admin@3m.test", "texte et sources relus", new Date("2026-12-02T10:00:00Z"));
    let reviews = await svc.readPageReviews(db);
    expect(reviews).toHaveLength(1);
    expect(reviews[0]).toMatchObject({ path: "/canada", reviewedBy: "admin@3m.test", note: "texte et sources relus" });
    await svc.markPageReviewed(db, "/canada", "autre@3m.test", null, new Date("2026-12-05T10:00:00Z"));
    reviews = await svc.readPageReviews(db);
    expect(reviews).toHaveLength(1);
    expect(reviews[0].reviewedBy).toBe("autre@3m.test");
    await svc.unmarkPageReviewed(db, "/canada/");
    expect(await svc.readPageReviews(db)).toEqual([]);
  });
});

describe.skipIf(!URL)("besoins de recrutement (vraie base)", () => {
  let db: any, s: any, svc: any;
  beforeAll(async () => {
    process.env.DATABASE_URL = URL;
    ({ getDb: db } = await import("./db"));
    db = (await db())!;
    s = await import("../drizzle/schema");
    svc = await import("./services/hiringNeeds");
    await db.delete(s.agencySettings).where(like(s.agencySettings.settingKey, "hiring_need:%"));
  });
  afterAll(async () => { if (db) await db.delete(s.agencySettings).where(like(s.agencySettings.settingKey, "hiring_need:%")); });

  it("déposer, suivre dans le pipeline et mettre à jour un besoin", async () => {
    const created = await svc.createHiringNeed(db, { company: "Société Exemple", country: "Canada", role: "Soudeur", positions: 3, startDate: "2027-02-01", contactName: "Contact Exemple", contactEmail: "contact@example.com", contactPhone: null, message: null });
    expect(created.stage).toBe("need_received");
    expect(created.source).toBe("site");
    const listed = await svc.listHiringNeeds(db);
    expect(listed).toHaveLength(1);
    const updated = await svc.updateHiringNeed(db, created.code, { stage: "profiles_sent", source: "linkedin", lastContactAt: "2026-12-02", nextFollowUpAt: "2026-12-09" });
    expect(updated).toMatchObject({ stage: "profiles_sent", source: "linkedin", nextFollowUpAt: "2026-12-09", company: "Société Exemple" });
    expect(await svc.updateHiringNeed(db, "0000000000", { stage: "placed" })).toBeNull();
  });
});
