import { readFileSync } from "node:fs";
import { describe, expect, it, afterEach, vi } from "vitest";
import { agreementSignedCopyText } from "../client/src/lib/agreementSignedCopy";
import { buildAgreementSignedWhatsApp } from "./whatsappService";
import { agreementSignedEmailKey, parseAgreementSignedEmailStatus } from "./services/agreementSignedEmailStatus";
import { procedureLabelForDossier } from "../shared/clientMultiDossier";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

describe("protocole signé : on n'annonce l'e-mail que s'il est parti", () => {
  it("la carte suit le résultat réel de l'envoi", () => {
    expect(agreementSignedCopyText(true)).toContain("vous a été envoyé par e-mail");
    expect(agreementSignedCopyText(false)).not.toContain("vous a été envoyé par e-mail");
    expect(agreementSignedCopyText(false)).toContain("n’a pas pu partir");
    expect(agreementSignedCopyText(null)).not.toMatch(/envoyé par e-mail/);
  });

  it("le WhatsApp de confirmation ne prétend pas un e-mail en échec", () => {
    const failed = buildAgreementSignedWhatsApp({ candidateName: "Awa", dossierNumber: "3M-2026-0001", emailSent: false });
    expect(failed).not.toContain("vous a été envoyé par e-mail");
    expect(buildAgreementSignedWhatsApp({ candidateName: "Awa", dossierNumber: "3M-2026-0001", emailSent: true })).toContain("vous a été envoyé par e-mail");
  });

  it("le statut d'envoi est gardé par dossier (en ligne / agence)", () => {
    expect(agreementSignedEmailKey("online", 12)).toBe("agreement_signed_email:online:12");
    expect(parseAgreementSignedEmailStatus(JSON.stringify({ sent: false }))).toBe(false);
    expect(parseAgreementSignedEmailStatus(JSON.stringify({ sent: true }))).toBe(true);
    expect(parseAgreementSignedEmailStatus(null)).toBeNull();
    expect(parseAgreementSignedEmailStatus("pas du json")).toBeNull();
    const router = read("./routers/candidate.ts");
    expect(router.match(/saveAgreementSignedEmailStatus\(db, "(online|agency)"/g)?.length).toBe(2);
    expect(router).toContain("agreementSignedEmailSent,");
    const page = read("../client/src/pages/EvaluationSpace.tsx");
    expect(page).toContain("agreementSignedCopyText(agreementEmailSent)");
    // Règle des animations (PR 373) : pas de zoom ni de 700 ms sur la carte de signature.
    expect(page).not.toContain("motion-safe:zoom-in-95 duration-700");
  });
});

describe("conventions et protocoles B2B : jamais bloqués par un e-mail en échec", () => {
  it("le lien de signature revient à l'administrateur à l'émission et au renvoi", () => {
    const router = read("./routers/partnerConvention.ts");
    expect(router).toContain("return { id, reference, emailSent, link: signingLink(token), expiresAt };");
    expect(router).toContain("return { ok: true as const, emailSent, link: signingLink(token), expiresAt };");
    expect(router).toContain("return { ok: true as const, reference, emailSent };");
    const admin = read("../client/src/components/AdminPartnerConventions.tsx");
    expect(admin).toContain("SigningLinkNotice");
    expect(admin).not.toContain('onSuccess: done("Nouveau lien envoyé")');
  });

  it("les pages publiques de signature ne promettent pas un e-mail non parti", () => {
    for (const page of ["../client/src/pages/ConventionSignature.tsx", "../client/src/pages/PartnershipSignature.tsx"]) {
      const source = read(page);
      expect(source).toContain("doneEmailSent");
      expect(source).not.toContain("Vous recevez par e-mail l’exemplaire signé");
    }
  });
});

describe("libellés lisibles (jamais de code brut à l'écran ni dans l'archive)", () => {
  it("procédure : résidence permanente et codes snake_case", () => {
    expect(procedureLabelForDossier({ visaType: "residence_permanente" })).toBe("Résidence permanente");
    expect(procedureLabelForDossier({ visaType: "parrainage_familial" })).toBe("Parrainage familial");
    expect(procedureLabelForDossier({ destination: "canada" })).toBe("Canada");
  });

  it("archive ZIP : numéro de compte sur 5 chiffres, destination et étape lisibles", () => {
    const exporter = read("./services/dossierExport.ts");
    expect(exporter).not.toContain("`COMPTE-${candidate.id}`");
    expect(exporter).toContain("formatDestinationLabel(row.destination)");
    expect(exporter).toContain("dossierStatusLabel(row.dossierStatus");
  });
});

describe("relances de solde", () => {
  it("un rappel manuel en échec d'e-mail donne un message clair, et l'échec automatique apparaît au journal", () => {
    expect(read("./services/paymentLedger.ts")).toContain('code: "BAD_GATEWAY", message: `Le rappel n\'a pas pu partir par e-mail');
    expect(read("./scheduled/balanceDueReminders.ts")).toContain('channel: "email", status: "failed"');
  });
});

describe("WhatsApp automatique sans Twilio", () => {
  const previous = process.env.NODE_ENV;
  afterEach(() => { process.env.NODE_ENV = previous; vi.resetModules(); });

  it("en production, aucun faux « envoyé »", async () => {
    process.env.NODE_ENV = "production";
    const { sendWhatsAppMessage } = await import("./whatsappService");
    const result = await sendWhatsAppMessage("+237690000000", "Test");
    expect(result.success).toBe(false);
  });
});
