import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { agencyDossiers, applications } from "../drizzle/schema";
import { resolveEvaluationApplication, resolveTargetApplication } from "./routers/unifiedRequests";

const read = (path: string) => readFileSync(resolve(__dirname, "..", path), "utf8");

/** Base factice : enregistre les tables lues et renvoie une ligne par table. Lire une table interdite fait échouer le test. */
function fakeDb(rows: Map<unknown, Record<string, unknown>[]>, forbidden: unknown[] = []) {
  const reads: unknown[] = [];
  const db = {
    select: () => ({
      from: (table: unknown) => {
        if (forbidden.includes(table)) throw new Error("table interdite lue");
        reads.push(table);
        const chain: any = { where: () => chain, orderBy: () => chain, limit: async () => rows.get(table) ?? [], then: (resolveFn: (value: unknown) => void) => resolveFn(rows.get(table) ?? []) };
        return chain;
      },
    }),
  };
  return { db: db as never, reads };
}

describe("bilan · le numéro désigne une table précise (plus de devinette)", () => {
  // Cas à risque : le dossier agence n° 12 (M. Clovis) et le dossier en ligne n° 12 (Mme Djizo) portent le même numéro.
  const djizo = { id: 12, fullName: "Djizo djizo Laurette jenny", email: "djizo@mail.cm", scoringDetails: "{}" };
  const clovis = { id: 40, fullName: "Temnang Issa Clovis", email: "clovis@mail.cm", scoringDetails: "{}" };
  const clovisAgency = { id: 12, email: "clovis@mail.cm", fullName: "Temnang Issa Clovis" };

  it("« application » lit UNIQUEMENT applications.id : le dossier agence de même numéro n'est jamais regardé", async () => {
    const { db, reads } = fakeDb(new Map<unknown, Record<string, unknown>[]>([[applications, [djizo]], [agencyDossiers, [clovisAgency]]]), [agencyDossiers]);
    const found = await resolveEvaluationApplication(db, 12, "application");
    expect(found).toMatchObject({ id: 12, fullName: "Djizo djizo Laurette jenny" });
    expect(reads).toEqual([applications]);
  });
  it("sans précision, la valeur par défaut est « application » (jamais « agence d'abord »)", async () => {
    const { db } = fakeDb(new Map<unknown, Record<string, unknown>[]>([[applications, [djizo]]]), [agencyDossiers]);
    expect(await resolveEvaluationApplication(db, 12)).toMatchObject({ id: 12 });
  });
  it("un numéro inconnu des dossiers en ligne ne retombe plus sur un dossier agence : introuvable", async () => {
    const { db } = fakeDb(new Map<unknown, Record<string, unknown>[]>([[applications, []]]), [agencyDossiers]);
    expect(await resolveEvaluationApplication(db, 999, "application")).toBeNull();
  });
  it("« agency » garde la résolution des dossiers agence (explicite, jamais par défaut)", async () => {
    const rows = new Map<unknown, Record<string, unknown>[]>([[agencyDossiers, [clovisAgency]], [applications, [clovis]]]);
    const { db, reads } = fakeDb(rows);
    const found = await resolveEvaluationApplication(db, 12, "agency");
    expect(reads[0]).toBe(agencyDossiers);
    expect(found).toMatchObject({ fullName: "Temnang Issa Clovis" });
  });
  it("si le dossier trouvé n'est pas celui que l'écran affichait, rien n'est fait (CONFLICT)", async () => {
    const { db } = fakeDb(new Map<unknown, Record<string, unknown>[]>([[applications, [djizo]]]));
    await expect(resolveTargetApplication(db, { sourceRecordId: 12, sourceKind: "application", expectedApplicationId: 40 })).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(resolveTargetApplication(db, { sourceRecordId: 12, sourceKind: "application", expectedApplicationId: 12 })).resolves.toMatchObject({ id: 12 });
    await expect(resolveTargetApplication(db, { sourceRecordId: 12 })).resolves.toMatchObject({ id: 12 });
  });
});

describe("bilan · câblage de bout en bout", () => {
  const router = read("server/routers/unifiedRequests.ts");
  it("toutes les lectures et écritures du bilan passent par la cible explicite", () => {
    expect(router).not.toContain("await resolveEvaluationApplication(db, input.sourceRecordId)");
    expect((router.match(/await resolveTargetApplication\(db, input\)/g) ?? []).length).toBe(9);
    expect(router).toContain("const evaluationDraftSchema = z.object({\n  ...evaluationTarget,");
    expect(router).toContain('resolveEvaluationApplication(db, agencyDossier.id, "agency")');
    expect(router).toContain('resolveEvaluationApplication(db, linkedAgencyDossier.id, "agency")');
  });
  it("l'éditeur dit la table et envoie le dossier affiché avec chaque écriture", () => {
    const editor = read("client/src/components/EvaluationDeliveryEditor.tsx");
    expect(editor).toContain('const sourceKind = sourceType === "agency" ? ("agency" as const) : ("application" as const);');
    expect(editor).toContain("expectedApplicationId: application.id");
    for (const call of ["validateDraft.mutateAsync({ sessionToken, ...target()", "sendNow.mutateAsync({ sessionToken, ...target()", "approve.mutateAsync({ sessionToken, ...target()"]) expect(editor).toContain(call);
    expect(editor).toContain("      ...target(),\n      destination:");
  });
});
