import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { absoluteAttachmentHref, attachmentEmailHtml, attachmentNotification } from "./services/candidateMessageAttachment";
import { isExpectedAttachmentContent, MESSAGE_ATTACHMENT_MIME_TYPES, sanitizeAttachmentName } from "./routers/adminMessageAttachmentUpload";
import { paymentReceiptSentBell, protocolSentBell } from "./services/candidateDocumentBell";
import { storedUploadUrlSchema } from "../shared/storedFileUrl";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

describe("Documents envoyés par l’équipe au candidat", () => {
  it("la fiche 360 dépose la pièce jointe sur une route admin réellement montée (plus « /api/upload »)", () => {
    const workspace = read("../client/src/components/Candidate360Workspace.tsx");
    expect(workspace).not.toContain('fetch("/api/upload"');
    expect(workspace).toContain('fetch("/api/admin/candidate-message-attachment"');
    expect(read("./_core/index.ts")).toContain("registerAdminMessageAttachmentUploadRoute(app);");
    expect(read("./routers/adminMessageAttachmentUpload.ts")).toContain('app.post("/api/admin/candidate-message-attachment"');
    expect(read("./routers/adminMessageAttachmentUpload.ts")).toContain("requireAdminTreatmentSession");
  });

  it("le formulaire d’évaluation public n’appelle plus « /api/upload » (route inexistante)", () => {
    const modal = read("../client/src/components/EvaluationFormModal.tsx");
    expect(modal).not.toContain('"/api/upload"');
    expect(modal).toContain('"/api/candidate/upload-public"');
    expect(modal).toContain("uploadedData.fileKey");
  });

  it("accepte l’adresse relative du stockage renvoyée par le dépôt", () => {
    expect(storedUploadUrlSchema.safeParse("/manus-storage/candidate-messages/attachments/1-abc-lettre.pdf").success).toBe(true);
    expect(storedUploadUrlSchema.safeParse("javascript:alert(1)").success).toBe(false);
    expect(read("./routers/admin.ts")).toContain("attachmentUrl: storedUploadUrlSchema.optional()");
  });

  it("ne garde que les PDF, JPEG et PNG dont le contenu correspond", () => {
    expect([...Array.from(MESSAGE_ATTACHMENT_MIME_TYPES)].sort()).toEqual(["application/pdf", "application/x-pdf", "image/jpeg", "image/png"]);
    expect(isExpectedAttachmentContent("application/pdf", new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]))).toBe(true);
    expect(isExpectedAttachmentContent("application/pdf", new Uint8Array([0x3c, 0x68, 0x74, 0x6d]))).toBe(false);
    expect(isExpectedAttachmentContent("image/png", new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBe(true);
    expect(isExpectedAttachmentContent("text/html", new Uint8Array([0x25, 0x50, 0x44, 0x46]))).toBe(false);
    expect(sanitizeAttachmentName("../../Lettre d'expérience.pdf")).toBe("Lettre_d_experience.pdf");
  });

  it("donne un lien de téléchargement absolu dans l’e-mail, jamais un « # »", () => {
    expect(absoluteAttachmentHref("/manus-storage/candidate-messages/attachments/1-x-lettre.pdf", "Lettre.pdf", "https://exemple.test"))
      .toBe("https://exemple.test/manus-storage/candidate-messages/attachments/1-x-lettre.pdf?download=1&name=Lettre.pdf");
    expect(absoluteAttachmentHref("https://cdn.exemple.test/a.pdf", "a.pdf", "https://exemple.test")).toBe("https://cdn.exemple.test/a.pdf");
    expect(absoluteAttachmentHref("/manus-storage/../secret", "x", "https://exemple.test")).toBeNull();
    const html = attachmentEmailHtml("/manus-storage/k/1-x-l.pdf", "<b>Lettre</b>.pdf", "https://exemple.test");
    expect(html).toContain("https://exemple.test/manus-storage/k/1-x-l.pdf?download=1");
    expect(html).toContain("&lt;b&gt;Lettre&lt;/b&gt;.pdf");
    expect(attachmentEmailHtml(undefined, "x.pdf")).toBe("");
  });

  it("la cloche d’un message avec document mène à la messagerie et nomme le fichier", () => {
    const bell = attachmentNotification("Lettre d’expérience.pdf", "Voici votre lettre.");
    expect(bell.title).toBe("Nouveau document de 3M TRAVEL AGENCY");
    expect(bell.body).toContain("« Lettre d’expérience.pdf »");
    expect(bell.actionUrl).toBe("/mon-espace?section=messages");
  });

  it("la messagerie du candidat affiche un bouton de téléchargement pour chaque pièce jointe", () => {
    const panel = read("../client/src/components/ClientMessagesPanel.tsx");
    expect(panel).toContain('data-testid="message-attachment"');
    expect(panel).toContain("downloadHrefFor(message.attachmentUrl, message.attachmentName)");
    expect(panel).toContain("isOpenableStoredUrl(message.attachmentUrl)");
  });

  it("protocole d’accord et reçu de paiement créent une notification (cloche) dans l’espace candidat", () => {
    expect(protocolSentBell("3M-001").actionUrl).toBe("/mon-espace?section=signatures");
    expect(paymentReceiptSentBell("3M-001", false).title).toBe("Votre reçu de paiement est disponible");
    expect(paymentReceiptSentBell("3M-001", true).title).toContain("renvoyé");
    const management = read("./routers/adminCandidateManagement.ts");
    expect(management).toContain("bell: protocolSentBell(dossierNumber)");
    expect(management).toContain('bell: paymentReceiptSentBell(dossierNumber, input.deliveryMode === "resend")');
  });

  it("le conseiller est prévenu quand le dossier n’a pas de compte candidat", () => {
    const workspace = read("../client/src/components/Candidate360Workspace.tsx");
    expect(workspace).toContain('data-testid="quick-message-no-account"');
    expect(workspace).toContain("Envoyé par e-mail uniquement");
    expect(workspace).toContain("Message non remis au candidat");
  });
});
