import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { buildAccessReminderMessage } from "../shared/candidateRelance";

const read = (path: string) => readFileSync(resolve(__dirname, "..", path), "utf8");

describe("accès jamais finalisés · rappel", () => {
  it("le rappel ne contient jamais de mot de passe, avec ou sans expiration", () => {
    for (const expired of [false, true]) {
      const message = buildAccessReminderMessage({ fullName: "Aïcha Bello", loginEmail: "aicha@mail.cm", url: "https://x.test/login", expired });
      expect(message).toContain("Bonjour Aïcha,");
      expect(message).toContain("aicha@mail.cm");
      expect(message).not.toMatch(/Mot de passe provisoire :/i);
      expect(message).toContain(expired ? "a expiré" : "pas encore finalisé");
    }
  });
});

describe("accès jamais finalisés · câblage", () => {
  it("le service est en lecture seule et ne touche pas au hash du mot de passe", () => {
    const service = read("server/services/unusedAgencyAccesses.ts");
    expect(service).not.toMatch(/\.(update|delete|insert)\(/);
    expect(service).not.toContain("passwordHash");
    expect(service).toContain("candidate_password_change:");
    expect(service).toContain("isNull(candidates.deletedAt)");
  });
  it("la procédure exige une session administrateur et l'écran réutilise la réinitialisation existante", () => {
    const router = read("server/routers/adminCandidateManagement.ts");
    const block = router.slice(router.indexOf("unusedAccesses: publicProcedure"), router.indexOf("duplicateGroups: publicProcedure"));
    expect(block).toContain("requireAdminSessionFromCookie");
    const panel = read("client/src/components/UnusedAccessesPanel.tsx");
    expect(panel).toContain("trpc.adminCandidateManagement.resetCandidatePassword.useMutation");
    expect(panel).toContain("window.confirm");
    expect(panel).toContain('data-testid="unused-accesses-dialog"');
    expect(read("client/src/pages/CandidatesManager.tsx")).toContain('data-testid="unused-accesses-open"');
  });
});
