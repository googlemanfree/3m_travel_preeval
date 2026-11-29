/** Archive ZIP sans compression (« stored »), sans dépendance : suffisant pour regrouper des PDF et des images déjà compressés. */

export type ZipEntry = { name: string; data: Uint8Array; date?: Date };

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i += 1) crc = CRC_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** Nom sûr dans une archive : pas de chemin absolu, de « .. », ni de caractère interdit ; deux noms identiques deviennent « nom (2).ext ». */
export function safeZipNames(names: string[]): string[] {
  const used = new Set<string>();
  return names.map((raw) => {
    const parts = raw.replace(/\\/g, "/").split("/").map((part) => part.replace(/[\u0000-\u001f<>:"|?*]/g, "_").trim()).filter((part) => part && part !== "." && part !== "..");
    let name = parts.join("/").slice(0, 200) || "fichier";
    if (used.has(name.toLowerCase())) {
      const dot = name.lastIndexOf(".");
      const stem = dot > name.lastIndexOf("/") + 1 ? name.slice(0, dot) : name;
      const ext = dot > name.lastIndexOf("/") + 1 ? name.slice(dot) : "";
      let index = 2;
      while (used.has(`${stem} (${index})${ext}`.toLowerCase())) index += 1;
      name = `${stem} (${index})${ext}`;
    }
    used.add(name.toLowerCase());
    return name;
  });
}

const dosDateTime = (date: Date) => {
  const year = Math.max(1980, date.getFullYear());
  return {
    time: (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2),
    date: ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate(),
  };
};

export function buildZip(entries: ZipEntry[]): Uint8Array {
  const encoder = new TextEncoder();
  const names = safeZipNames(entries.map((entry) => entry.name));
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  entries.forEach((entry, index) => {
    const name = encoder.encode(names[index]);
    const crc = crc32(entry.data);
    const stamp = dosDateTime(entry.date ?? new Date());
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true); local.setUint16(4, 20, true); local.setUint16(6, 0x0800, true); local.setUint16(8, 0, true);
    local.setUint16(10, stamp.time, true); local.setUint16(12, stamp.date, true); local.setUint32(14, crc, true);
    local.setUint32(18, entry.data.length, true); local.setUint32(22, entry.data.length, true); local.setUint16(26, name.length, true); local.setUint16(28, 0, true);
    chunks.push(new Uint8Array(local.buffer), name, entry.data);
    const head = new DataView(new ArrayBuffer(46));
    head.setUint32(0, 0x02014b50, true); head.setUint16(4, 20, true); head.setUint16(6, 20, true); head.setUint16(8, 0x0800, true); head.setUint16(10, 0, true);
    head.setUint16(12, stamp.time, true); head.setUint16(14, stamp.date, true); head.setUint32(16, crc, true);
    head.setUint32(20, entry.data.length, true); head.setUint32(24, entry.data.length, true); head.setUint16(28, name.length, true);
    head.setUint32(42, offset, true);
    central.push(new Uint8Array(head.buffer), name);
    offset += 30 + name.length + entry.data.length;
  });
  const centralSize = central.reduce((sum, part) => sum + part.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, entries.length, true); end.setUint16(10, entries.length, true);
  end.setUint32(12, centralSize, true); end.setUint32(16, offset, true);
  const all = [...chunks, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((sum, part) => sum + part.length, 0));
  let cursor = 0;
  for (const part of all) { out.set(part, cursor); cursor += part.length; }
  return out;
}
