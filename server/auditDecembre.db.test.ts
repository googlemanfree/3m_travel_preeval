import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, inArray, like } from "drizzle-orm";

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

describe.skipIf(!URL)("agenda unifié (vraie base)", () => {
  let db: any, s: any, agenda: any, markers: any;
  const stamp = String(Date.now()).slice(-8);
  const stayIds: number[] = [];
  const flightIds: number[] = [];
  const ymd = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
  beforeAll(async () => {
    process.env.DATABASE_URL = URL;
    ({ getDb: db } = await import("./db"));
    db = (await db())!;
    s = await import("../drizzle/schema");
    agenda = await import("./services/unifiedAgenda");
    markers = await import("./services/flightTestMarkers");
  });
  afterAll(async () => {
    if (!db) return;
    if (stayIds.length) await db.delete(s.tourismServiceRequests).where(inArray(s.tourismServiceRequests.id, stayIds));
    // Retire seulement les marqueurs « Test » posés par ce test (la liste des marqueurs est une seule ligne de réglages).
    for (const id of flightIds) await markers.setFlightTest(db, id, false, "nettoyage").catch(() => undefined);
    if (flightIds.length) await db.delete(s.flightBookingRequests).where(inArray(s.flightBookingRequests.id, flightIds));
  });

  it("séjours confirmés et départs de vol à venir y figurent ; vols annulés, de test, passés ou sans date n'y figurent pas", async () => {
    const stay = async (name: string, status: string, offset: number) => {
      const [row] = await db.insert(s.tourismServiceRequests).values({ reference: `ZG-${stamp}-${name}`.slice(0, 32), fullName: `Zg ${name}`, email: `zg${stamp}.${name}@mail.test`, phone: "+237655000002", destination: "Dubaï", departureDate: new Date(`${ymd(offset)}T00:00:00Z`), serviceTypesJson: "[]", status } as never).$returningId();
      stayIds.push(row.id); return row.id;
    };
    const flight = async (name: string, status: string, date: string | null, time?: string) => {
      const [row] = await db.insert(s.flightBookingRequests).values({ requestRef: `ZG${stamp}${name}`.slice(0, 32), candidateEmail: `zg${stamp}.${name}@mail.test`, flightId: `f-${name}`, flightData: { origin: "DLA", destination: "CDG", ...(date ? { departureDate: date, ...(time ? { departureTime: time } : {}) } : {}) }, passengerData: [{ firstName: "A" }, { firstName: "B" }], status } as never).$returningId();
      flightIds.push(row.id); return row.id;
    };
    const confirmed = await stay("ok", "confirmed", 5);
    await stay("nouveau", "new", 6);
    await stay("hors", "confirmed", 200);
    const ok = await flight("ok", "issued", ymd(3), "08:15");
    await flight("annule", "cancelled", ymd(3));
    const testFlight = await flight("test", "issued", ymd(4));
    await markers.setFlightTest(db, testFlight, true, "agent@3m.test");
    await flight("passe", "issued", ymd(-2));
    await flight("sans", "issued", null);
    const events = (await agenda.loadUnifiedAgenda(db, ymd(0), ymd(60))).filter((item: any) => item.id === `stay:${confirmed}` || item.id.startsWith("flight:") || item.id.startsWith("stay:"));
    const ids = events.map((item: any) => item.id).filter((id: string) => id === `stay:${confirmed}` || id === `flight:${ok}` || stayIds.some((sid) => id === `stay:${sid}`) || flightIds.some((fid) => id === `flight:${fid}`));
    expect(ids.sort()).toEqual([`stay:${confirmed}`, `flight:${ok}`].sort());
    const flightEvent = events.find((item: any) => item.id === `flight:${ok}`);
    expect(flightEvent).toMatchObject({ kind: "flight", hasTime: true });
    expect(flightEvent.at.endsWith("T08:15")).toBe(true);
    expect(flightEvent.detail).toContain("2 passager(s)");
  });
});

