import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { formatInterviewDate } from "./routers/recruitment";

const root = resolve(import.meta.dirname, "..");
const read = (path: string) => readFileSync(resolve(root, path), "utf8").replace(/\r\n/g, "\n");
const relay = read("server/services/recruitmentRelay.ts");
const recruitment = read("server/routers/recruitment.ts");
const portal = read("server/routers/placementPortal.ts");

describe("Mise en relation : les signaux arrivent là où on les voit", () => {
  it("chaque notification « admin » de la mise en relation sonne aussi la cloche et écrit à l'équipe 3M", () => {
    const notify = recruitment.slice(recruitment.indexOf("async function notify("), recruitment.indexOf("async function logEvent("));
    expect(notify).toContain('data.recipientKind === "admin"');
    expect(notify).toContain("relayToAdmin(db,");
    expect(relay).toContain("db.insert(adminNotifications)");
    expect(relay).toContain('RECRUITMENT_TEAM_EMAIL = "hello@3mtravelagency.com"');
  });

  it("chaque notification « candidat » arrive aussi dans « Mes notifications » et par e-mail", () => {
    const notify = recruitment.slice(recruitment.indexOf("async function notify("), recruitment.indexOf("async function logEvent("));
    expect(notify).toContain('data.recipientKind === "candidate" && data.candidateId');
    expect(notify).toContain("relayToCandidate(db,");
    expect(relay).toContain("db.insert(clientNotifications)");
    expect(relay).toContain('actionUrl: "/mon-espace"');
  });

  it("le candidat est prévenu quand son entretien est programmé, avec la date à l'heure du Cameroun", () => {
    expect(recruitment).toContain('kind: "candidate_interview_scheduled"');
    expect(formatInterviewDate("2027-01-15T09:30:00.000Z")).toMatch(/15 janvier 2027/);
    expect(formatInterviewDate("2027-01-15T09:30:00.000Z")).toMatch(/10 h 30/);
    expect(formatInterviewDate("pas une date")).toBe("");
  });

  it("le retour d'un recruteur sur une fiche transmise par 3M prévient l'équipe, jamais le candidat directement", () => {
    const decision = portal.slice(portal.indexOf("employerRecordDecision:"), portal.indexOf("adminAdvancePostSelection:"));
    expect(decision).toContain("relayToAdmin(db,");
    expect(decision).toContain("avant toute communication au candidat");
    expect(decision).not.toContain("relayToCandidate");
    expect(decision).not.toContain("clientNotifications");
  });

  it("les relais ne transmettent jamais de coordonnée du candidat à l'équipe ni d'échec bloquant", () => {
    const adminPart = relay.slice(relay.indexOf("export async function relayToAdmin"), relay.indexOf("export async function relayToCandidate"));
    expect(adminPart).not.toMatch(/candidates\.|fullName|phone/);
    // chaque écriture et chaque envoi est protégé : une panne d'e-mail ne bloque jamais l'employeur ou l'administration
    expect((relay.match(/try \{/g) ?? []).length).toBeGreaterThanOrEqual(4);
    expect((relay.match(/logger\.error\(/g) ?? []).length).toBeGreaterThanOrEqual(4);
  });

  it("l'e-mail au candidat rappelle que ses coordonnées restent chez 3M et qu'il n'y a pas de promesse d'embauche", () => {
    expect(relay).toContain("Vos coordonnées ne sont pas communiquées au recruteur : toute réponse passe par 3M.");
    expect(relay).toContain("ne vaut pas promesse d'embauche");
  });
});
