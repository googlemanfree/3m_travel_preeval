import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { addDays, buildAgenda, countByKind, groupByDay, type AgendaEvent } from "../shared/unifiedAgenda";

const event = (over: Partial<AgendaEvent>): AgendaEvent => ({ id: "x", kind: "stay", at: "2026-12-10", hasTime: false, title: "t", detail: "d", ...over });

describe("agenda unifié", () => {
  it("garde la fenêtre demandée (bornes incluses), retire les doublons et trie par date puis par heure", () => {
    const list = buildAgenda([
      event({ id: "a", at: "2026-12-12" }), event({ id: "b", at: "2026-12-10T14:30", kind: "appointment", hasTime: true }),
      event({ id: "b", at: "2026-12-10T14:30", kind: "appointment", hasTime: true }), // doublon
      event({ id: "c", at: "2026-12-09" }), // avant la fenêtre
      event({ id: "d", at: "2027-02-20" }), // après la fenêtre
      event({ id: "e", at: "2026-12-10T09:00", kind: "flight", hasTime: true }),
      event({ id: "f", at: "n'importe quoi" }),
    ], "2026-12-10", "2026-12-12");
    expect(list.map((item) => item.id)).toEqual(["e", "b", "a"]);
  });
  it("regroupe par jour et compte par type", () => {
    const list = [event({ id: "1", at: "2026-12-10" }), event({ id: "2", at: "2026-12-10T08:00", kind: "flight", hasTime: true }), event({ id: "3", at: "2026-12-11", kind: "passport" })];
    expect(groupByDay(list).map((group) => [group.day, group.events.length])).toEqual([["2026-12-10", 2], ["2026-12-11", 1]]);
    expect(countByKind(list)).toEqual({ stay: 1, flight: 1, appointment: 0, passport: 1 });
  });
  it("ajoute des jours sans décalage de fuseau, y compris au changement de mois et d'année", () => {
    expect(addDays("2026-12-01", 60)).toBe("2027-01-30");
    expect(addDays("2026-02-27", 2)).toBe("2026-03-01");
  });
  it("la procédure est réservée à l'administration, en lecture seule, et l'onglet existe", () => {
    const router = readFileSync("server/routers/adminCandidateManagement.ts", "utf8");
    const start = router.indexOf("  unifiedAgenda: publicProcedure");
    expect(start).toBeGreaterThan(0);
    expect(router.slice(start, start + 800)).toContain("requireAdminSessionFromCookie");
    const service = readFileSync("server/services/unifiedAgenda.ts", "utf8");
    expect(service).not.toMatch(/\.insert\(|\.update\(|\.delete\(|sendEmail|sendWhatsApp/);
    expect(service).toContain("readFlightTestIds");
    expect(readFileSync("client/src/components/PilotageCenterDialog.tsx", "utf8")).toContain('data-testid="pilotage-tab-agenda"');
  });
});