describe.skipIf(!URL)("rapport de transparence (vraie base)", () => {
  let db: any, s: any, rs: any, report: any;
  const stamp = String(Date.now()).slice(-8);
  const candidateIds: number[] = [];
  const outcomeIds: number[] = [];
  beforeAll(async () => {
    process.env.DATABASE_URL = URL;
    ({ getDb: db } = await import("./db"));
    db = (await db())!;
    s = await import("../drizzle/schema");
    rs = await import("../drizzle/remoteSupportSchema");
    report = await import("./services/transparencyReport");
  });
  afterAll(async () => {
    if (!db) return;
    if (outcomeIds.length) await db.delete(rs.caseOutcomes).where(inArray(rs.caseOutcomes.id, outcomeIds));
    if (candidateIds.length) await db.delete(s.candidates).where(inArray(s.candidates.id, candidateIds));
  });

  it("agrège sans nom : décisions, délai moyen, motifs ; les décisions annulées et hors trimestre sont ignorées", async () => {
    // trimestre isolé dans le futur lointain pour ne pas mélanger avec d'autres données de la base de test
    const created = new Date("2031-04-02T10:00:00Z");
    for (let i = 0; i < 6; i += 1) {
      const [c] = await db.insert(s.candidates).values({ fullName: `Zt ${i} ${stamp}`, email: `zt${stamp}.${i}@mail.test`, passwordHash: "x", createdAt: created } as never).$returningId();
      candidateIds.push(c.id);
      const [o] = await db.insert(rs.caseOutcomes).values({ candidateId: c.id, destination: "Canada", visaType: "etudes", outcome: i < 5 ? "refused" : "accepted", decidedOn: "2031-05-02", refusalReason: i < 5 ? "Fonds insuffisants" : null, recordedBy: "agent@3m.test" } as never).$returningId();
      outcomeIds.push(o.id);
    }
    const [voided] = await db.insert(rs.caseOutcomes).values({ candidateId: candidateIds[0], destination: "Canada", visaType: "etudes", outcome: "refused", decidedOn: "2031-05-03", recordedBy: "agent@3m.test", voidedAt: new Date() } as never).$returningId();
    const [outside] = await db.insert(rs.caseOutcomes).values({ candidateId: candidateIds[0], destination: "Canada", visaType: "etudes", outcome: "refused", decidedOn: "2031-08-03", recordedBy: "agent@3m.test" } as never).$returningId();
    outcomeIds.push(voided.id, outside.id);
    const result = await report.loadTransparencyReport(db, 2031, 2);
    expect(result.period).toBe("T2 2031");
    expect(result.accountsCreated).toBe("6");
    expect(result.decisions).toMatchObject({ total: "6", refused: "5", accepted: "moins de 5" });
    expect(result.averageDelayDays).toBe("30 jours (sur 6 décisions)");
    expect(result.refusalReasons).toEqual([{ reason: "fonds insuffisants", count: "5" }]);
    expect(JSON.stringify(result)).not.toContain(stamp);
  });
});

