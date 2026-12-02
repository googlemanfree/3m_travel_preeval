import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { describeSecondProtocolReadiness } from "../shared/secondProtocolReadiness";

const read = (path: string) => readFileSync(path, "utf8");
const base = { paymentConfirmed: true, protocolOneSigned: true, readyAt: null, employer: null, position: null, signed: false, signedAt: null };

describe("second protocole d'accord (N°02) : état affiché dans « Reçu et protocole d'accord »", () => {
  it("bloqué tant que le paiement n'est pas confirmé ou que le Protocole N°01 n'est pas signé, avec ce qui manque", () => {
    expect(describeSecondProtocolReadiness({ ...base, paymentConfirmed: false })).toMatchObject({ step: "blocked", missing: ["Le paiement des frais d'ouverture doit être confirmé."] });
    expect(describeSecondProtocolReadiness({ ...base, protocolOneSigned: false })).toMatchObject({ step: "blocked", missing: ["Le Protocole N°01 doit être signé par le candidat."] });
    expect(describeSecondProtocolReadiness({ ...base, paymentConfirmed: false, protocolOneSigned: false }).missing).toHaveLength(2);
  });
  it("proposable une fois les deux prérequis remplis, puis en attente de signature, puis signé", () => {
    expect(describeSecondProtocolReadiness(base).step).toBe("can_activate");
    const waiting = describeSecondProtocolReadiness({ ...base, readyAt: "2026-12-02T09:00:00Z", employer: "Société Exemple", position: "Soudeur" });
    expect(waiting).toMatchObject({ step: "awaiting_signature", employer: "Société Exemple", position: "Soudeur" });
    const signed = describeSecondProtocolReadiness({ ...base, readyAt: "2026-12-02T09:00:00Z", signed: true, signedAt: "2026-12-03T10:00:00Z", paymentConfirmed: false });
    expect(signed).toMatchObject({ step: "signed", missing: [] });
  });
  it("la fenêtre propose « Ajouter un autre reçu » et « Ajouter un second protocole d'accord », et affiche le panneau dans l'onglet protocole", () => {
    const editor = read("client/src/components/AdminReceiptProtocolEditor.tsx");
    expect(editor).toContain('data-testid="receipt-add-other"');
    expect(editor).toContain('data-testid="receipt-add-second-protocol"');
    expect(editor).toContain("Ajouter un autre reçu");
    expect(editor).toContain("Ajouter un second protocole d'accord");
    expect(editor).toContain("<Tabs value={tab} onValueChange={setTab}");
    expect(editor).toContain("defaultOtherPurpose={ledgerRun > 0}"); // l'onglet Versements s'ouvre sur « autre objet de paiement »
    expect(editor).toContain("<SecondProtocolPanel");
  });
  it("le panneau demande une confirmation avant d'envoyer, laisse décocher l'e-mail et expose les trois états", () => {
    const panel = read("client/src/components/SecondProtocolPanel.tsx");
    expect(panel).toContain("window.confirm(");
    expect(panel).toContain("Aucun e-mail ne sera envoyé.");
    for (const id of ["second-protocol-unsupported", "second-protocol-signed", "second-protocol-waiting", "second-protocol-blocked", "second-protocol-form"]) expect(panel).toContain(id);
  });
  it("la lecture d'état est réservée à l'administration et en lecture seule ; les dossiers d'agence sont désormais pris en charge", () => {
    const router = read("server/routers/adminCandidateManagement.ts");
    const start = router.indexOf("  secondProtocolState: publicProcedure");
    expect(start).toBeGreaterThan(0);
    const body = router.slice(start, start + 2200);
    expect(body).toContain("requireAdminTreatmentSession");
    expect(body).not.toMatch(/\.update\(|\.insert\(|sendEmail|sendGenericEmail/);
    expect(body).toContain("readAgencySecondProtocolState"); // plus de « indisponible » pour les dossiers AGN
  });
});
