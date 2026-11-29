import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { deflateRawSync, inflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { buildImportRows, IMPORT_TEMPLATE_CSV, mapHeaders, MAX_IMPORT_ROWS, normalizeImportDate, parseDelimited } from "../shared/dossierImport";
import { readXlsxTable } from "../shared/xlsxLite";

const read = (path: string) => readFileSync(resolve(__dirname, "..", path), "utf8");
const header = "Nom complet;E-mail;WhatsApp;Pays de destination;Procédure";

describe("import en masse · lecture du fichier", () => {
  it("détecte le séparateur (; , tabulation) et gère guillemets, virgules et retours à la ligne internes", () => {
    expect(parseDelimited("a;b;c\n1;2;3")).toEqual([["a", "b", "c"], ["1", "2", "3"]]);
    expect(parseDelimited("a,b,c\r\n1,2,3\r\n")).toEqual([["a", "b", "c"], ["1", "2", "3"]]);
    expect(parseDelimited("a\tb\n1\t2")).toEqual([["a", "b"], ["1", "2"]]);
    expect(parseDelimited('Nom;Note\n"Awa; N.";"ligne 1\nligne 2 ""citée"""')).toEqual([["Nom", "Note"], ["Awa; N.", 'ligne 1\nligne 2 "citée"']]);
    expect(parseDelimited("﻿a;b\n\n;\n1;2")).toEqual([["a", "b"], ["1", "2"]]);
  });
  it("reconnaît les en-têtes courants (accents, casse, synonymes) et ignore les autres colonnes", () => {
    expect(mapHeaders(["Nom et prénom", "Courriel", "Téléphone", "Destination", "Type de projet", "Commentaire", "PAIEMENT"])).toEqual(["fullName", "email", "whatsapp", "destinationCountry", "projectType", null, "initialPaymentStatus"]);
  });
  it("normalise les dates (jj/mm/aaaa, ISO, numéro de série Excel)", () => {
    expect(normalizeImportDate("28/11/2026")).toBe("2026-11-28");
    expect(normalizeImportDate("2026-11-28T10:00:00")).toBe("2026-11-28");
    expect(normalizeImportDate("46354")).toBe("2026-11-28");
    expect(normalizeImportDate("demain")).toBe("");
  });
  it("le modèle fourni est lui-même valide", () => {
    const { rows, missingColumns } = buildImportRows(parseDelimited(IMPORT_TEMPLATE_CSV));
    expect(missingColumns).toEqual([]);
    expect(rows).toHaveLength(1);
    expect(rows[0].errors).toEqual([]);
    expect(rows[0].resolved?.destination).toBe("Canada");
    expect(rows[0].values.initialPaymentStatus).toBe("pending");
    expect(rows[0].values.depositDate).toBe("2026-11-28");
  });
});

describe("import en masse · contrôle ligne par ligne", () => {
  const table = (...lines: string[]) => parseDelimited([header, ...lines].join("\n"));
  it("signale chaque erreur sur sa ligne sans bloquer les lignes valides", () => {
    const { rows } = buildImportRows(table("Awa Ndiaye;awa@mail.cm;+237655000000;Canada;Études", ";pas-un-mail;12;Atlantide;Travail", "Bo Li;bo@mail.cm;+237655000001;Canada;"));
    expect(rows.map((row) => row.errors.length > 0)).toEqual([false, true, true]);
    expect(rows[1].line).toBe(3);
    expect(rows[1].errors.join(" ")).toMatch(/Nom manquant.*E-mail invalide.*WhatsApp invalide.*non reconnu/s);
    expect(rows[2].errors).toEqual(["Procédure manquante."]);
  });
  it("écarte le doublon dans le fichier et le dossier déjà existant (même e-mail + même pays)", () => {
    const { rows } = buildImportRows(table("Awa N;awa@mail.cm;+237655000000;Canada;Études", "Awa N;AWA@mail.cm;+237655000000;canada;Études", "Cy D;cy@mail.cm;+237655000002;Canada;Études"), new Set(["cy@mail.cm|canada"]));
    expect(rows.map((row) => row.errors.join(""))).toEqual(["", expect.stringContaining("Doublon dans le fichier"), expect.stringContaining("existe déjà")]);
  });
  it("signale les colonnes obligatoires absentes et plafonne le nombre de lignes", () => {
    expect(buildImportRows(parseDelimited("Nom;Pays\nAwa;Canada")).missingColumns).toEqual(["email", "whatsapp", "projectType"]);
    const many = table(...Array.from({ length: MAX_IMPORT_ROWS + 5 }, (_, n) => `P${n} Nom;p${n}@mail.cm;+2376550000${String(n).padStart(2, "0")};Canada;Études`));
    const result = buildImportRows(many);
    expect(result.rows).toHaveLength(MAX_IMPORT_ROWS);
    expect(result.truncated).toBe(true);
  });
  it("un conseiller invalide ou une date illisible deviennent des avertissements, pas des erreurs", () => {
    const { rows } = buildImportRows(parseDelimited("Nom complet;E-mail;WhatsApp;Pays;Procédure;Conseiller;Date de dépôt\nAwa N;awa@mail.cm;+237655000000;Canada;Études;pas-un-mail;bientôt"));
    expect(rows[0].errors).toEqual([]);
    expect(rows[0].warnings).toHaveLength(2);
    expect(rows[0].values.assignedToAdmin).toBe("");
  });
});

/** Fabrique un vrai classeur .xlsx minimal (archive ZIP) pour tester la lecture Excel sans bibliothèque. */
function makeXlsx(files: Record<string, string>): Uint8Array {
  const parts: Buffer[] = [], central: Buffer[] = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const nameBuf = Buffer.from(name), data = Buffer.from(content), packed = deflateRawSync(data);
    const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(8, 8); local.writeUInt32LE(packed.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(nameBuf.length, 26);
    const dir = Buffer.alloc(46); dir.writeUInt32LE(0x02014b50, 0); dir.writeUInt16LE(20, 4); dir.writeUInt16LE(20, 6); dir.writeUInt16LE(8, 10); dir.writeUInt32LE(packed.length, 20); dir.writeUInt32LE(data.length, 24); dir.writeUInt16LE(nameBuf.length, 28); dir.writeUInt32LE(offset, 42);
    parts.push(local, nameBuf, packed); central.push(dir, nameBuf);
    offset += local.length + nameBuf.length + packed.length;
  }
  const centralBuf = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(files).length, 8); end.writeUInt16LE(Object.keys(files).length, 10); end.writeUInt32LE(centralBuf.length, 12); end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...parts, centralBuf, end]));
}
const inflate = async (data: Uint8Array) => new Uint8Array(inflateRawSync(data));

