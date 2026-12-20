import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Décembre 2026 : le WhatsApp Orange de Yaoundé passe de l'ancien numéro (fin 832)
 * au +237 694 292 843. Le fixe +237 620 996 045 (voix seule) ne change pas.
 * L'ancien numéro est assemblé ici pour que ce fichier ne se signale pas lui-même.
 */
const OLD_DIGITS = ["698", "104", "832"];
const OLD_PATTERN = new RegExp(
  `${OLD_DIGITS[0]}[ .-]?${OLD_DIGITS[1]}[ .-]?${OLD_DIGITS[2]}|6[ .-]?98[ .-]?10[ .-]?48[ .-]?32`,
);

function trackedTextFiles(): string[] {
  const out = execFileSync("git", ["ls-files", "-z"], { cwd: process.cwd(), encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  return out
    .split("\0")
    .filter(Boolean)
    .filter((file) => /\.(ts|tsx|js|mjs|cjs|json|md|html|txt|py|css)$/.test(file));
}

describe("nouveau numéro WhatsApp Yaoundé (+237 694 292 843)", () => {
  it("aucun fichier suivi ne contient l'ancien numéro, quelle que soit la graphie", () => {
    const offenders = trackedTextFiles().filter((file) => {
      try {
        return OLD_PATTERN.test(readFileSync(resolve(process.cwd(), file), "utf8"));
      } catch {
        return false;
      }
    });
    expect(offenders).toEqual([]);
  });

  it("les contacts partagés et le bouton flottant pointent vers wa.me/237694292843", () => {
    const contacts = readFileSync(resolve(process.cwd(), "client/src/lib/companyContacts.ts"), "utf8");
    expect(contacts).toContain('whatsappNumber: "237694292843"');
    expect(contacts).toContain('whatsappDisplay: "+237 694 292 843"');
    const widget = readFileSync(resolve(process.cwd(), "client/src/components/WhatsAppWidget.tsx"), "utf8");
    expect(widget).toContain('"237694292843"');
  });

  it("le fixe voix seule +237 620 996 045 reste affiché", () => {
    const contacts = readFileSync(resolve(process.cwd(), "client/src/lib/companyContacts.ts"), "utf8");
    expect(contacts).toMatch(/620 996 045/);
  });
});
