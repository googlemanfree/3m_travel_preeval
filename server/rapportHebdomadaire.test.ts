import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { isReportWindow, isoWeekKey, renderWeeklyReportHtml, renderWeeklyReportText, type WeeklyReport } from "../shared/weeklyReport";

const report: WeeklyReport = {
  generatedAt: "2026-11-30T05:30:00Z", periodDays: 7,
  registrations: { total: 24, previous: 20, activated: 15, opened: 3, signed: 2 },
  biggestLoss: { from: "Inscrits", to: "E-mail confirmé", lost: 9, percent: 38 },
  bySource: [{ label: "Facebook", registered: 14, activated: 8, opened: 2, openedRate: 14 }, { label: "Accès direct", registered: 10, activated: 7, opened: 1, openedRate: 10 }],
  email: { sent: 120, failed: 6, failureRate: 5, topReason: "Mailbox full" },
  blocked: { incoherent: 2, overdueDeadlines: 1, stuck: [{ fullName: "Awa Ndiaye", dossierNumber: "3M-0042", stepLabel: "Dossier en préparation", daysInStep: 19 }] },
};

describe("rapport hebdomadaire de l'équipe", () => {
  it("numérote les semaines ISO (lundi–dimanche)", () => {
    expect(isoWeekKey(new Date("2026-11-30T05:00:00Z"))).toBe("2026-W49");
    expect(isoWeekKey(new Date("2026-12-06T23:00:00Z"))).toBe("2026-W49");
    expect(isoWeekKey(new Date("2026-12-07T00:30:00Z"))).toBe("2026-W50");
    expect(isoWeekKey(new Date("2027-01-01T10:00:00Z"))).toBe("2026-W53");
  });

  it("n'ouvre la fenêtre d'envoi que le lundi matin (heure de Douala)", () => {
    expect(isReportWindow(new Date("2026-11-30T05:30:00Z"))).toBe(true);
    expect(isReportWindow(new Date("2026-11-30T09:30:00Z"))).toBe(false);
    expect(isReportWindow(new Date("2026-11-29T06:00:00Z"))).toBe(false);
    expect(isReportWindow(new Date("2026-12-01T06:00:00Z"))).toBe(false);
  });

  it("le texte contient inscriptions, tendance, fuite, canaux, e-mails et dossiers bloqués", () => {
    const text = renderWeeklyReportText(report);
    expect(text).toContain("INSCRIPTIONS : 24 (+20 % (semaine précédente : 20))");
    expect(text).toContain("Plus gros point de fuite : Inscrits → E-mail confirmé (9 perdus, 38 %)");
    expect(text).toContain("Facebook : 14 inscrits, 8 activés, 2 dossiers ouverts (14 %)");
    expect(text).toContain("120 envoyés, 6 en échec (5 %) — cause principale : Mailbox full");
    expect(text).toContain("Awa Ndiaye (3M-0042) — Dossier en préparation depuis 19 j");
  });

  it("le HTML échappe les noms (aucune injection)", () => {
    const html = renderWeeklyReportHtml({ ...report, blocked: { ...report.blocked, stuck: [{ fullName: "<script>alert(1)</script>", dossierNumber: "x", stepLabel: "y", daysInStep: 20 }] } });
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
  });
});

describe("rapport hebdomadaire : sûreté", () => {
  const service = readFileSync("server/services/weeklyReport.ts", "utf8");
  it("ne part que si activé avec une adresse, une fois par semaine, marquée avant l'envoi", () => {
    expect(service).toMatch(/!settings\.enabled \|\| !settings\.emails\.length/);
    expect(service).toMatch(/lastSentWeek === week/);
    expect(service.indexOf("lastSentWeek: week")).toBeLessThan(service.indexOf("sendWeeklyReport(db, settings.emails"));
    expect(service).toMatch(/enabled: input\.enabled && emails\.length > 0/);
  });
  it("l'envoi d'essai ne va qu'à l'administrateur connecté, avec limite", () => {
    const router = readFileSync("server/routers/adminWeeklyReport.ts", "utf8");
    expect(router).toMatch(/sendWeeklyReport\(db, \[admin\.email\]\)/);
    expect(router).toMatch(/TOO_MANY_REQUESTS/);
    expect((router.match(/await requireValidAdminSession/g) ?? []).length).toBe(3);
  });
  it("un échec d'envoi d'essai garde un message lisible (pas INTERNAL_SERVER_ERROR, que le formateur masque)", () => {
    const router = readFileSync("server/routers/adminWeeklyReport.ts", "utf8");
    expect(router).toMatch(/SERVICE_UNAVAILABLE", message: "L'e-mail n'a pas pu être envoyé/);
  });
  it("la minuterie est démarrée avec les tâches automatiques et peut être coupée", () => {
    expect(readFileSync("server/_core/index.ts", "utf8")).toMatch(/startWeeklyReportAuto\(\)/);
    expect(service).toMatch(/WEEKLY_REPORT_AUTO/);
    expect(readFileSync("client/src/pages/AdminDashboard.tsx", "utf8")).toMatch(/<AdminWeeklyReport/);
  });
});
