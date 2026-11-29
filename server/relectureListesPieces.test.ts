import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { COUNTRY_GRIDS, getGridOverrides, gridLinesFor, setGridOverrides } from "../shared/countryDocumentGrids";
import { normalizeKey, translateString } from "../client/src/i18n/domTranslator";

const store = new Map<string, string>();
vi.mock("./services/documentDrafts", () => ({
  readDraftSetting: async (_db: unknown, key: string) => store.get(key) ?? null,
  writeDraftSetting: async (_db: unknown, key: string, value: string) => { store.set(key, value); },
}));

import { cleanGridLines, listGridEntries, publicGridOverrides, resetGridOverride, saveGridOverride } from "./services/countryGridOverrides";

afterEach(() => { setGridOverrides({}); store.clear(); });
const db = {} as never;

describe("relecture des listes de pièces par un conseiller", () => {
  it("sans réglage, rien ne change : « à confirmer avant dépôt »", () => {
    const lines = gridLinesFor("Allemagne", "Visa d'études");
    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) expect(line.comment).toMatch(/\(à confirmer avant dépôt\)\./);
  });

  it("une liste relue remplace « à confirmer » par « relu par l'agence le … »", async () => {
    await saveGridOverride(db, { sourceKey: "allemagne", kind: "etudes", reviewedBy: "conseiller@3m.test" });
    const country = gridLinesFor("Allemagne", "Visa d'études").filter((line) => /Sperrkonto|admission universitaire|Preuve de langue/.test(line.documentType));
    expect(country.length).toBeGreaterThan(0);
    for (const line of country) expect(line.comment).toMatch(/\(relu par l'agence le \d{2}\/\d{2}\/\d{4}\)\./);
    // les autres procédures du même pays ne sont pas touchées
    for (const line of gridLinesFor("Allemagne", "Travail").filter((item) => /Reconnaissance du diplôme/.test(item.documentType))) expect(line.comment).toMatch(/à confirmer avant dépôt/);
  });

  it("une liste modifiée remplace la liste d'origine pour ce pays et cette procédure", async () => {
    await saveGridOverride(db, { sourceKey: "japon", kind: "etudes", lines: [{ documentType: "Pièce maison", comment: "Ajoutée par un conseiller." }], reviewedBy: "a@b.c" });
    const lines = gridLinesFor("Japon", "Visa d'études");
    expect(lines.map((line) => line.documentType)).toEqual(["Pièce maison"]);
    await resetGridOverride(db, "japon", "etudes");
    expect(gridLinesFor("Japon", "Visa d'études").map((line) => line.documentType)).toContain("Certificat d'éligibilité (COE)");
  });

  it("refuse une liste inconnue et nettoie les lignes", async () => {
    await expect(saveGridOverride(db, { sourceKey: "atlantide", kind: "etudes", reviewedBy: "a@b.c" })).rejects.toThrow("Liste inconnue");
    expect(cleanGridLines([{ documentType: "  Passeport ", comment: " ok " }, { documentType: "", comment: "x" }, { documentType: "y", comment: "  " }])).toEqual([{ documentType: "Passeport", comment: "ok" }]);
  });

  it("liste toutes les listes modifiables avec leur état", async () => {
    const total = COUNTRY_GRIDS.reduce((sum, grid) => sum + Object.keys(grid.byKind).length, 0);
    expect(listGridEntries()).toHaveLength(total);
    await saveGridOverride(db, { sourceKey: "france", kind: "etudes", reviewedBy: "a@b.c", note: "ok" });
    const entry = listGridEntries(getGridOverrides()).find((item) => item.key === "france:etudes");
    expect(entry?.review?.reviewedBy).toBe("a@b.c");
    expect(entry?.customised).toBe(false);
    expect(listGridEntries().every((item) => item.country && item.kindLabel)).toBe(true);
  });

  it("la version publique ne contient pas le nom du conseiller", async () => {
    await saveGridOverride(db, { sourceKey: "france", kind: "etudes", reviewedBy: "secret@3m.test" });
    expect(JSON.stringify(publicGridOverrides(getGridOverrides()))).not.toContain("secret@3m.test");
  });

  it("la mention relue est traduite en anglais", () => {
    const dictionary = new Map<string, string>();
    expect(translateString("Source officielle : France-Visas (relu par l'agence le 29/11/2026).", dictionary)).toBe("Official source: France-Visas (reviewed by the agency on November 29, 2026).");
    expect(normalizeKey("a  b")).toBe("a b");
  });
});

describe("relecture : accès réservé et traçabilité", () => {
  const router = readFileSync("server/routers/adminCountryGrids.ts", "utf8");
  it("les écritures exigent une session administrateur et sont journalisées", () => {
    expect((router.match(/requireValidAdminSession/g) ?? []).length).toBeGreaterThanOrEqual(3);
    expect(router).toMatch(/country_grid_edited/);
    expect(router).toMatch(/country_grid_reset/);
    expect(router).not.toMatch(/reviewedBy: admin\.email[^\n]*publicOverrides/);
  });
  it("l'onglet et le chargement public sont branchés", () => {
    expect(readFileSync("client/src/pages/AdminDashboard.tsx", "utf8")).toMatch(/admin-tab-country-grids/);
    expect(readFileSync("client/src/pages/DocumentChecklistTool.tsx", "utf8")).toMatch(/loadPublicGridOverrides/);
    expect(readFileSync("server/_core/index.ts", "utf8")).toMatch(/startGridOverrideSync/);
  });
});
