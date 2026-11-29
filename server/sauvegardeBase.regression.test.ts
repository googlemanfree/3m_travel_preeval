import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("sauvegarde de la base (scripts/backup-database.sh)", () => {
  const script = readFileSync("scripts/backup-database.sh", "utf8");
  it("est en lecture seule : aucune instruction d'écriture ni de suppression", () => {
    expect(script).not.toMatch(/\b(DROP|DELETE|TRUNCATE|UPDATE|INSERT|ALTER|CREATE)\b\s+(TABLE|DATABASE|FROM|INTO|`)/i);
    expect(script).toMatch(/--single-transaction/);
  });
  it("ne met jamais le mot de passe en argument ni à l'écran", () => {
    expect(script).toMatch(/--defaults-extra-file/);
    expect(script).toMatch(/chmod 600 "\$CNF"/);
    expect(script).not.toMatch(/-p"?\$DB_PASS|--password=/);
    expect(script).toMatch(/trap 'rm -f "\$CNF"' EXIT/);
  });
  it("produit le dump, son empreinte et le nombre de lignes par table", () => {
    expect(script).toMatch(/\.sql\.gz/);
    expect(script).toMatch(/sha256sum/);
    expect(script).toMatch(/\.comptes\.txt/);
  });
});
