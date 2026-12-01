import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const read = (path: string) => readFileSync(resolve(root, path), "utf8");

describe("protocole d’accord — signature espace client → PDF mail", () => {
  it("exige la signature manuscrite et génère le PDF signé avec envoi e-mail", () => {
    const candidate = read("server/routers/candidate.ts");
    expect(candidate).toContain("signAgreementProtocol");
    expect(candidate).toContain('signatureDataUrl: z.string().min(80');
    expect(candidate).toContain("createAgreementProtocolOnePdf");
    expect(candidate).toContain("buildSignedAgreementEmail");
    expect(candidate).toContain('contentType: "application/pdf"');
    expect(candidate).toContain("Protocole-accord-01-signe-");
    expect(candidate).toContain("signature: {");
  });

  it("embarque la signature dans le PDF et dessine pied de page agence", () => {
    const pdf = read("server/agreementProtocolPdfService.ts");
    expect(pdf).toContain("AgreementProtocolSignature");
    // Papier à en-tête officiel partagé : en-tête, pied de page et mentions légales (RC/NIU) viennent de shared/brandLetterhead.
    expect(pdf).toContain("applyLetterhead(doc, letterhead)");
    expect(read("shared/brandHtml.ts")).toMatch(/rccm: LEGAL_IDENTITY\.rccm/);
    expect(read("shared/legalIdentity.ts")).toContain("CM-NSI-01-2026-B13-01038");
    expect(pdf).toContain("exemplaire signé");
    expect(pdf).toContain("addImage(dataUrl, \"PNG\"");
    expect(pdf).toContain("protocole-01-signe.pdf");
  });

  it("affiche le CTA de signature et le message de transmission côté espace client", () => {
    const page = read("client/src/pages/EvaluationSpace.tsx");
    expect(page).toContain("Signer le protocole d’accord");
    expect(page).toContain("Protocole signé et transmis");
    expect(page).toContain("exemplaire PDF signé");
  });

  it("impose une prévisualisation avant la validation finale et permet le téléchargement après signature", () => {
    const page = read("client/src/pages/EvaluationSpace.tsx");
    expect(page).toContain("Prévisualiser le PDF signé");
    expect(page).toContain("signed-agreement-preview");
    expect(page).toContain("agreementPreviewConfirmed");
    expect(page).toContain("download-signed-agreement");
    expect(page).toContain("agreement-signature-success");
  });

  it("affiche les statuts protocole en attente et validé dans l’admin", () => {
    const admin = read("client/src/components/AdminPaymentManagement.tsx");
    expect(admin).toContain("agreement-status-pending");
    expect(admin).toContain("Signature en attente");
    expect(admin).toContain("agreement-status-signed");
    expect(admin).toContain("Protocole validé");
    expect(admin).toContain("preview-agreement-protocol");
  });

  it("sépare visuellement les visas et protège les exports officiels", () => {
    const admin = read("client/src/components/AdminPaymentManagement.tsx");
    const cockpit = read("client/src/components/Candidate360Workspace.tsx");
    const page = read("client/src/pages/EvaluationSpace.tsx");
    expect(admin).toContain("payment-visa-badge");
    expect(admin).toContain("getVisaBadge");
    expect(cockpit).toContain("candidate360-preview-agreement");
    expect(cockpit).toContain("candidate360-agreement-preview");
    expect(page).toContain("client-official-documents");
    expect(page).toContain("officiallyValidated");
    expect(page).toContain("receiptApprovedAt");
  });
});
