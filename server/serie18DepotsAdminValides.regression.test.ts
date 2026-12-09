import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { ADMIN_AUTO_VALIDATION_NOTE, ADMIN_DEPOSIT_COMMENT, ADMIN_RECEIPT_COMMENT, effectiveDepositStatus, isAdminDepositedCandidateFile, isAgencyDepositedSource } from "../shared/adminDeposit";
import { dedupeExplorerItems, normalizeExplorerItems } from "../shared/documentExplorer";

const read = (path: string) => readFileSync(path, "utf8");

describe("pièces déposées par l'administration : validées d'office et visibles du client", () => {
  it("reconnaît un dépôt administrateur (texte du dépôt, décharge, source relevée) et jamais un dépôt du candidat", () => {
    expect(isAdminDepositedCandidateFile({ correctionComment: `${ADMIN_DEPOSIT_COMMENT} (conseiller@3m.cm).` })).toBe(true);
    expect(isAdminDepositedCandidateFile({ correctionComment: `${ADMIN_RECEIPT_COMMENT} (document source #4).` })).toBe(true);
    expect(isAdminDepositedCandidateFile({ extractedData: JSON.stringify({ source: "admin_ai_suggestion" }) })).toBe(true);
    expect(isAdminDepositedCandidateFile({ extractedData: { source: "agency_handover_receipt" } })).toBe(true);
    expect(isAdminDepositedCandidateFile({ correctionComment: "Photo floue, merci de la remplacer." })).toBe(false);
    expect(isAdminDepositedCandidateFile({ correctionComment: null, extractedData: "pas du json" })).toBe(false);
    expect(isAgencyDepositedSource("admin_upload")).toBe(true);
    expect(isAgencyDepositedSource("agency_scan")).toBe(true);
    expect(isAgencyDepositedSource("candidate_upload")).toBe(false);
  });

  it("le statut effectif valide les dépôts de l'administration sauf refus d'un conseiller", () => {
    expect(effectiveDepositStatus("pending", true, "verified")).toBe("verified");
    expect(effectiveDepositStatus("rejected", true, "verified")).toBe("rejected");
    expect(effectiveDepositStatus("pending", false, "verified")).toBe("pending");
  });

  it("l'explorateur affiche « déposé par l'agence » et « validé » pour un dépôt administrateur ancien encore « à vérifier »", () => {
    const [admin, candidate, refused] = normalizeExplorerItems([
      { id: 1, fileName: "PASSEPORT_SIEWE.pdf", fileType: "passeport", status: "uploaded", correctionComment: `${ADMIN_DEPOSIT_COMMENT} (x@3m.cm).`, fileSizeBytes: 88_000, uploadedAt: "2026-09-03T08:00:00Z", fileUrl: "/a.pdf" },
      { id: 2, fileName: "cv.pdf", fileType: "cv", status: "uploaded", source: "candidate_upload", fileUrl: "/b.pdf" },
      { id: 3, fileName: "scan.pdf", fileType: "diplome", verificationStatus: "rejected", source: "agency_scan", verificationComment: "Illisible", fileUrl: "/c.pdf" },
    ]);
    expect(admin.origin).toBe("agency");
    expect(admin.status).toBe("verified");
    expect(candidate.origin).toBe("candidate");
    expect(candidate.status).toBe("pending");
    expect(refused.status).toBe("rejected");
  });

  it("la copie du coffre sans taille n'apparaît plus en double de la pièce d'origine (même nom, même jour)", () => {
    const rows = normalizeExplorerItems([
      { id: 1, explorerKey: "cf-1", fileName: "Doc_cni.pdf", fileType: "autre", status: "verified", fileSizeBytes: 304_000, uploadedAt: "2026-09-03T08:00:00Z", fileUrl: "/cni.pdf" },
      { id: 9, explorerKey: "cv-9", fileName: "Doc_cni.pdf", documentType: "autre", reviewStatus: "approved", uploadedAt: "2026-09-03T10:30:00Z", fileUrl: "/vault/cni.pdf" },
      { id: 10, explorerKey: "cv-10", fileName: "Doc_cni.pdf", documentType: "autre", reviewStatus: "approved", uploadedAt: "2026-09-10T10:30:00Z", fileUrl: "/vault/cni-v2.pdf" },
    ]);
    const kept = dedupeExplorerItems(rows);
    expect(kept.map((item) => item.key).sort()).toEqual(["cf-1", "cv-10"]);
  });

  it("les dépôts administrateur sont enregistrés « validés » à la source (admin, scan d'agence), reçu compris", () => {
    const admin = read("server/routers/admin.ts");
    expect(admin).toContain('verificationStatus: "verified", verificationComment: ADMIN_AUTO_VALIDATION_NOTE');
    expect(admin).not.toMatch(/source: "admin_upload", uploadedBy: admin\.email \|\| "admin", verificationStatus: "pending"/);
    expect(admin).toContain('status: "verified",\n        correctionComment: `${ADMIN_DEPOSIT_COMMENT}');
    expect(admin).toContain('status: "verified",\n          correctionComment: `${ADMIN_RECEIPT_COMMENT}');
    const scan = read("server/routers/agencyDossierUpload.ts");
    expect(scan).toContain('verificationStatus: "verified",\n        verificationComment: ADMIN_AUTO_VALIDATION_NOTE');
    expect(scan).not.toContain('verificationStatus: "pending"');
  });

  it("la synchronisation vers le coffre attribue ces pièces à l'agence, les valide et répare les anciennes", () => {
    const files = read("server/services/publishCandidateFilesToCase.ts");
    expect(files).toContain("const depositedByAdmin = isAdminDepositedCandidateFile(file);");
    expect(files).toContain('set({ status: "verified" })');
    expect(files).toContain('uploadedByRole: depositedByAdmin ? "admin" : "candidate"');
    expect(files).toContain('...(depositedByAdmin ? { uploadedByRole: "admin" as const } : {})');
    const agency = read("server/services/publishAgencyDocumentsToCase.ts");
    expect(agency).toContain("isAgencyDepositedSource(doc.source)");
    expect(agency).toContain('verificationStatus: "verified", verificationComment: doc.verificationComment || ADMIN_AUTO_VALIDATION_NOTE');
    expect(ADMIN_AUTO_VALIDATION_NOTE).toContain("Validé automatiquement");
  });
});