describe.skipIf(!URL)("second protocole d'un dossier d'agence (vraie base)", () => {
  let db: any, s: any, svc: any, sig: any;
  const stamp = String(Date.now()).slice(-8);
  const ids: number[] = [];
  const dossier = async (name: string, paid: boolean) => {
    const result: any = await db.insert(s.agencyDossiers).values({ fullName: `Zp ${name} ${stamp}`, email: `zp${stamp}.${name}@mail.test`, phone: "+237655000004", destination: "Canada", visaType: "travail", createdByAdmin: "agent@3m.test", initialPaymentStatus: paid ? "paid" : "pending" } as never);
    const id = Number(result[0]?.insertId ?? result.insertId);
    ids.push(id);
    return id;
  };
  beforeAll(async () => {
    process.env.DATABASE_URL = URL;
    ({ getDb: db } = await import("./db"));
    db = (await db())!;
    s = await import("../drizzle/schema");
    svc = await import("./services/agencySecondProtocol");
    sig = await import("./services/agencyAgreementSignature");
  });
  afterAll(async () => {
    if (!db) return;
    for (const id of ids) {
      await db.delete(s.agencySettings).where(inArray(s.agencySettings.settingKey, [`agency_second_protocol:${id}`, `agency_agreement_signed:${id}`]));
    }
    if (ids.length) await db.delete(s.agencyDossiers).where(inArray(s.agencyDossiers.id, ids));
  });

  it("bloqué sans paiement confirmé ni Protocole N°01 signé ; proposé ensuite ; une seule signature ; refus de re-proposer un protocole signé", async () => {
    const unpaid = await dossier("impaye", false);
    await expect(svc.activateAgencySecondProtocol(db, { dossierId: unpaid, employer: "Société Exemple", position: "Soudeur", adminEmail: "agent@3m.test" })).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    const id = await dossier("ok", true);
    let state = await svc.readAgencySecondProtocolState(db, id);
    expect(state).toMatchObject({ paymentConfirmed: true, protocolOneSigned: false, record: null });
    await expect(svc.activateAgencySecondProtocol(db, { dossierId: id, employer: "Société Exemple", position: "Soudeur", adminEmail: "agent@3m.test" })).rejects.toThrow(/Protocole N°01/);
    await sig.saveAgencyAgreementSignature(db, { dossierId: id, dossierNumber: svc.agencyDossierNumber(id), signedAt: new Date().toISOString(), signatureName: "Zp Ok", ipAddress: "1.2.3.4", empreinteSha: "abc", pdfUrl: null, candidateEmail: `zp${stamp}.ok@mail.test` });
    state = await svc.readAgencySecondProtocolState(db, id);
    expect(state.protocolOneSigned).toBe(true);
    await expect(svc.activateAgencySecondProtocol(db, { dossierId: id, employer: "S", position: "x", adminEmail: "agent@3m.test" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    const proposed = await svc.activateAgencySecondProtocol(db, { dossierId: id, employer: " Société Exemple ", position: " Soudeur ", adminEmail: "agent@3m.test" });
    expect(proposed).toMatchObject({ employer: "Société Exemple", position: "Soudeur", signed: null, dossierNumber: svc.agencyDossierNumber(id) });
    await expect(svc.recordAgencySecondProtocolSignature(db, unpaid, { signedAt: "x", signatureName: "x", ipAddress: "", empreinteSha: "", pdfUrl: null, formulaChosen: null })).rejects.toMatchObject({ code: "PRECONDITION_FAILED" }); // pas de proposition sur ce dossier
    const signed = await svc.recordAgencySecondProtocolSignature(db, id, { signedAt: new Date().toISOString(), signatureName: "Zp Ok", ipAddress: "1.2.3.4", empreinteSha: "def", pdfUrl: "https://f.test/p2.pdf", formulaChosen: "integral" });
    expect(signed.signed).toMatchObject({ signatureName: "Zp Ok", formulaChosen: "integral" });
    await expect(svc.recordAgencySecondProtocolSignature(db, id, { signedAt: "x", signatureName: "x", ipAddress: "", empreinteSha: "", pdfUrl: null, formulaChosen: null })).rejects.toMatchObject({ code: "BAD_REQUEST" }); // déjà signé
    await expect(svc.activateAgencySecondProtocol(db, { dossierId: id, employer: "Autre société", position: "Autre poste", adminEmail: "agent@3m.test" })).rejects.toMatchObject({ code: "CONFLICT" });
    expect((await svc.loadAgencySecondProtocol(db, id))?.signed?.empreinteSha).toBe("def");
  });
});

describe.skipIf(!URL)("suivi du second protocole dans le pilotage (vraie base)", () => {
  let db: any, s: any, svc: any, sig: any, center: any;
  const stamp = String(Date.now()).slice(-8);
  const ids: number[] = [];
  const dossier = async (name: string) => {
    const result: any = await db.insert(s.agencyDossiers).values({ fullName: `Zq ${name} ${stamp}`, email: `zq${stamp}.${name}@mail.test`, phone: "+237655000005", destination: "Canada", visaType: "travail", createdByAdmin: "agent@3m.test", initialPaymentStatus: "paid" } as never);
    const id = Number(result[0]?.insertId ?? result.insertId);
    ids.push(id);
    await sig.saveAgencyAgreementSignature(db, { dossierId: id, dossierNumber: svc.agencyDossierNumber(id), signedAt: new Date().toISOString(), signatureName: "Zq", ipAddress: "1.2.3.4", empreinteSha: "abc", pdfUrl: null, candidateEmail: `zq${stamp}.${name}@mail.test` });
    return id;
  };
  beforeAll(async () => {
    process.env.DATABASE_URL = URL;
    ({ getDb: db } = await import("./db"));
    db = (await db())!;
    s = await import("../drizzle/schema");
    svc = await import("./services/agencySecondProtocol");
    sig = await import("./services/agencyAgreementSignature");
    center = await import("./services/pilotageCenter");
  });
  afterAll(async () => {
    if (!db) return;
    for (const id of ids) await db.delete(s.agencySettings).where(inArray(s.agencySettings.settingKey, [`agency_second_protocol:${id}`, `agency_agreement_signed:${id}`]));
    if (ids.length) await db.delete(s.agencyDossiers).where(inArray(s.agencyDossiers.id, ids));
  });

  it("une proposition de 9 jours sans signature est à relancer, une signature récente est annoncée, une proposition de 2 jours ne l'est pas", async () => {
    const now = new Date();
    const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000);
    const waiting = await dossier("attente");
    const recent = await dossier("recent");
    const fresh = await dossier("neuf");
    await svc.activateAgencySecondProtocol(db, { dossierId: waiting, employer: "Société Exemple", position: "Soudeur", adminEmail: "agent@3m.test" }, daysAgo(9));
    await svc.activateAgencySecondProtocol(db, { dossierId: recent, employer: "Atelier Exemple", position: "Électricien", adminEmail: "agent@3m.test" }, daysAgo(4));
    await svc.recordAgencySecondProtocolSignature(db, recent, { signedAt: daysAgo(1).toISOString(), signatureName: "Zq recent", ipAddress: "1.2.3.4", empreinteSha: "x", pdfUrl: null, formulaChosen: null });
    await svc.activateAgencySecondProtocol(db, { dossierId: fresh, employer: "Chantier Exemple", position: "Maçon", adminEmail: "agent@3m.test" }, daysAgo(2));
    const { sections } = await center.loadTodayCenter(db, now);
    const mine = (key: string) => sections.find((section: any) => section.key === key).items.filter((item: any) => ids.some((id) => item.id === `agency_${id}`)).map((item: any) => item.id);
    expect(mine("protocol2_waiting")).toEqual([`agency_${waiting}`]);
    expect(mine("protocol2_signed")).toEqual([`agency_${recent}`]);
    const waitingItem = sections.find((section: any) => section.key === "protocol2_waiting").items.find((item: any) => item.id === `agency_${waiting}`);
    expect(waitingItem.protocolTwo).toEqual({ employer: "Société Exemple", position: "Soudeur" });
    expect(waitingItem.phone).toBe("+237655000005");
  });
});

describe.skipIf(!URL)("comptes de test créés par l'équipe (vraie base)", () => {
  let db: any, s: any, svc: any, second: any;
  beforeAll(async () => {
    process.env.DATABASE_URL = URL;
    ({ getDb: db } = await import("./db"));
    db = (await db())!;
    s = await import("../drizzle/schema");
    svc = await import("./services/testAccounts");
    second = await import("./services/agencySecondProtocol");
  });
  afterAll(async () => {
    if (!db) return;
    await db.delete(s.agencyDossiers).where(like(s.agencyDossiers.email, "test.%@example.invalid"));
    await db.delete(s.candidates).where(like(s.candidates.email, "test.%@example.invalid"));
  });

  it("crée un compte et un dossier payé non signé ; l'archivage ne touche pas aux autres comptes ; rien n'est supprimé", async () => {
    // un vrai client dont l'adresse ressemble de loin à un test ne doit jamais être archivé
    await db.insert(s.candidates).values({ fullName: "Vrai Client", email: `test.vraiclient${Date.now()}@gmail.com`, passwordHash: "x", emailVerified: true } as never);
    const created = await svc.createTestAccount(db, "agent@3m.test");
    expect(created.email).toMatch(/^test\.[0-9a-f]{6}@example\.invalid$/);
    expect(created.temporaryPassword).toMatch(/^[A-Za-z2-9]{4}-[A-Za-z2-9]{4}-[A-Za-z2-9]{4}$/);
    const [account] = await db.select().from(s.candidates).where(eq(s.candidates.id, created.candidateId));
    expect(account).toMatchObject({ emailVerified: true, avatarVerificationStatus: "verified", dossierStatus: "documents", activeDossierNumber: created.dossierNumber });
    expect(account.passwordHash).not.toContain(created.temporaryPassword); // jamais en clair
    expect(await (await import("bcryptjs")).default.compare(created.temporaryPassword, account.passwordHash)).toBe(true);
    const state = await second.readAgencySecondProtocolState(db, created.agencyDossierId);
    expect(state).toMatchObject({ paymentConfirmed: true, protocolOneSigned: false, record: null });
    expect((await svc.listTestAccounts(db)).some((row: any) => row.id === created.candidateId)).toBe(true);
    const archived = await svc.archiveTestAccounts(db, "agent@3m.test");
    expect(archived.accounts).toBeGreaterThanOrEqual(1);
    expect(archived.dossiers).toBeGreaterThanOrEqual(1);
    const [after] = await db.select().from(s.candidates).where(eq(s.candidates.id, created.candidateId));
    expect(after.deletedAt).not.toBeNull(); // archivé, pas effacé
    expect(after.deletedBy).toBe("agent@3m.test");
    expect((await svc.listTestAccounts(db)).some((row: any) => row.id === created.candidateId)).toBe(false);
    const [real] = await db.select().from(s.candidates).where(like(s.candidates.email, "test.vraiclient%@gmail.com"));
    expect(real.deletedAt).toBeNull(); // le vrai client n'est pas touché
    await db.delete(s.candidates).where(like(s.candidates.email, "test.vraiclient%@gmail.com"));
  });
});
