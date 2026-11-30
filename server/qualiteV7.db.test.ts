import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { inArray, like } from "drizzle-orm";

/** Alertes passeport et journal du dossier sur une vraie base JETABLE (BILAN_AUTO_TEST_DATABASE_URL), --no-file-parallelism. */
const URL = process.env.BILAN_AUTO_TEST_DATABASE_URL;

describe.skipIf(!URL)("passeports à vérifier et journal du dossier (vraie base)", () => {
  let db: any, s: any, svc: any, journal: any;
  const stamp = String(Date.now()).slice(-8);
  const ids: number[] = [];
  const auditIds: number[] = [];
  const iso = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
  const identity = (expiryDate: string) => JSON.stringify({ kind: "passport_identity_v1", surname: "TEST", givenNames: "Zu", dateOfBirth: "1990-01-01", passportNumber: "ZZ123456", expiryDate, plannedTravelDate: null, enteredBy: "a@3m.test", enteredAt: new Date().toISOString() });

  beforeAll(async () => {
    process.env.DATABASE_URL = URL;
    ({ getDb: db } = await import("./db"));
    db = (await db())!;
    s = await import("../drizzle/schema");
    svc = await import("./services/passportAlerts");
    journal = await import("./services/dossierJournal");
    const make = async (name: string, expiry: string | null, opts: { deleted?: boolean; fileStatus?: string } = {}) => {
      const result: any = await db.insert(s.candidates).values({ fullName: `Zp ${name} ${stamp}`, email: `zp${stamp}.${name}@mail.test`, passwordHash: "x", phone: "+237655000001", deletedAt: opts.deleted ? new Date() : null } as never);
      const id = Number(result[0]?.insertId ?? result.insertId);
      ids.push(id);
      if (expiry !== undefined) await db.insert(s.candidateFiles).values({ candidateId: id, fileType: "passeport", fileName: "p.pdf", fileUrl: "https://x/p.pdf", fileKey: `k/${stamp}/${name}`, status: opts.fileStatus ?? "uploaded", extractedData: expiry ? identity(expiry) : null } as never);
      return id;
    };
    await make("expire", iso(-30));
    await make("court", iso(60));
    await make("conforme", iso(900));
    await make("nonsaisi", null);
    await make("corbeille", iso(-10), { deleted: true });
    await make("rejete", iso(-10), { fileStatus: "rejected" });
    for (const [action, resourceType, resourceId, outcome] of [
      ["tracking_link_issued", "dossier", `online_9${stamp}`, "success"],
      ["dossier_advisor_assigned", "dossier", `online_9${stamp}`, "success"],
      ["tracking_link_issued", "dossier", `online_8${stamp}`, "success"],
      ["candidate_whatsapp_relance", "candidate", `online_9${stamp}`, "failure"],
    ] as const) {
      const result: any = await db.insert(s.adminAuditLogs).values({ adminEmail: "agent@3m.test", action, category: "access", resourceType, resourceId, outcome, details: JSON.stringify({ assignee: "b@3m.test" }) } as never);
      auditIds.push(Number(result[0]?.insertId ?? result.insertId));
    }
  });

  afterAll(async () => {
    if (!db) return;
    if (ids.length) {
      await db.delete(s.candidateFiles).where(inArray(s.candidateFiles.candidateId, ids));
      await db.delete(s.candidates).where(inArray(s.candidates.id, ids));
    }
    if (auditIds.length) await db.delete(s.adminAuditLogs).where(inArray(s.adminAuditLogs.id, auditIds));
  });

  it("signale les passeports expirés et trop courts, avec le nom du client, sans les conformes, corbeille ni pièces rejetées", async () => {
    const alerts = (await svc.loadPassportAlerts(db)).filter((alert: any) => alert.fullName.endsWith(stamp));
    expect(alerts.map((alert: any) => `${alert.fullName.split(" ")[1]}:${alert.status}`)).toEqual(["expire:expired", "court:too_short"]);
    expect(alerts[0].phone).toBe("+237655000001");
    expect(alerts[0].daysLeft).toBeLessThan(alerts[1].daysLeft);
  });

  it("le journal ne renvoie que les interventions réussies du dossier demandé", async () => {
    const entries = await journal.loadDossierJournal(db, [`online_9${stamp}`], null);
    expect(entries.map((entry: any) => entry.label).sort()).toEqual(["Lien de suivi remis au client", "Responsable du dossier modifié"]);
    expect(entries.every((entry: any) => entry.actor === "agent@3m.test")).toBe(true);
    expect(entries.find((entry: any) => entry.label.startsWith("Responsable"))!.detail).toBe("b@3m.test");
    expect(await journal.loadDossierJournal(db, [], null)).toEqual([]);
    expect(await journal.loadDossierJournal(db, [`online_7${stamp}`], null)).toEqual([]);
  });
});
