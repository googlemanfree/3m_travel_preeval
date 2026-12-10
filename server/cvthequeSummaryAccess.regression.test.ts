import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  SUMMARY_ACCESS_STATUSES,
  canRequestSummaryAccess,
  canTransitionSummaryAccess,
  candidateDownloadNotice,
  summaryDownloadBlocker,
} from "../shared/cvthequeSummaryAccess";

const root = resolve(import.meta.dirname, "..");
const read = (path: string) => readFileSync(resolve(root, path), "utf8").replace(/\r\n/g, "\n");
const allOk = { requestStatus: "approved" as const, cvthequeVisible: true, placementConsentGranted: true, pdfShareConsent: true, summaryApproved: true, hasValidatedPdf: true };

describe("Fiche synthèse depuis la CVthèque — règles", () => {
  it("n'autorise le téléchargement que si 3M a autorisé ET que tout est encore réuni au moment du téléchargement", () => {
    expect(summaryDownloadBlocker(allOk)).toBeNull();
    for (const status of ["pending", "rejected", "revoked", null] as const) expect(summaryDownloadBlocker({ ...allOk, requestStatus: status })).toMatch(/autorisation de 3M/);
    expect(summaryDownloadBlocker({ ...allOk, cvthequeVisible: false })).toMatch(/plus disponible/);
    expect(summaryDownloadBlocker({ ...allOk, placementConsentGranted: false })).toMatch(/plus disponible/);
    expect(summaryDownloadBlocker({ ...allOk, pdfShareConsent: false })).toMatch(/n’autorise pas/);
    expect(summaryDownloadBlocker({ ...allOk, summaryApproved: false })).toMatch(/mise à jour/);
    expect(summaryDownloadBlocker({ ...allOk, hasValidatedPdf: false })).toMatch(/mise à jour/);
  });

  it("suit un cycle de demande simple et révisable", () => {
    expect(SUMMARY_ACCESS_STATUSES).toEqual(["pending", "approved", "rejected", "revoked"]);
    expect(canTransitionSummaryAccess("pending", "approved")).toBe(true);
    expect(canTransitionSummaryAccess("pending", "revoked")).toBe(false);
    expect(canTransitionSummaryAccess("approved", "revoked")).toBe(true);
    expect(canTransitionSummaryAccess("approved", "rejected")).toBe(false);
    expect(canTransitionSummaryAccess("revoked", "approved")).toBe(true);
    expect(canRequestSummaryAccess(null)).toBe(true);
    expect(canRequestSummaryAccess("pending")).toBe(false);
    expect(canRequestSummaryAccess("approved")).toBe(false);
    expect(canRequestSummaryAccess("rejected")).toBe(true);
  });

  it("prévient le candidat sans jamais nommer l'organisation et rappelle que le contact passe par 3M", () => {
    const notice = candidateDownloadNotice("un employeur (Luxembourg)", "PC-1234");
    expect(notice.body).toContain("un employeur (Luxembourg)");
    expect(notice.body).toContain("PC-1234");
    expect(notice.body).toMatch(/coordonnées n’y figurent pas/);
    expect(notice.body).toMatch(/passe par 3M/);
  });
});

describe("Fiche synthèse depuis la CVthèque — câblage", () => {
  const router = read("server/routers/cvtheque.ts");
  const portal = read("server/routers/placementPortal.ts");

  it("réutilise le PDF validé de la fiche synthèse (aucune seconde fiche employeur)", () => {
    expect(router).toContain("approvedSummaryFile(db, state.profile, input.locale)");
    expect(portal).toContain("export async function approvedSummaryFile(");
    expect(router).not.toMatch(/buildPlacementSummaryPdf/);
  });

  it("trace chaque téléchargement (CVthèque et soumission) et prévient le candidat au premier téléchargement de l'organisation", () => {
    expect(router).toContain('source: "cvtheque", requestId: request.id');
    expect(portal).toContain('source: "submission", submissionId: row.submission.id');
    expect(router).toContain('action: "cvtheque.summary_downloaded"');
    expect(router).toContain("if (!request.candidateNotifiedAt)");
    expect(router).toContain('type: "placement_summary_downloaded"');
  });

  it("exige la double authentification et l'accord PDF du candidat pour autoriser", () => {
    const approve = router.slice(router.indexOf("adminReviewSummaryRequest:"));
    expect(approve).toContain("await requireStrongAdmin(admin)");
    expect(approve).toContain("summaryDownloadBlocker({ requestStatus: \"approved\"");
  });

  it("crée ses tables au premier usage, sans migration manuelle", () => {
    const store = read("server/services/cvthequeSummaryAccessStore.ts");
    expect(store).toContain("CREATE TABLE IF NOT EXISTS cvtheque_summary_requests");
    expect(store).toContain("CREATE TABLE IF NOT EXISTS placement_summary_downloads");
  });

  it("montre le bouton au recruteur, la file à l'administration et l'historique au candidat", () => {
    expect(read("client/src/components/PartnerCvtheque.tsx")).toContain("Demander la fiche synthèse (PDF)");
    expect(read("client/src/components/AdminCvthequeReview.tsx")).toContain("CVthèque — demandes de fiches synthèse");
    expect(read("client/src/pages/AdminDashboard.tsx")).toContain("<AdminCvthequeSummaryRequests sessionToken={sessionToken} />");
    expect(read("client/src/components/CandidatePlacementSummaryCard.tsx")).toContain('data-testid="candidate-placement-downloads"');
  });
});
