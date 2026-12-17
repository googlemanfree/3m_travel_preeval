import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Série 27 : publication des applications. Le workflow, le guide et la configuration Gradle/Xcode doivent rester d'accord,
 * et aucune clé de signature ne doit jamais entrer dans le dépôt.
 */
const read = (path: string) => readFileSync(path, "utf8");
const workflow = read(".github/workflows/mobile-release.yml");
const guide = read("mobile/PUBLICATION.md");
const gradle = read("mobile/android/app/build.gradle");
const pbxproj = read("mobile/ios/App/App.xcodeproj/project.pbxproj");

const SECRETS = [
  "ANDROID_KEYSTORE_BASE64", "ANDROID_KEYSTORE_PASSWORD", "ANDROID_KEY_ALIAS", "ANDROID_KEY_PASSWORD", "GOOGLE_SERVICES_JSON_BASE64",
  "APPLE_API_KEY_P8", "APPLE_API_KEY_ID", "APPLE_API_ISSUER_ID", "APPLE_TEAM_ID",
];

describe("publication mobile", () => {
  it("le workflow est lancé à la main uniquement et ne donne aucun droit d'écriture", () => {
    expect(workflow).toMatch(/on:\s+workflow_dispatch:/);
    expect(workflow).not.toMatch(/\n\s+(push|pull_request|schedule):/);
    expect(workflow).toMatch(/permissions:\s+contents: read/);
  });

  it.each(SECRETS)("le secret %s est utilisé par le workflow et expliqué dans le guide", (name) => {
    expect(workflow).toContain(`secrets.${name}`);
    expect(guide).toContain(`\`${name}\``);
  });

  it("n'écrit aucune valeur de secret en clair dans le workflow", () => {
    for (const line of workflow.split("\n")) {
      if (/(PASSWORD|KEY_P8|KEYSTORE|GOOGLE_SERVICES|KEY_ID|ISSUER_ID|TEAM_ID)\s*[:=]/.test(line)) {
        expect(line).toMatch(/\$\{\{ secrets\.|\$[A-Z_{]|"\$|\$RUNNER_TEMP/);
      }
    }
  });

  it("Gradle lit la signature et la version dans l'environnement, sans valeur écrite", () => {
    for (const variable of ["ANDROID_KEYSTORE_PATH", "ANDROID_KEYSTORE_PASSWORD", "ANDROID_KEY_ALIAS", "ANDROID_KEY_PASSWORD", "VERSION_CODE", "VERSION_NAME"]) {
      expect(gradle).toContain(`System.getenv("${variable}")`);
      expect(workflow).toContain(variable);
    }
    expect(gradle).toContain('versionCode Integer.parseInt(System.getenv("VERSION_CODE") ?: "1")');
    expect(gradle).not.toMatch(/storePassword\s+["'][^"']+["']/);
  });

  it("iOS : titre d'équipe et versions passés à Xcode, envoi direct vers App Store Connect, clé effacée ensuite", () => {
    expect(workflow).toContain("-allowProvisioningUpdates");
    expect(workflow).toContain("DEVELOPMENT_TEAM=");
    expect(workflow).toContain("MARKETING_VERSION=");
    expect(workflow).toContain("CURRENT_PROJECT_VERSION=");
    expect(workflow).toContain("<key>destination</key><string>upload</string>");
    expect(workflow).toMatch(/if: always\(\)\s+run: rm -rf "\$RUNNER_TEMP\/keys"/);
  });

  it("iOS : droit aux notifications déclaré dans les deux configurations du projet", () => {
    expect(pbxproj.match(/CODE_SIGN_ENTITLEMENTS = App\/App\.entitlements;/g)?.length).toBe(2);
    expect(read("mobile/ios/App/App/App.entitlements")).toContain("<key>aps-environment</key>");
  });

  it("aucune clé, certificat ou binaire signé n'est suivi par git", () => {
    const tracked = execFileSync("git", ["ls-files", "mobile", ".github"], { encoding: "utf8" }).split("\n");
    const forbidden = tracked.filter((file) => /\.(jks|keystore|p8|p12|mobileprovision|apk|aab|ipa)$/i.test(file) || /google-services\.json$|GoogleService-Info\.plist$/.test(file));
    expect(forbidden).toEqual([]);
  });

  it("le guide explique le test fermé des comptes personnels (12 testeurs, 14 jours consécutifs)", () => {
    expect(guide).toContain("1.5 Compte personnel");
    expect(guide).toContain("au moins 12 testeurs");
    expect(guide).toContain("14 jours");
    expect(guide).toContain("Devenir testeur");
  });

  it("le guide donne la commande de création de clé, l'adresse de suppression de compte et la suite à donner", () => {
    expect(guide).toContain("keytool -genkeypair");
    expect(guide).toContain("https://www.3mtravelagency.com/supprimer-mon-compte");
    expect(guide).toContain("shared/mobileApp.ts");
    expect(guide).toMatch(/jamais une clé ou un mot de passe/i);
  });
});