describe("import en masse · classeur Excel (.xlsx)", () => {
  const shared = '<sst><si><t>Nom complet</t></si><si><t>E-mail</t></si><si><t>WhatsApp</t></si><si><t>Pays</t></si><si><t>Procédure</t></si><si><t>Awa &amp; Fils</t></si><si><r><t>Ca</t></r><r><t>nada</t></r></si><si><t>Études</t></si></sst>';
  const sheet = '<worksheet><sheetData>'
    + '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c><c r="D1" t="s"><v>3</v></c><c r="E1" t="s"><v>4</v></c></row>'
    + '<row r="2"><c r="A2" t="s"><v>5</v></c><c r="B2" t="inlineStr"><is><t>awa@mail.cm</t></is></c><c r="C2"><v>237655000000</v></c><c r="D2" t="s"><v>6</v></c><c r="E2" t="s"><v>7</v></c></row>'
    + '<row r="3"><c r="A3" t="inlineStr"><is><t>Bo Li</t></is></c><c r="C3"><v>237655000001</v></c><c r="D3" t="inlineStr"><is><t>Canada</t></is></c></row>'
    + '</sheetData></worksheet>';
  it("lit la première feuille : chaînes partagées, texte en ligne, nombres, cellules vides et entités XML", async () => {
    const table = await readXlsxTable(makeXlsx({ "[Content_Types].xml": "<x/>", "xl/sharedStrings.xml": shared, "xl/worksheets/sheet1.xml": sheet }), inflate);
    expect(table[0]).toEqual(["Nom complet", "E-mail", "WhatsApp", "Pays", "Procédure"]);
    expect(table[1]).toEqual(["Awa & Fils", "awa@mail.cm", "237655000000", "Canada", "Études"]);
    expect(table[2]).toEqual(["Bo Li", "", "237655000001", "Canada"]);
    const { rows } = buildImportRows(table);
    expect(rows[0].errors).toEqual([]);
    expect(rows[1].errors).toContain("E-mail invalide.");
  });
  it("refuse proprement un fichier qui n'est pas un classeur", async () => {
    await expect(readXlsxTable(new Uint8Array([1, 2, 3, 4]), inflate)).rejects.toThrow(/illisible/);
    await expect(readXlsxTable(makeXlsx({ "a.txt": "x" }), inflate)).rejects.toThrow(/Aucune feuille/);
  });
});

describe("import en masse · câblage", () => {
  it("l'écran contrôle avant de créer, confirme, puis réutilise la procédure d'import à l'unité", () => {
    const dialog = read("client/src/components/DossierBulkImport.tsx");
    expect(dialog).toContain("trpc.admin.importAgencyDossier.useMutation");
    expect(dialog).toContain("window.confirm");
    expect(dialog).toContain('data-testid="bulk-import-preview"');
    expect(dialog).toContain("existingDossierKeys");
    expect(dialog).not.toMatch(/localStorage|sessionStorage\.setItem|\.csv.*password/);
    expect(read("client/src/pages/CandidatesManager.tsx")).toContain('data-testid="bulk-import-open"');
  });
  it("la détection des dossiers existants est en lecture seule et réservée à l'administrateur", () => {
    const router = read("server/routers/adminCandidateManagement.ts");
    const block = router.slice(router.indexOf("existingDossierKeys: publicProcedure"), router.indexOf("unusedAccesses: publicProcedure"));
    expect(block).toContain("requireValidAdminSession");
    expect(block).not.toMatch(/\.(update|delete|insert)\(/);
  });
});
