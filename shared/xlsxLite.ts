/**
 * Lecture minimale d'un classeur Excel (.xlsx) sans dépendance : première feuille, valeurs en texte.
 * Un .xlsx est une archive ZIP ; `inflate` décompresse un flux « deflate brut » (DecompressionStream dans le navigateur, zlib dans les tests).
 */
export type Inflate = (data: Uint8Array) => Promise<Uint8Array>;

const u16 = (b: Uint8Array, o: number) => b[o] | (b[o + 1] << 8);
const u32 = (b: Uint8Array, o: number) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;

/** Fichiers de l'archive (nom → contenu décompressé), lus par le répertoire central. */
export async function unzipEntries(bytes: Uint8Array, inflate: Inflate, wanted: (name: string) => boolean): Promise<Map<string, Uint8Array>> {
  let end = bytes.length - 22;
  while (end >= 0 && u32(bytes, end) !== 0x06054b50) end -= 1;
  if (end < 0) throw new Error("Fichier Excel illisible (archive invalide).");
  const count = u16(bytes, end + 10);
  let pointer = u32(bytes, end + 16);
  const result = new Map<string, Uint8Array>();
  for (let i = 0; i < count; i += 1) {
    if (u32(bytes, pointer) !== 0x02014b50) throw new Error("Fichier Excel illisible (répertoire corrompu).");
    const method = u16(bytes, pointer + 10), compressed = u32(bytes, pointer + 20), nameLength = u16(bytes, pointer + 28), extraLength = u16(bytes, pointer + 30), commentLength = u16(bytes, pointer + 32), local = u32(bytes, pointer + 42);
    const name = new TextDecoder().decode(bytes.subarray(pointer + 46, pointer + 46 + nameLength));
    pointer += 46 + nameLength + extraLength + commentLength;
    if (!wanted(name)) continue;
    const dataStart = local + 30 + u16(bytes, local + 26) + u16(bytes, local + 28);
    const raw = bytes.subarray(dataStart, dataStart + compressed);
    result.set(name, method === 0 ? raw : method === 8 ? await inflate(raw) : (() => { throw new Error("Fichier Excel non pris en charge (compression)."); })());
  }
  return result;
}

const decodeXml = (value: string) => value.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code))).replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16))).replace(/&amp;/g, "&");
const textOf = (xml: string) => Array.from(xml.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)).map((m) => decodeXml(m[1])).join("");
const columnIndex = (ref: string) => ref.replace(/\d+/g, "").split("").reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;

export async function readXlsxTable(bytes: Uint8Array, inflate: Inflate): Promise<string[][]> {
  const files = await unzipEntries(bytes, inflate, (name) => name === "xl/sharedStrings.xml" || /^xl\/worksheets\/sheet\d+\.xml$/.test(name));
  const sheetName = Array.from(files.keys()).filter((name) => name.startsWith("xl/worksheets/")).sort((a, b) => a.localeCompare(b, "en", { numeric: true }))[0];
  if (!sheetName) throw new Error("Aucune feuille trouvée dans ce fichier Excel.");
  const shared = files.has("xl/sharedStrings.xml") ? Array.from(new TextDecoder().decode(files.get("xl/sharedStrings.xml")).matchAll(/<si[^>]*>([\s\S]*?)<\/si>/g)).map((m) => textOf(m[1])) : [];
  const sheet = new TextDecoder().decode(files.get(sheetName));
  const table: string[][] = [];
  for (const rowMatch of Array.from(sheet.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g))) {
    const row: string[] = [];
    for (const cell of Array.from(rowMatch[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g))) {
      const attrs = cell[1], inner = cell[2] ?? "";
      const ref = /\br="([A-Z]+\d+)"/.exec(attrs)?.[1];
      const type = /\bt="(\w+)"/.exec(attrs)?.[1];
      const raw = /<v>([\s\S]*?)<\/v>/.exec(inner)?.[1] ?? "";
      const value = type === "s" ? (shared[Number(raw)] ?? "") : type === "inlineStr" ? textOf(inner) : decodeXml(raw);
      row[ref ? columnIndex(ref) : row.length] = value.trim();
    }
    table.push(Array.from(row, (value) => value ?? ""));
  }
  return table.filter((row) => row.some((value) => value !== ""));
}

/** Inflate du navigateur (aucune bibliothèque) : DecompressionStream « deflate-raw ». */
export const browserInflate: Inflate = async (data) => {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
};
