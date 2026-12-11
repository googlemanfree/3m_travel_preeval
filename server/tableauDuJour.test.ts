import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { buildDailyWorkboard, inWorkboardScope, type WorkboardDossierInput } from "../shared/dailyWorkboard";

const now = new Date("2026-12-11T09:00:00Z");
const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000);
const dossier = (patch: Partial<WorkboardDossierInput>): WorkboardDossierInput => ({
  ref: "online_1", reference: "3M-0001", fullName: "Awa N.", source: "web", stage: "documents", statusLabel: "Documents attendus",
  destination: "Canada", visaType: "Canada RP", assignedTo: "conseil@3m.test", lastMovementAt: daysAgo(1), createdAt: daysAgo(30), nextActionLabel: "Suivre le dossier (pièces, étapes)", ...patch,
});

describe("tableau du jour : dossiers à traiter aujourd'hui par pays et procédure", () => {
  it("ne garde que les dossiers bloqués, en retard, à échéance ou nouveaux sans responsable", () => {
    const board = buildDailyWorkboard({
      now,
      dossiers: [
        dossier({ ref: "online_1" }), // dans les délais : absent
        dossier({ ref: "online_2", fullName: "Bao K.", lastMovementAt: daysAgo(15) }), // documents : 10 j → en retard
        dossier({ ref: "agency_3", fullName: "Céline M.", source: "agence", stage: "nouveau", assignedTo: null, lastMovementAt: daysAgo(0) }), // sans responsable
        dossier({ ref: "online_4", fullName: "Dédé T.", stage: "approuve", lastMovementAt: daysAgo(90) }), // décidé : absent
        dossier({ ref: "account_5", source: "compte", stage: "nouveau", assignedTo: null }), // compte sans dossier : absent
      ],
      blocks: [],
    });
    const refs = board.groups.flatMap((group) => group.items.map((item) => item.ref)).sort();
    expect(refs).toEqual(["agency_3", "online_2"]);
    expect(board.totals).toMatchObject({ items: 2, late: 1, unassigned: 1, blocked: 0 });
  });

  it("met les dossiers bloqués en tête, dans le groupe comme entre les groupes", () => {
    const board = buildDailyWorkboard({
      now,
      dossiers: [
        dossier({ ref: "online_1", fullName: "Retard Canada", lastMovementAt: daysAgo(20) }),
        dossier({ ref: "online_2", fullName: "Bloqué Canada", lastMovementAt: daysAgo(3) }),
        dossier({ ref: "online_3", fullName: "Retard France", destination: "France", visaType: "Permis de travail", lastMovementAt: daysAgo(40) }),
        dossier({ ref: "online_4", fullName: "Bloqué Luxembourg", destination: "Luxembourg", visaType: "Permis de travail", lastMovementAt: daysAgo(2) }),
      ],
      blocks: [
        { ref: "online_2", kind: "missing_documents", idleDays: 9, missingDocuments: ["Passeport"] },
        { ref: "online_4", kind: "missing_documents", idleDays: 12, missingDocuments: [] },
      ],
    });
    expect(board.groups.map((group) => `${group.countryLabel}|${group.procedureKind}`)).toEqual(["Canada|residence", "Luxembourg|travail", "France|travail"]);
    const canada = board.groups[0];
    expect(canada.items.map((item) => item.fullName)).toEqual(["Bloqué Canada", "Retard Canada"]);
    expect(canada.items[0].reasons[0]).toBe("blocked");
    expect(canada.items[0].detail).toContain("Pièces manquantes depuis 9 j");
    expect(canada.items[0].missingDocuments).toEqual(["Passeport"]);
    expect(canada.counts).toMatchObject({ blocked: 1, late: 1 });
  });

  it("regroupe un même pays quelle que soit la casse, comme le classement de la liste", () => {
    const board = buildDailyWorkboard({
      now,
      dossiers: [dossier({ ref: "online_1", destination: "canada", lastMovementAt: daysAgo(20) }), dossier({ ref: "online_2", destination: "CANADA", visaType: "Entrée Express", lastMovementAt: daysAgo(20) })],
      blocks: [],
    });
    expect(board.groups).toHaveLength(1);
    expect(board.groups[0].items).toHaveLength(2);
  });

  it("filtre par portée : mes dossiers, sans responsable, toute l'équipe", () => {
    const dossiers = [
      dossier({ ref: "online_1", assignedTo: "moi@3m.test", lastMovementAt: daysAgo(20) }),
      dossier({ ref: "online_2", assignedTo: "autre@3m.test", lastMovementAt: daysAgo(20) }),
      dossier({ ref: "online_3", assignedTo: null, stage: "nouveau", lastMovementAt: daysAgo(0) }),
    ];
    const refsOf = (scope: "mine" | "all" | "none") => buildDailyWorkboard({ now, dossiers, blocks: [], scope, me: "MOI@3m.test" }).groups.flatMap((group) => group.items.map((item) => item.ref)).sort();
    expect(refsOf("mine")).toEqual(["online_1"]);
    expect(refsOf("none")).toEqual(["online_3"]);
    expect(refsOf("all")).toEqual(["online_1", "online_2", "online_3"]);
    expect(inWorkboardScope("x@3m.test", "mine", "")).toBe(false);
  });

  it("montre une candidature études en attente de l'université, même hors de la liste des dossiers", () => {
    const board = buildDailyWorkboard({
      now, dossiers: [],
      blocks: [{ ref: "account_7", kind: "university_pending", idleDays: 15, missingDocuments: [], fullName: "Esther O.", reference: "Candidature études n° 4", statusLabel: "Déposée auprès de l'établissement", institutionName: "Université Laval" }],
    });
    expect(board.groups[0]).toMatchObject({ procedureKind: "etudes" });
    expect(board.groups[0].items[0]).toMatchObject({ fullName: "Esther O.", reasons: ["blocked"] });
    expect(board.groups[0].items[0].detail).toContain("Université Laval");
  });

  it("est branché dans la liste des candidats, au-dessus des alertes de relance, avec le lien vers la fiche 360", () => {
    const page = readFileSync("client/src/pages/CandidatesManager.tsx", "utf8");
    expect(page.indexOf("<DailyWorkboardPanel />")).toBeGreaterThan(0);
    expect(page.indexOf("<DailyWorkboardPanel />")).toBeLessThan(page.indexOf("<FollowUpAlertsPanel />"));
    const panel = readFileSync("client/src/components/DailyWorkboardPanel.tsx", "utf8");
    expect(panel).toContain("Tableau du jour");
    expect(panel).toContain("/admin?open=");
    expect(panel).toContain("Charge par conseiller");
    expect(readFileSync("server/routers.ts", "utf8")).toContain("dailyWorkboard: dailyWorkboardRouter");
  });
});
