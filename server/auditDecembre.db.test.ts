import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { inArray, like } from "drizzle-orm";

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

describe.skipIf(!URL)("pièces : silence de 7 jours (vraie base)", () => {
  let db: any, s: any, svc: any;
  const stamp = String(Date.now()).slice(-8);
  const ids: number[] = [];
  const evalIds: number[] = [];
  const mail = (name: string) => `zs${stamp}.${name}@mail.test`;
  const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000);
  const candidate = async (name: string, status: string, createdDays: number, deletedAt: Date | null = null) => {
    const [row] = await db.insert(s.candidates).values({ fullName: `Zs ${name} ${stamp}`, email: mail(name), passwordHash: "x", phone: "+237655000001", dossierStatus: status, createdAt: daysAgo(createdDays), deletedAt } as never).$returningId();
    ids.push(row.id);
    return row.id;
  };
  const upload = async (name: string, uploadedDays: number) => {
    const [evaluation] = await db.insert(s.evaluations).values({ fullName: `Zs ${name}`, email: mail(name), phone: "+1", destinationCategory: "canada", visaType: "canada_travail" } as never).$returningId();
    evalIds.push(evaluation.id);
    await db.insert(s.clientDocuments).values({ evaluationId: evaluation.id, candidateEmail: mail(name).toUpperCase(), documentType: "passport", documentName: "passeport.pdf", documentUrl: "/manus-storage/passeport.pdf", uploadedAt: daysAgo(uploadedDays) } as never);
  };

  beforeAll(async () => {
    process.env.DATABASE_URL = URL;
    ({ getDb: db } = await import("./db"));
    db = (await db())!;
    s = await import("../drizzle/schema");
    svc = await import("./services/documentSilence");
  });
  afterAll(async () => {
    if (!db) return;
    if (evalIds.length) {
      await db.delete(s.clientDocuments).where(inArray(s.clientDocuments.evaluationId, evalIds));
      await db.delete(s.evaluations).where(inArray(s.evaluations.id, evalIds));
    }
    if (ids.length) await db.delete(s.candidates).where(inArray(s.candidates.id, ids));
  });

  it("ne remonte que les dossiers à l'étape documents, sans dépôt récent, hors comptes supprimés", async () => {
    const recent = await candidate("recent", "documents", 30); await upload("recent", 2);
    const old = await candidate("ancien", "documents", 30); await upload("ancien", 9);
    const never = await candidate("jamais", "documents", 15);
    const fresh = await candidate("neuf", "documents", 3);
    const wrongStage = await candidate("evaluation", "evaluation", 40);
    const deleted = await candidate("supprime", "documents", 40, new Date());
    const found = (await svc.loadSilentDossiers(db)).filter((row: any) => ids.includes(row.candidateId));
    expect(found.map((row: any) => row.candidateId)).toEqual([never, old]); // 15 jours puis 9 jours : le plus long d'abord
    expect(found[0].neverUploaded).toBe(true);
    expect(found[1].neverUploaded).toBe(false);
    for (const excluded of [recent, fresh, wrongStage, deleted]) expect(found.some((row: any) => row.candidateId === excluded)).toBe(false);
  });
});

describe.skipIf(!URL)("besoins employeurs dans « À faire aujourd'hui » (vraie base)", () => {
  let db: any, s: any, hiring: any, center: any;
  beforeAll(async () => {
    process.env.DATABASE_URL = URL;
    ({ getDb: db } = await import("./db"));
    db = (await db())!;
    s = await import("../drizzle/schema");
    hiring = await import("./services/hiringNeeds");
    center = await import("./services/pilotageCenter");
    await db.delete(s.agencySettings).where(like(s.agencySettings.settingKey, "hiring_need:%"));
  });
  afterAll(async () => { if (db) await db.delete(s.agencySettings).where(like(s.agencySettings.settingKey, "hiring_need:%")); });

  it("un besoin neuf est « sans réponse », une relance échue est « due », un besoin placé n'apparaît nulle part", async () => {
    const input = { company: "Société Exemple", country: "Canada", role: "Soudeur", positions: 2, startDate: null, contactName: "Contact Exemple", contactEmail: "c@example.com", contactPhone: null, message: null };
    const fresh = await hiring.createHiringNeed(db, input);
    const contacted = await hiring.createHiringNeed(db, { ...input, role: "Électricien" });
    await hiring.updateHiringNeed(db, contacted.code, { stage: "contacted", lastContactAt: "2026-12-01", nextFollowUpAt: "2026-12-05" });
    const placed = await hiring.createHiringNeed(db, { ...input, role: "Comptable" });
    await hiring.updateHiringNeed(db, placed.code, { stage: "placed", nextFollowUpAt: "2026-12-01" });
    const { sections } = await center.loadTodayCenter(db, new Date("2026-12-10T10:00:00Z"));
    const byKey = (key: string) => sections.find((section: any) => section.key === key);
    expect(byKey("hiring_new").items.map((item: any) => item.id)).toEqual([`hiring_${fresh.code}`]);
    expect(byKey("hiring_followup").items.map((item: any) => item.id)).toEqual([`hiring_${contacted.code}`]);
  });
});
