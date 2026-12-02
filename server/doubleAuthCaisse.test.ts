import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");

describe("rappel de double authentification sur les actions sensibles de caisse", () => {
  it("le rappel n'apparaît que si l'état est connu ET désactivé, jamais en cas d'erreur, et n'empêche rien", () => {
    const notice = read("client/src/components/TwoFactorInlineNotice.tsx");
    expect(notice).toContain("if (!status.data || status.data.enabled !== false) return null;");
    expect(notice).toContain("retry: false");
    expect(notice).toContain('href="/admin/securite"');
    expect(notice).not.toMatch(/disabled|onClick|preventDefault/); // aucun blocage
  });
  it("il est placé à côté de la clôture de caisse, de l'annulation d'un versement et de l'annulation d'un paiement", () => {
    expect(read("client/src/components/CashJournalPanel.tsx")).toContain('<TwoFactorInlineNotice action="clôturer la caisse" />');
    expect(read("client/src/components/AdminPaymentLedgerPanel.tsx")).toContain('<TwoFactorInlineNotice action="annuler ou rembourser un versement" />');
    expect(read("client/src/components/Candidate360Workspace.tsx")).toContain('<TwoFactorInlineNotice action="annuler un paiement" />');
  });
  it("il lit l'état par la procédure administrateur existante, sans nouvelle donnée exposée", () => {
    expect(read("client/src/components/TwoFactorInlineNotice.tsx")).toContain("trpc.adminAuth.twoFactorStatus.useQuery");
  });
});
