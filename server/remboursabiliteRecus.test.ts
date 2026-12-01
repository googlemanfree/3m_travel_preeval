import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { REFUND_POLICIES, REFUND_POLICY_LABEL, refundMention, refundPolicyOf } from "../shared/paymentLedger";

const read = (path: string) => readFileSync(path, "utf8");

describe("remboursabilité d'un versement", () => {
  it("par défaut « à préciser » ; une valeur inconnue ou absente ne devient jamais « remboursable »", () => {
    expect(refundPolicyOf({})).toBe("to_confirm");
    expect(refundPolicyOf({ refundPolicy: undefined })).toBe("to_confirm");
    expect(refundPolicyOf({ refundPolicy: "oui-peut-etre" as never })).toBe("to_confirm");
    expect(refundPolicyOf({ refundPolicy: "refundable" })).toBe("refundable");
    expect([...REFUND_POLICIES]).toEqual(["refundable", "non_refundable", "to_confirm"]);
    expect(REFUND_POLICY_LABEL.non_refundable).toBe("Non remboursable");
  });
  it("le reçu ne mentionne rien tant que l'agent n'a pas choisi, puis dit clairement OUI ou NON avec sa précision", () => {
    expect(refundMention({})).toBeNull();
    expect(refundMention({ refundPolicy: "to_confirm", refundPolicyNote: "x" })).toBeNull();
    expect(refundMention({ refundPolicy: "refundable" })).toBe("Remboursable : OUI.");
    expect(refundMention({ refundPolicy: "non_refundable", refundPolicyNote: "  frais de tiers " })).toBe("Remboursable : NON (frais de tiers).");
  });
  it("l'écran agrandit les versements, affiche un badge net et permet de choisir à la saisie puis de modifier", () => {
    const panel = read("client/src/components/AdminPaymentLedgerPanel.tsx");
    expect(panel).toContain("text-2xl font-black"); // montant en grand
    expect(panel).toContain("data-testid={`ledger-refund-${entry.number}`}");
    expect(panel).toContain('data-testid="ledger-refund-fieldset"');
    expect(panel).toContain("Ce versement est-il remboursable ?");
    expect(panel).toContain("refundPolicy, refundPolicyNote: refundNote.trim() || null");
    expect(panel).toContain("setRefund.mutate");
    for (const id of ["ledger-a5-", "ledger-download-", "ledger-void-", "ledger-receipt-number-", "ledger-whatsapp-"]) expect(panel).toContain(id); // identifiants de test conservés
  });
  it("la procédure de modification est réservée à l'administration et le client lit la mention dans « Mes reçus »", () => {
    const router = read("server/routers/adminPaymentLedger.ts");
    const start = router.indexOf("  setRefundPolicy: publicProcedure");
    expect(start).toBeGreaterThan(0);
    expect(router.slice(start, start + 600)).toContain("context(input, ctx.req.headers.cookie)");
    expect(read("server/services/clientReceipts.ts")).toContain("refundMention(entry)");
    expect(read("client/src/components/ClientReceipts.tsx")).toContain('data-testid="client-receipt-refund"');
  });
});
