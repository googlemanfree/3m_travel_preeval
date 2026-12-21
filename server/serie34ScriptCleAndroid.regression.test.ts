import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const read = (p: string) => readFileSync(resolve(__dirname, "..", p), "utf8");

describe("Série 34 : script de création de la clé Android", () => {
  const script = read("mobile/scripts/setup-android-signing.sh");

  it("pose exactement les 4 secrets attendus par le workflow de publication", () => {
    const release = read(".github/workflows/mobile-release.yml");
    for (const name of ["ANDROID_KEYSTORE_BASE64", "ANDROID_KEYSTORE_PASSWORD", "ANDROID_KEY_ALIAS", "ANDROID_KEY_PASSWORD"]) {
      expect(script).toContain(`gh secret set ${name}`);
      expect(release).toContain(`secrets.${name}`);
    }
  });

  it("ne montre jamais le mot de passe : variable d'environnement, jamais en argument ni à l'écran", () => {
    expect(script).toContain("-storepass:env KS_PASS");
    expect(script).toContain("-keypass:env KS_PASS");
    expect(script).not.toMatch(/-storepass\s+["$]/);
    expect(script).not.toMatch(/echo[^\n]*\$\{?KS_PASS/);
    // Le mot de passe n'est écrit que vers un secret GitHub (tube) ou le fichier privé : jamais vers l'écran.
    const lignes = script.split("\n").filter((l) => /printf[^\n]*\$KS_PASS/.test(l));
    expect(lignes.length).toBeGreaterThan(0);
    for (const l of lignes) expect(l).toMatch(/\|\s*gh secret set|>\s*"\$DOSSIER\/MOT-DE-PASSE\.txt"/);
  });

  it("protège la clé : droits privés, refus d'écraser, vérification d'ouverture", () => {
    expect(script).toContain("umask 077");
    expect(script).toContain("chmod 700");
    expect(script).toContain('[ -e "$FICHIER" ]');
    expect(script).toContain('keytool -list -keystore "$FICHIER"');
    expect(script).toContain("set -euo pipefail");
  });

  it("garde l'alias « upload » attendu par le guide et ne vise que le dépôt de l'agence", () => {
    expect(script).toContain('ALIAS="upload"');
    expect(script).toContain("googlemanfree/3m_travel_preeval");
  });

  it("la clé n'est jamais versionnée et le guide présente la voie rapide", () => {
    expect(read("mobile/.gitignore")).toMatch(/\*\.jks/);
    expect(read("mobile/PUBLICATION.md")).toContain("setup-android-signing.sh");
  });
});
