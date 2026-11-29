import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildZip, crc32, safeZipNames } from "../shared/zipStore";
import { explorerFolderOf, filterExplorerItems, normalizeExplorerItems, summarizeExplorerFolders } from "../shared/documentExplorer";

const store = new Map<string, string>();
vi.mock("./services/documentDrafts", () => ({
  readDraftSetting: async (_db: unknown, key: string) => store.get(key) ?? null,
  writeDraftSetting: async (_db: unknown, key: string, value: string) => { store.set(key, value); },
}));
import { accountScope, readDocumentFolders, setDocumentFolder } from "./services/documentFolders";

afterEach(() => store.clear());
const db = {} as never;

/** Relit une archive ZIP sans compression : sert à prouver que la nôtre est valide. */
function readZip(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const eocd = bytes.length - 22;
  expect(view.getUint32(eocd, true)).toBe(0x06054b50);
  const count = view.getUint16(eocd + 10, true);
  let cursor = view.getUint32(eocd + 16, true);
  const out: Array<{ name: string; data: Uint8Array; crcOk: boolean }> = [];
  for (let i = 0; i < count; i += 1) {
    expect(view.getUint32(cursor, true)).toBe(0x02014b50);
    const crc = view.getUint32(cursor + 16, true);
    const size = view.getUint32(cursor + 20, true);
    const nameLength = view.getUint16(cursor + 28, true);
    const localOffset = view.getUint32(cursor + 42, true);
    const name = new TextDecoder().decode(bytes.slice(cursor + 46, cursor + 46 + nameLength));
    const dataStart = localOffset + 30 + view.getUint16(localOffset + 26, true) + view.getUint16(localOffset + 28, true);
    const data = bytes.slice(dataStart, dataStart + size);
    out.push({ name, data, crcOk: crc32(data) === crc });
    cursor += 46 + nameLength;
  }
  return out;
}

describe("archive ZIP", () => {
  it("produit une archive valide (noms accentués, CRC, contenu intact)", () => {
    const zip = buildZip([
      { name: "Identité/passeport.pdf", data: new TextEncoder().encode("PDF-1") },
      { name: "Études/diplôme master.pdf", data: new Uint8Array([0, 1, 2, 255]) },
    ]);
    const files = readZip(zip);
    expect(files.map((file) => file.name)).toEqual(["Identité/passeport.pdf", "Études/diplôme master.pdf"]);
    expect(files.every((file) => file.crcOk)).toBe(true);
    expect(Array.from(files[1].data)).toEqual([0, 1, 2, 255]);
  });
  it("CRC32 de référence", () => { expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926); });
  it("noms sûrs : pas de « .. », pas de chemin absolu, doublons renumérotés", () => {
    expect(safeZipNames(["../../etc/passwd", "/abs/x.pdf", "a<b>.pdf", "cv.pdf", "CV.pdf", "cv.pdf"])).toEqual(["etc/passwd", "abs/x.pdf", "a_b_.pdf", "cv.pdf", "CV (2).pdf", "cv (3).pdf"]);
  });
  it("une archive vide reste valide", () => { expect(readZip(buildZip([]))).toEqual([]); });
});

describe("rangement manuel dans l'explorateur", () => {
  const rows = [{ explorerKey: "cf-1", fileName: "scan0001.jpg", fileType: "autre", status: "uploaded", uploadedAt: "2026-11-01" }, { explorerKey: "ad-4", documentName: "Diplôme", documentType: "diplome", verificationStatus: "verified", createdAt: "2026-11-02" }];
  const items = normalizeExplorerItems(rows);

  it("les clés des pièces sont celles fournies (partagées candidat ↔ admin)", () => { expect(items.map((item) => item.key)).toEqual(["cf-1", "ad-4"]); });

  it("un rangement manuel prime sur le rangement automatique et se retire", () => {
    expect(explorerFolderOf(items[0])).toBe("autres");
    expect(explorerFolderOf(items[0], { "cf-1": "identite" })).toBe("identite");
    expect(explorerFolderOf(items[0], { "cf-1": "dossier-inexistant" })).toBe("autres");
    expect(filterExplorerItems(items, { folder: "identite", status: "all", search: "", sort: "recent" }, { "cf-1": "identite" }).map((item) => item.key)).toEqual(["cf-1"]);
    expect(summarizeExplorerFolders(items, { "cf-1": "identite" }).find((folder) => folder.id === "identite")?.total).toBe(1);
  });

  it("enregistre, relit et retire un rangement, partagé par compte", async () => {
    const scope = accountScope(12);
    await setDocumentFolder(db, scope, "cf-1", "identite");
    expect(await readDocumentFolders(db, scope)).toEqual({ "cf-1": "identite" });
    expect(await readDocumentFolders(db, accountScope(13))).toEqual({});
    await setDocumentFolder(db, scope, "cf-1", null);
    expect(await readDocumentFolders(db, scope)).toEqual({});
  });

  it("refuse un dossier, une pièce ou une portée invalide", async () => {
    await expect(setDocumentFolder(db, "account_1", "cf-1", "nimportequoi")).rejects.toThrow("Dossier inconnu");
    await expect(setDocumentFolder(db, "account_1", "../x", "autres")).rejects.toThrow("Pièce inconnue");
    await expect(setDocumentFolder(db, "bad scope!", "cf-1", "autres")).rejects.toThrow("Dossier inconnu");
  });

  it("limite le nombre de rangements", async () => {
    const big: Record<string, string> = {};
    for (let i = 0; i < 500; i += 1) big[`cf-${i}`] = "autres";
    store.set("document_folders:account_9", JSON.stringify(big));
    await expect(setDocumentFolder(db, "account_9", "cf-new", "autres")).rejects.toThrow("Trop de pièces");
    await expect(setDocumentFolder(db, "account_9", "cf-3", "identite")).resolves.toBeTruthy();
  });
});

describe("branchement", () => {
  it("candidat : rangement, remplacement d'une pièce à corriger et archive", () => {
    const space = readFileSync("client/src/pages/EvaluationSpace.tsx", "utf8");
    expect(space).toMatch(/setMyDocumentFolder/);
    expect(space).toMatch(/onReplace=/);
    expect(space).toMatch(/zipName="mes-documents-3m"/);
    const candidateRouter = readFileSync("server/routers/candidate.ts", "utf8");
    expect(candidateRouter).toMatch(/setMyDocumentFolder: candidateProcedure/);
    expect(candidateRouter).toMatch(/accountScope\(ctx\.candidate\.id\)/);
  });
  it("admin : session obligatoire, journalisé, même clé que le candidat", () => {
    const router = readFileSync("server/routers/adminDocumentFolders.ts", "utf8");
    expect((router.match(/await requireValidAdminSession/g) ?? []).length).toBe(2);
    expect(router).toMatch(/document_folder_moved/);
    const view = readFileSync("client/src/components/Candidate360Workspace.tsx", "utf8");
    expect(view).toMatch(/explorerKeyForAdminDocument/);
    expect(view).toMatch(/adminDocumentFolders\.set/);
  });
});

describe("archive ZIP : récupération des fichiers par le serveur", () => {
  it("passe par l'adresse de téléchargement relayée (jamais la redirection vers le stockage, bloquée par CORS)", () => {
    const explorer = readFileSync("client/src/components/DocumentExplorer.tsx", "utf8");
    expect(explorer).toMatch(/fetch\(downloadHrefFor\(item\.url, item\.name\)/);
    expect(explorer).not.toMatch(/fetch\(item\.url as string/);
  });
});
