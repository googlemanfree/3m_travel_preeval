import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildTransparencyReport, countLabel, currentQuarter, quarterRange, renderTransparencyText, type RawDecision } from "../shared/transparencyReport";

const decisions = (outcome: RawDecision["outcome"], count: number, delayDays: number | null = 20, refusalReason: string | null = null): RawDecision[] => Array.from({ length: count }, () => ({ outcome, delayDays, refusalReason }));

describe("rapport de transparence trimestriel", () => {
  it("calcule les bornes du trimestre, y compris le dernier de l'année", () => {
    expect(quarterRange(2026, 4)).toMatchObject({ from: "2026-10-01", to: "2027-01-01", label: "T4 2026" });
    expect(quarterRange(2026, 1)).toMatchObject({ from: "2026-01-01", to: "2026-04-01" });
    expect(currentQuarter(new Date("2026-12-01T10:00:00Z"))).toEqual({ year: 2026, quarter: 4 });
  });
  it("remplace tout effectif inférieur à 5 par « moins de 5 », sauf zéro", () => {
    expect(countLabel(0)).toBe("0");
    expect(countLabel(1)).toBe("moins de 5");
    expect(countLabel(4)).toBe("moins de 5");
    expect(countLabel(5)).toBe("5");
  });
  it("ne donne pas de moyenne sur moins de 5 décisions, mais en donne une au-delà", () => {
    const few = buildTransparencyReport({ accountsCreated: 120, dossiersOpened: 30, decisions: decisions("accepted", 3, 30) }, 2026, 4);
    expect(few.averageDelayDays).toMatch(/non communiqué/);
    expect(few.decisions.accepted).toBe("moins de 5");
    const many = buildTransparencyReport({ accountsCreated: 120, dossiersOpened: 30, decisions: [...decisions("accepted", 4, 30), ...decisions("refused", 2, 60)] }, 2026, 4);
    expect(many.averageDelayDays).toBe("40 jours (sur 6 décisions)");
  });
  it("regroupe les motifs de refus sans tenir compte de la casse, et cache les motifs rares dans « autres motifs »", () => {
    const raw = [...decisions("refused", 3, 10, "Fonds insuffisants"), ...decisions("refused", 3, 10, "  fonds   insuffisants "), ...decisions("refused", 2, 10, "Dossier incomplet"), ...decisions("refused", 1, 10, null)];
    const report = buildTransparencyReport({ accountsCreated: 0, dossiersOpened: 0, decisions: raw }, 2026, 4);
    expect(report.refusalReasons[0]).toEqual({ reason: "fonds insuffisants", count: "6" });
    expect(report.refusalReasons[1].reason).toMatch(/autres motifs/);
    expect(report.refusalReasons[1].count).toBe("moins de 5"); // 3 dossiers cachés : « moins de 5 »
    expect(report.refusalReasons.some((item) => item.reason === "dossier incomplet")).toBe(false);
  });
  it("le texte porte la mention de brouillon, ne contient aucun nom et rappelle l'indépendance des décisions", () => {
    const text = renderTransparencyText(buildTransparencyReport({ accountsCreated: 80, dossiersOpened: 12, decisions: [] }, 2026, 4));
    expect(text).toContain("BROUILLON — non publié");
    expect(text).toContain("aucun refus enregistré sur la période");
    expect(text).toMatch(/indépendantes de l'agence/);
    expect(text).toContain("Dossiers ouverts par l'agence : 12");
  });
  it("la procédure est réservée à l'administration et le panneau affiche le bandeau de brouillon, sans publication", () => {
    const router = readFileSync("server/routers/adminCandidateManagement.ts", "utf8");
    const start = router.indexOf("  transparencyReport: publicProcedure");
    expect(start).toBeGreaterThan(0);
    expect(router.slice(start, start + 700)).toContain("requireAdminSessionFromCookie");
    const service = readFileSync("server/services/transparencyReport.ts", "utf8");
    expect(service).not.toMatch(/fullName|email|\.insert\(|\.update\(|\.delete\(/); // aucun nom, aucune écriture
    const panel = readFileSync("client/src/components/TransparencyReportPanel.tsx", "utf8");
    expect(panel).toContain('data-testid="transparency-draft-banner"');
    expect(panel).not.toMatch(/publish|publier\(/i);
  });
});
