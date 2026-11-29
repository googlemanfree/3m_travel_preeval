import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { extractStorageKeys } from "../shared/storedFileUrl";

describe("liste des fichiers à copier (changement de stockage)", () => {
  it("extrait les clés d'un texte, d'une adresse seule et d'un JSON", () => {
    expect(extractStorageKeys("/manus-storage/cv/awa_1a2b3c4d.pdf")).toEqual(["cv/awa_1a2b3c4d.pdf"]);
    expect(extractStorageKeys('{"a":"/manus-storage/x/1.pdf","b":["/manus-storage/y/2 final.pdf","/manus-storage/x/1.pdf"]}')).toEqual(["x/1.pdf", "y/2"]);
    expect(extractStorageKeys("<a href='/manus-storage/z/3.png'>image</a>")).toEqual(["z/3.png"]);
  });
  it("ignore les clés suspectes et les textes sans fichier", () => {
    expect(extractStorageKeys("/manus-storage/../secret")).toEqual([]);
    expect(extractStorageKeys("/manus-storage//abs")).toEqual([]);
    expect(extractStorageKeys("https://exemple.com/autre.pdf")).toEqual([]);
    expect(extractStorageKeys(null)).toEqual([]);
  });
  it("le script ne copie rien sans --apply, ne lit que du côté Manus et saute les fichiers déjà copiés", () => {
    const script = readFileSync("scripts/copy-storage-to-s3.mts", "utf8");
    expect(script).toMatch(/if \(!apply\) \{ copied \+= 1; continue; \}/);
    expect(script).toMatch(/s3Exists\(key\)\) === true/);
    expect(script).not.toMatch(/method: "(DELETE|PUT|POST)"/);
    expect(script).not.toMatch(/\bDELETE FROM\b|\bUPDATE `|\bINSERT INTO\b|\bDROP\b/i);
  });
});
