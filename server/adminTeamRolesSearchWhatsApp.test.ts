import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { daysSince, matchesAgeFilter, matchesIdleFilter } from "../shared/adminListAge";
import { PROCEDURE_PERMISSIONS, ROLE_PERMISSIONS, roleHasPermission } from "../shared/adminTeamRoles";
import { decideStageWhatsApp, inQuietHours } from "../shared/stageWhatsAppPolicy";
import { parseCandidateListUrl, serializeCandidateListUrl } from "../client/src/lib/adminCandidatePagination";
import { shouldLogAccess, resetAccessLogWindowForTests } from "./services/adminTeamRolesStore";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");
const now = new Date("2026-12-11T12:00:00Z");
const ago = (days: number) => new Date(now.getTime() - days * 86_400_000);

describe("liste admin — ancienneté et sans mouvement", () => {
  it("classe l'ancienneté par jours entiers", () => {
    expect(daysSince(ago(3.5), now)).toBe(3);
    expect(matchesAgeFilter(ago(2), "lt7", now)).toBe(true);
    expect(matchesAgeFilter(ago(7), "lt7", now)).toBe(false);
    expect(matchesAgeFilter(ago(7), "7_30", now)).toBe(true);
    expect(matchesAgeFilter(ago(45), "30_90", now)).toBe(true);
    expect(matchesAgeFilter(ago(120), "gt90", now)).toBe(true);
    expect(matchesAgeFilter(null, "gt90", now)).toBe(false);
    expect(matchesAgeFilter(null, "all", now)).toBe(true);
  });

  it("sans mouvement : dernier changement d'étape, jamais les dossiers clos ni les comptes", () => {
    expect(matchesIdleFilter({ createdAt: ago(60), lastMovementAt: ago(20), stage: "documents", source: "web" }, "14", now)).toBe(true);
    expect(matchesIdleFilter({ createdAt: ago(60), lastMovementAt: ago(3), stage: "documents", source: "web" }, "7", now)).toBe(false);
    expect(matchesIdleFilter({ createdAt: ago(60), lastMovementAt: ago(40), stage: "approuve", source: "agence" }, "30", now)).toBe(false);
    expect(matchesIdleFilter({ createdAt: ago(60), stage: "nouveau", source: "compte" }, "30", now)).toBe(false);
  });

  it("adresse et vues favorites gardent ancienneté, sans mouvement, responsable, canal et action", () => {
    const state = { ...parseCandidateListUrl(""), ageFilter: "30_90" as const, idleFilter: "14" as const, assigneeFilter: "mine", channelFilter: "whatsapp" as const, actionFilter: "follow" as const };
    const url = serializeCandidateListUrl(state);
    expect(parseCandidateListUrl(url)).toMatchObject({ ageFilter: "30_90", idleFilter: "14", assigneeFilter: "mine", channelFilter: "whatsapp", actionFilter: "follow" });
    expect(parseCandidateListUrl("?age=x&idle=3&channel=tiktok&action=zz&assignee=<script>")).toMatchObject({ ageFilter: "all", idleFilter: "all", channelFilter: "tous", actionFilter: "all", assigneeFilter: "all" });
    expect(serializeCandidateListUrl(parseCandidateListUrl(""))).toBe("");
    const views = read("server/routers/adminSavedViews.ts");
    expect(views).toContain('ageFilter: z.enum(AGE_FILTERS).default("all")');
    expect(views).toContain('actionFilter: z.enum(["all", ...NEXT_ACTION_KEYS]).default("all")');
    const query = read("server/services/candidateListQuery.ts");
    expect(query).toContain("ageSql(def.createdAt");
    expect(query).toContain("def.lastMovement} <=");
  });
});

