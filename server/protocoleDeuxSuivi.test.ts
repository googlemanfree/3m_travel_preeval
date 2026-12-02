import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PROTOCOL_TWO_RECENT_DAYS, PROTOCOL_TWO_WAITING_DAYS, buildProtocolTwoReminderMessage, classifyProtocolTwo, daysSince, type ProtocolTwoRow } from "../shared/protocolTwoFollowUps";

const row = (over: Partial<ProtocolTwoRow>): ProtocolTwoRow => ({ ref: "agency_1", fullName: "Client Exemple", phone: "+237600000000", employer: "Société Exemple", position: "Soudeur", readyAt: "2026-11-20T09:00:00Z", signedAt: null, ...over });

describe("suivi du second protocole d'accord (N°02)", () => {
  const now = new Date("2026-12-10T09:00:00Z");
  it("relance les propositions sans signature depuis 7 jours, la plus ancienne d'abord, jamais les signées ni les récentes", () => {
    expect(PROTOCOL_TWO_WAITING_DAYS).toBe(7);
    const { waiting } = classifyProtocolTwo([
      row({ ref: "a", readyAt: "2026-12-05T09:00:00Z" }), // 5 jours : trop tôt
      row({ ref: "b", readyAt: "2026-12-03T09:00:00Z" }), // 7 jours pile
      row({ ref: "c", readyAt: "2026-11-20T09:00:00Z" }), // 20 jours
      row({ ref: "d", readyAt: "2026-11-01T09:00:00Z", signedAt: "2026-11-05T09:00:00Z" }), // signé : pas de relance
      row({ ref: "e", readyAt: "illisible" }),
    ], now);
    expect(waiting.map((item) => item.ref)).toEqual(["c", "b"]);
  });
  it("annonce les signatures des 14 derniers jours, la plus récente d'abord", () => {
    expect(PROTOCOL_TWO_RECENT_DAYS).toBe(14);
    const { recentlySigned } = classifyProtocolTwo([
      row({ ref: "a", signedAt: "2026-12-09T10:00:00Z" }),
      row({ ref: "b", signedAt: "2026-12-01T10:00:00Z" }),
      row({ ref: "c", signedAt: "2026-11-20T10:00:00Z" }), // 20 jours : trop ancien
      row({ ref: "d", signedAt: null }),
    ], now);
    expect(recentlySigned.map((item) => item.ref)).toEqual(["a", "b"]);
  });
  it("compte les jours écoulés", () => {
    expect(daysSince("2026-12-01T09:00:00Z", now)).toBe(9);
    expect(daysSince("2027-01-01T00:00:00Z", now)).toBe(0);
  });
  it("le message de rappel est factuel : lien, employeur, poste ; aucune promesse", () => {
    const message = buildProtocolTwoReminderMessage({ fullName: "Awa Exemple", employer: "Société Exemple", position: "Soudeur", url: "https://www.3mtravelagency.com/mon-espace" });
    expect(message).toContain("Bonjour Awa,");
    expect(message).toContain("« Soudeur » chez « Société Exemple »");
    expect(message).toContain("https://www.3mtravelagency.com/mon-espace");
    expect(message).not.toMatch(/garanti|assuré|vous obtiendrez|sera accordé/i);
    expect(message).toMatch(/décisions finales restent celles des autorités/);
  });
  it("les deux sections sont dans le pilotage, lecture seule, avec rappel par WhatsApp manuel", () => {
    const center = readFileSync("server/services/pilotageCenter.ts", "utf8");
    expect(center).toContain('key: "protocol2_signed"');
    expect(center).toContain('key: "protocol2_waiting"');
    const service = readFileSync("server/services/protocolTwoFollowUps.ts", "utf8");
    expect(service).not.toMatch(/\.insert\(|\.update\(|\.delete\(|sendEmail|sendWhatsApp/);
    expect(readFileSync("client/src/components/PilotageCenterDialog.tsx", "utf8")).toContain('sectionKey === "protocol2_waiting"');
  });
});
