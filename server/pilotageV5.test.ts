import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { backupStatus, buildAdvisorWorkload, BACKUP_STALE_DAYS } from "../shared/advisorWorkload";
import { reviewBilan } from "../shared/bilanReview";
import { buildBilanCorrectionMessage, whatsappLink } from "../shared/candidateRelance";
import { findBilanNameMismatch } from "./services/bilanNameAudit";

const read = (path: string) => readFileSync(resolve(__dirname, "..", path), "utf8");
const now = new Date("2026-11-30T12:00:00Z");
const ago = (days: number) => new Date(now.getTime() - days * 86_400_000);

describe("charge de travail par conseiller", () => {
  const rows = [
    { source: "web", stage: "documents", assignedTo: "a@3m.test", lastMovementAt: ago(14) },
    { source: "agence", stage: "paiement", assignedTo: "A@3m.test ", lastMovementAt: ago(1) },
    { source: "web", stage: "traitement", assignedTo: "b@3m.test", lastMovementAt: ago(2) },
    { source: "web", stage: "nouveau", assignedTo: null, lastMovementAt: ago(10) },
    { source: "web", stage: "approuve", assignedTo: "a@3m.test", lastMovementAt: ago(90) },
    { source: "compte", stage: "nouveau", assignedTo: "a@3m.test", lastMovementAt: ago(30) },
    { source: "evaluation", stage: "nouveau", assignedTo: null, lastMovementAt: ago(30) },
  ];
  it("regroupe les dossiers ouverts non décidés par conseiller (casse et espaces ignorés) et compte les retards", () => {
    const result = buildAdvisorWorkload(rows, now);
    const a = result.find((row) => row.advisor === "a@3m.test")!;
    expect(a).toMatchObject({ total: 2, late: 1, avgDaysSinceMovement: 8 });
    expect(a.byStage).toEqual({ documents: 1, paiement: 1 });
    expect(result.find((row) => row.advisor === "b@3m.test")).toMatchObject({ total: 1, late: 0 });
  });
  it("exclut dossiers décidés, comptes sans dossier et évaluations ; « sans responsable » en dernier", () => {
    const result = buildAdvisorWorkload(rows, now);
    expect(result.reduce((sum, row) => sum + row.total, 0)).toBe(4);
    expect(result[result.length - 1].advisor).toBeNull();
    expect(result[result.length - 1]).toMatchObject({ total: 1, late: 1 });
  });
  it("les plus en retard passent d'abord", () => {
    expect(buildAdvisorWorkload(rows, now)[0].advisor).toBe("a@3m.test");
  });
});

describe("journal des sauvegardes", () => {
  it("jamais notée, trop ancienne, à jour", () => {
    expect(backupStatus([], now)).toEqual({ state: "none", lastAt: null, ageDays: null });
    expect(backupStatus([{ at: ago(BACKUP_STALE_DAYS + 3).toISOString(), by: "x", note: "" }], now)).toMatchObject({ state: "stale", ageDays: BACKUP_STALE_DAYS + 3 });
    expect(backupStatus([{ at: ago(30).toISOString(), by: "x", note: "" }, { at: ago(2).toISOString(), by: "y", note: "" }], now)).toMatchObject({ state: "ok", ageDays: 2 });
  });
});

describe("relecture étendue · adresse e-mail d'un autre client", () => {
  const html = (text: string) => `<p>${text}</p>`;
  it("signale une adresse qui n'est pas celle du candidat, mais admet la sienne et celles de l'agence", () => {
    const issues = reviewBilan(html("Contact : moussa.autre@gmail.com. Écrivez-nous : hello@3mtravelagency.com. Votre e-mail : awa@mail.cm."), { fullName: "Awa Ndiaye", email: "Awa@mail.cm" });
    expect(issues.find((issue) => issue.code === "foreign_email")?.message).toContain("moussa.autre@gmail.com");
    expect(issues.some((issue) => issue.message.includes("hello@3mtravelagency.com") || issue.message.includes("awa@mail.cm"))).toBe(false);
    expect(reviewBilan(html("Votre e-mail : awa@mail.cm."), { fullName: "Awa Ndiaye", email: "awa@mail.cm" }).some((issue) => issue.code === "foreign_email")).toBe(false);
  });
  it("ne bloque pas (avertissement) et ne s'active pas sans e-mail connu", () => {
    const text = "Bonjour Awa, voici votre bilan complet. Contact d'un tiers : x@y.com pour toute question.";
    expect(reviewBilan(html(text), { fullName: "Awa Ndiaye", email: "awa@mail.cm" }).find((issue) => issue.code === "foreign_email")?.level).toBe("warning");
    expect(reviewBilan(html(text), { fullName: "Awa Ndiaye" }).some((issue) => issue.code === "foreign_email")).toBe(false);
  });
});

describe("message de correction au client", () => {
  it("s'excuse, demande de ne pas conserver le document et ne nomme jamais l'autre client", () => {
    const message = buildBilanCorrectionMessage({ fullName: "Djizo djizo Laurette jenny" });
    expect(message).toContain("Bonjour Djizo,");
    expect(message).toMatch(/excuser/);
    expect(message).toMatch(/ne pas le conserver|de ne pas le conserver|ne pas conserver/);
    expect(message).not.toMatch(/TEMNANG|Clovis/i);
    expect(whatsappLink("+237 677 111 222", message)).toMatch(/^https:\/\/wa\.me\/237677111222\?text=/);
  });
  it("l'audit fournit le numéro du client pour le prévenir", () => {
    const draft = JSON.stringify({ adminDraft: { bilanHtml: "<p>CLIENT : Monsieur TEMNANG ISSA CLOVIS.<br>Votre profil est intéressant et complet pour ce projet de travail au Luxembourg depuis le Cameroun.</p>" } });
    expect(findBilanNameMismatch({ id: 9, fullName: "Djizo Laurette", dossierNumber: "COMPTE-1", whatsappNumber: "+237677111222", scoringDetails: draft })).toMatchObject({ phone: "+237677111222", strong: true });
  });
});

describe("centre de pilotage · câblage", () => {
  it("toutes les procédures sont réservées aux administrateurs ; seule l'inscription d'une sauvegarde écrit, et sans donnée de candidat", () => {
    const router = read("server/routers/adminCandidateManagement.ts");
    for (const name of ["todayCenter", "advisorWorkload", "dataHealth", "recordBackup"]) {
      const start = router.indexOf(`${name}: publicProcedure`);
      expect(start, name).toBeGreaterThan(0);
      expect(router.slice(start, start + 900), name).toContain("requireAdminSessionFromCookie");
    }
    const service = read("server/services/pilotageCenter.ts");
    expect(service.match(/writeDraftSetting\(/g)?.length).toBe(1);
    expect(service).not.toMatch(/\.(update|delete|insert)\(/);
  });
  it("le bouton de la liste ouvre le centre, avec ses trois onglets", () => {
    expect(read("client/src/pages/CandidatesManager.tsx")).toContain('data-testid="pilotage-open"');
    const dialog = read("client/src/components/PilotageCenterDialog.tsx");
    for (const id of ["pilotage-tab-today", "pilotage-tab-workload", "pilotage-tab-health", "pilotage-backup-record"]) expect(dialog).toContain(`data-testid="${id}"`);
  });
});