describe("rôles d'équipe", () => {
  it("compte sans rôle : accès inchangés ; matrice par défaut", () => {
    expect(roleHasPermission(null, "data.export")).toBe(true);
    expect(roleHasPermission("direction", "audit.read")).toBe(true);
    expect(roleHasPermission("conseiller", "payments.manage")).toBe(true);
    expect(roleHasPermission("conseiller", "profiles.approve")).toBe(false);
    expect(roleHasPermission("verificateur", "profiles.approve")).toBe(true);
    expect(roleHasPermission("verificateur", "payments.manage")).toBe(false);
    expect(ROLE_PERMISSIONS.conseiller).not.toContain("data.export");
  });

  it("protège les procédures sensibles et garde le rôle technique unique", () => {
    expect(PROCEDURE_PERMISSIONS["placementPortal.adminSubmitProfile"]).toBe("profiles.approve");
    expect(PROCEDURE_PERMISSIONS["adminPaymentLedger.voidPayment"]).toBe("payments.manage");
    expect(PROCEDURE_PERMISSIONS["adminCandidateManagement.exportCsv"]).toBe("data.export");
    const trpc = read("server/_core/trpc.ts");
    expect(trpc).toContain("publicProcedure = t.procedure.use(adminAuditMiddleware).use(adminTeamAccessMiddleware)");
    expect(trpc).toContain('action: "permission_denied"');
    expect(read("drizzle/schema.ts")).toContain('role: mysqlEnum("role", ["admin"])');
    const router = read("server/routers/adminTeamRoles.ts");
    expect(router).toContain("requireSuperAdminSession(input.sessionToken)");
    expect(router).toContain('action: "team_role_changed"');
    expect(read("server/routers/adminDossierExport.ts")).toContain('roleHasPermission(role, "data.export")');
  });

  it("le journal des accès n'inscrit une même consultation qu'une fois par fenêtre", () => {
    resetAccessLogWindowForTests();
    expect(shouldLogAccess("1:open:agency_3", 1000, 0)).toBe(true);
    expect(shouldLogAccess("1:open:agency_3", 1000, 500)).toBe(false);
    expect(shouldLogAccess("2:open:agency_3", 1000, 500)).toBe(true);
    expect(shouldLogAccess("1:open:agency_3", 1000, 1500)).toBe(true);
  });
});

describe("WhatsApp au changement d'étape", () => {
  const base = { notifyRequested: true, whatsappOptIn: null, twilioConfigured: true, phoneValid: true, now: new Date("2026-12-11T10:00:00Z") };
  it("écrit sauf refus, comme les rappels", () => {
    expect(decideStageWhatsApp(base)).toEqual({ send: true });
    expect(decideStageWhatsApp({ ...base, whatsappOptIn: 1 })).toEqual({ send: true });
    expect(decideStageWhatsApp({ ...base, whatsappOptIn: 0 })).toEqual({ send: false, reason: "refus_candidat" });
  });
  it("Twilio optionnel, numéro, heures de silence et doublon sous 24 h", () => {
    expect(decideStageWhatsApp({ ...base, twilioConfigured: false })).toEqual({ send: false, reason: "twilio_non_configure" });
    expect(decideStageWhatsApp({ ...base, phoneValid: false })).toEqual({ send: false, reason: "numero_invalide" });
    // 10:00 UTC = 11 h à Douala
    expect(decideStageWhatsApp({ ...base, quietFrom: 8, quietTo: 12 })).toEqual({ send: false, reason: "heures_de_silence" });
    expect(decideStageWhatsApp({ ...base, lastSentAt: new Date("2026-12-11T01:00:00Z") })).toEqual({ send: false, reason: "deja_envoye" });
    expect(decideStageWhatsApp({ ...base, lastSentAt: new Date("2026-12-09T01:00:00Z") })).toEqual({ send: true });
    expect(decideStageWhatsApp({ ...base, notifyRequested: false })).toEqual({ send: false, reason: "non_demande" });
    expect(inQuietHours(22, 7, 23)).toBe(true);
    expect(inQuietHours(22, 7, 12)).toBe(false);
  });
  it("branché sur l'avancement et la correction d'étape", () => {
    const admin = read("server/routers/admin.ts");
    expect(admin.match(/sendStageChangeWhatsApp\(db, \{/g)?.length).toBe(2);
    expect(admin).toContain("whatsappSkipLabel");
  });
});
