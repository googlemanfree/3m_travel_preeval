import { afterEach, describe, expect, it, vi } from "vitest";
import { ensureCvthequeContractTypesColumn, resetCvthequeSchemaGuardForTests } from "./services/cvthequeSchemaGuard";

const sqlText = (query: any): string => (query?.queryChunks ?? []).map((chunk: any) => chunk?.value?.join?.("") ?? "").join("");
const fakeDb = (present: boolean, failAlter?: Error) => {
  const statements: string[] = [];
  const execute = vi.fn(async (query: any) => {
    const text = sqlText(query);
    statements.push(text);
    if (text.startsWith("SELECT")) return [[{ n: present ? 1 : 0 }], []];
    if (failAlter) throw failAlter;
    return [{ affectedRows: 0 }, []];
  });
  return { db: { execute } as any, statements };
};

afterEach(() => resetCvthequeSchemaGuardForTests());

describe("garde de la colonne contract_types (migration 0100)", () => {
  it("ajoute la colonne une seule fois quand elle manque", async () => {
    const { db, statements } = fakeDb(false);
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await ensureCvthequeContractTypesColumn(db);
    await ensureCvthequeContractTypesColumn(db);
    expect(statements).toHaveLength(2);
    expect(statements[1]).toBe("ALTER TABLE cvtheque_profiles ADD COLUMN contract_types TEXT NULL");
  });

  it("ne modifie rien quand la colonne existe déjà", async () => {
    const { db, statements } = fakeDb(true);
    await ensureCvthequeContractTypesColumn(db);
    expect(statements).toHaveLength(1);
  });

  it("une colonne ajoutée entre-temps par un autre processus n'est pas une erreur, et un échec ne bloque jamais", async () => {
    const duplicate = Object.assign(new Error("Duplicate column"), { errno: 1060 });
    const first = fakeDb(false, duplicate);
    await expect(ensureCvthequeContractTypesColumn(first.db)).resolves.toBeUndefined();
    resetCvthequeSchemaGuardForTests();
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const denied = fakeDb(false, new Error("access denied"));
    await expect(ensureCvthequeContractTypesColumn(denied.db)).resolves.toBeUndefined();
    expect(errorSpy).toHaveBeenCalled();
  });
});
