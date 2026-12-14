import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, inArray, like } from "drizzle-orm";

/**
 * Espace client d'un dossier ouvert par l'équipe, sur une base à collation BINAIRE (comme l'hébergement) :
 * - e-mail du dossier agence saisi avec majuscules → le client voit quand même son dossier et les pièces de l'agence ;
 * - dossier 360 créé avant le compte (sans propriétaire) → rattaché, checklist visible ;
 * - cloche sans dossier 360 → visible dans Notifications ;
 * - le dossier 360 d'un autre compte n'est jamais repris.
 * Exécuté seulement si BILAN_AUTO_TEST_DATABASE_URL pointe vers une base JETABLE ; lancer avec --no-file-parallelism.
 */
const URL = process.env.BILAN_AUTO_TEST_DATABASE_URL;

describe.skipIf(!URL)("espace client · dossier ouvert par l'équipe", () => {
  let ctx: any;
  const stamp = String(Date.now()).slice(-9);
  const mail = (name: string) => `zl${stamp}.${name}@example.org`;

  beforeAll(async () => {
    process.env.DATABASE_URL = URL;
    process.env.JWT_SECRET ||= "test-secret-for-client-space-agency-link-0123456789";
    const { getDb } = await import("./db");
    const db = (await getDb())!;
    const s = await import("../drizzle/schema");
    const c = await import("../drizzle/caseTrackingSchema");
    const account = { fullName: "Zl Client", passwordHash: "x".repeat(60), dossierStatus: "nouveau", emailVerified: true, avatarVerificationStatus: "verified", avatarUrl: "/a.png", evaluationDeclarationStatus: "not_declared" };
    const [client] = await db.insert(s.candidates).values({ ...account, email: mail("client") } as never).$returningId();
    const [lonely] = await db.insert(s.candidates).values({ ...account, fullName: "Zl Seul", email: mail("seul") } as never).$returningId();
    const [other] = await db.insert(s.candidates).values({ ...account, fullName: "Zl Autre", email: mail("autre") } as never).$returningId();
    // E-mail tapé par l'équipe avec des majuscules (forme enregistrée avant le correctif).
    const [agency] = await db.insert(s.agencyDossiers).values({ fullName: "Zl Client", email: `ZL${stamp}.Client@Example.ORG`, phone: "+237", destination: "Belgique", visaType: "etudes", createdByAdmin: "t@t.test", status: "documents_requis" } as never).$returningId();
    await db.insert(s.agencyDossierDocuments).values({ dossierId: agency.id, documentType: "autre", documentName: "Avertissement extrait de rôle.pdf", documentUrl: "/manus-storage/zl.pdf", source: "admin_upload", uploadedBy: "t@t.test" } as never);
    // Dossier 360 ouvert avant le compte : pas de propriétaire.
    const [orphanCase] = await db.insert(c.cases).values({ caseNumber: `3M-AGN-ZL${stamp}`, candidateId: null, legacyAgencyDossierId: agency.id, sourceChannel: "agency_manual", countryTarget: "Belgique", caseType: "integral", visaType: "etudes", currentStatus: "documents_requis" } as never).$returningId();
    await db.insert(c.documentRequirements).values({ caseId: orphanCase.id, documentType: "Preuve de fonds", isRequired: true } as never);
    // Un 2ᵉ dossier agence au même e-mail, mais dont le 360 appartient déjà à un autre compte : on n'y touche pas.
    const [agency2] = await db.insert(s.agencyDossiers).values({ fullName: "Zl Client", email: mail("client"), phone: "+237", destination: "Canada", visaType: "travail", createdByAdmin: "t@t.test" } as never).$returningId();
    const [foreignCase] = await db.insert(c.cases).values({ caseNumber: `3M-AGN-ZM${stamp}`, candidateId: other.id, legacyAgencyDossierId: agency2.id, sourceChannel: "agency_manual", countryTarget: "Canada", caseType: "integral", visaType: "travail", currentStatus: "nouveau" } as never).$returningId();
    // Cloche sans aucun dossier 360 (ex. document déposé directement dans le compte).
    await db.insert(c.clientNotifications).values({ candidateId: lonely.id, caseId: null, type: "admin_document_shared", title: "Un document a été ajouté à votre dossier", body: "x", actionUrl: "/mon-espace?section=documents" } as never);
    const adminToken = `zl-token-${stamp}-0123456789abcdef0123456789`;
    await db.insert(s.adminAccounts).values({ email: `zl.${stamp}@example.test`, adminType: "evaluation", role: "admin", fullName: "Zl Admin", status: "active", requiresPasswordChange: false, sessionToken: adminToken, sessionExpiresAt: new Date(Date.now() + 3_600_000) } as never);
    const { appRouter } = await import("./routers");
    const { signCandidateToken } = await import("./routers/candidate");
    const caller = (id: number) => appRouter.createCaller({ req: { headers: { authorization: `Bearer ${signCandidateToken(id)}` }, socket: { remoteAddress: "127.0.0.1" } }, res: {} } as never) as any;
    ctx = { db, s, c, client: client.id, lonely: lonely.id, other: other.id, agencyIds: [agency.id, agency2.id], caseIds: [orphanCase.id, foreignCase.id], orphanCase: orphanCase.id, foreignCase: foreignCase.id, call: caller, adminToken,
      admin: appRouter.createCaller({ req: { headers: {} , socket: { remoteAddress: "127.0.0.1" } }, res: {} } as never) as any };
  }, 60_000);

  afterAll(async () => {
    if (!ctx) return;
    const { db, s, c } = ctx;
    await db.delete(s.candidateMessages).where(inArray(s.candidateMessages.candidateId, [ctx.client, ctx.lonely, ctx.other]));
    await db.delete(s.adminAccounts).where(like(s.adminAccounts.email, `zl.${stamp}@%`));
    await db.delete(c.clientNotifications).where(inArray(c.clientNotifications.candidateId, [ctx.client, ctx.lonely, ctx.other]));
    await db.delete(c.documentRequirements).where(inArray(c.documentRequirements.caseId, ctx.caseIds));
    await db.delete(c.cases).where(inArray(c.cases.id, ctx.caseIds));
    await db.delete(s.agencyDossierDocuments).where(inArray(s.agencyDossierDocuments.dossierId, ctx.agencyIds));
    await db.delete(s.agencyDossiers).where(inArray(s.agencyDossiers.id, ctx.agencyIds));
    await db.delete(s.candidates).where(like(s.candidates.email, `zl${stamp}.%`));
  });

  it("le client voit son dossier agence et les pièces de l'agence malgré la casse de l'e-mail", async () => {
    const summary = await ctx.call(ctx.client).candidate.getClientDashboardSummary();
    const numbers = summary.onlineDossiers.map((dossier: any) => dossier.dossierNumber);
    expect(numbers).toContain(`3M-AGN-${String(ctx.agencyIds[0]).padStart(4, "0")}`);
    expect(summary.agencyDocuments.map((doc: any) => doc.documentName)).toContain("Avertissement extrait de rôle.pdf");
    expect(summary.workflow.evaluationRequired).toBe(false);
  });

  it("rattache le dossier 360 sans propriétaire et montre sa checklist, sans reprendre celui d'un autre compte", async () => {
    const mine = await ctx.call(ctx.client).caseTracking.getMyCases();
    const ids = mine.cases.map((item: any) => item.id);
    expect(ids).toContain(ctx.orphanCase);
    expect(ids).not.toContain(ctx.foreignCase);
    expect(mine.cases.find((item: any) => item.id === ctx.orphanCase).requirements.map((r: any) => r.documentType)).toContain("Preuve de fonds");
    const [foreign] = await ctx.db.select({ candidateId: ctx.c.cases.candidateId }).from(ctx.c.cases).where(eq(ctx.c.cases.id, ctx.foreignCase));
    expect(foreign.candidateId).toBe(ctx.other);
  });

  it("affiche une cloche même quand aucun dossier 360 n'existe encore", async () => {
    const lonely = await ctx.call(ctx.lonely).caseTracking.getMyCases();
    expect(lonely.cases).toEqual([]);
    expect(lonely.notifications).toHaveLength(1);
    expect(lonely.unreadNotifications).toBe(1);
  });

  it("un message envoyé depuis le 360 du dossier agence arrive dans la messagerie et la cloche du client", async () => {
    const result = await ctx.admin.admin.sendCandidate360Message({ sessionToken: ctx.adminToken, candidateId: `agency_${ctx.agencyIds[0]}`, content: "Bonjour, vos documents fiscaux sont disponibles dans votre espace.", channel: "whatsapp" });
    expect(result).toBeTruthy();
    const messages = await ctx.db.select().from(ctx.s.candidateMessages).where(eq(ctx.s.candidateMessages.candidateId, ctx.client));
    expect(messages.map((m: any) => m.content).join(" ")).toContain("documents fiscaux");
    const mine = await ctx.call(ctx.client).caseTracking.getMyCases();
    expect(mine.notifications.length).toBeGreaterThan(0);
  });
});
