import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { buildConventionText, CONVENTION_KINDS, conventionDeclarations, conventionIssueProblem } from "../shared/partnerConvention";
import { visaContractFinancialTerms } from "../shared/visaPartnerAgreements";
import {
  computeInvoiceTotals, dossierPrice, dossierTransitionProblem, invoiceNumber, invoiceState, isBillable, missingStarterDocuments, PROPOSED_RATE_GRID, rateGridProblem, sanitizeOverrides, sniffUploadMime, statusAfterPartnerReply, volumeDiscountBps,
  type InvoiceLine, type VisaRateGrid,
} from "../shared/visaPartners";
import { PROCESSING_STATUSES, processingStepIndex, processingTransitionProblem } from "../shared/dossierProcessing";
import { PROCEDURE_PERMISSIONS } from "../shared/adminTeamRoles";
import { resolveAdminNotificationTarget } from "../shared/adminNotificationLinks";
import { EMPTY_PAYMENT_INSTRUCTIONS } from "../shared/paymentMethods";
import { createVisaInvoicePdf, invoicePaymentLines } from "./services/visaPartnerInvoicePdf";
import { partnershipProvider } from "./services/partnershipProtocol";

const read = (path: string) => readFileSync(path, "utf8");
const GRID: VisaRateGrid = { ...PROPOSED_RATE_GRID, vatBps: 1925 };
const line = (amountXaf: number, kind: InvoiceLine["kind"] = "dossier"): InvoiceLine => ({ kind, dossierId: kind === "dossier" ? 1 : null, label: "Assistance", detail: "", amountXaf });

describe("grille tarifaire", () => {
  it("la proposition livrée ne peut pas être validée sans choisir la TVA", () => {
    expect(rateGridProblem(PROPOSED_RATE_GRID)).toContain("TVA");
    expect(rateGridProblem(GRID)).toBeNull();
    expect(rateGridProblem({ ...GRID, vatBps: 0 })).toBeNull();
  });
  it("refuse un prix absurde et des paliers non croissants", () => {
    expect(rateGridProblem({ ...GRID, prices: { ...GRID.prices, study: 0 } })).toContain("études");
    expect(rateGridProblem({ ...GRID, tiers: [{ minDossiers: 10, discountBps: 500 }, { minDossiers: 5, discountBps: 900 }] })).toContain("croissants");
  });
  it("applique le tarif négocié et la majoration d'urgence", () => {
    expect(dossierPrice(GRID, {}, "study", false)).toBe(150_000);
    expect(dossierPrice(GRID, { study: 120_000 }, "study", true)).toBe(150_000);
    expect(sanitizeOverrides({ study: 5, work: 90_000, inconnu: 90_000 })).toEqual({ work: 90_000 });
  });
});

describe("facture", () => {
  it("remise sur les dossiers seulement, TVA sur le net", () => {
    const totals = computeInvoiceTotals([...Array.from({ length: 5 }, () => line(100_000)), line(20_000, "extra")], { tiers: GRID.tiers, vatBps: 1925 });
    expect(totals).toMatchObject({ dossiers: 5, servicesXaf: 500_000, discountXaf: 25_000, extrasXaf: 20_000, netXaf: 495_000, vatXaf: 95_288, totalXaf: 590_288 });
  });
  it("paliers de remise", () => {
    expect([1, 4, 5, 9, 10, 25].map((count) => volumeDiscountBps(GRID.tiers, count))).toEqual([0, 0, 500, 500, 1000, 1500]);
  });
  it("déduit l'état des règlements", () => {
    const now = new Date("2026-12-26T00:00:00Z");
    const base = { totalXaf: 100, paidXaf: 0, dueAt: "2027-01-10", cancelledAt: null };
    expect(invoiceState(base, now)).toBe("due");
    expect(invoiceState({ ...base, paidXaf: 40 }, now)).toBe("partial");
    expect(invoiceState({ ...base, paidXaf: 40, dueAt: "2026-12-01" }, now)).toBe("overdue");
    expect(invoiceState({ ...base, paidXaf: 100, dueAt: "2026-12-01" }, now)).toBe("paid");
    expect(invoiceState({ ...base, cancelledAt: now }, now)).toBe("cancelled");
  });
  it("numérote par année et n'invente aucun compte bancaire", () => {
    expect(invoiceNumber(2026, 7)).toBe("FAC-P-2026-0007");
    expect(invoicePaymentLines(EMPTY_PAYMENT_INSTRUCTIONS)).toEqual([expect.stringContaining("sur demande")]);
  });
  it("produit un PDF, même sur plusieurs pages", async () => {
    const lines = Array.from({ length: 30 }, () => ({ ...line(100_000), detail: "DAV-2026-00001 · Candidat" }));
    const pdf = await createVisaInvoicePdf({ number: "FAC-P-2026-0001", issuedAt: new Date(), dueAt: new Date(), lines, totals: computeInvoiceTotals(lines, { tiers: GRID.tiers, vatBps: 0 }), note: null, instructions: EMPTY_PAYMENT_INSTRUCTIONS, buyer: { name: "Agence Exemple", address: "Douala", legalRegistration: null, taxId: null, contactName: "Responsable", email: "contact@agence.example" } });
    expect(pdf.subarray(0, 4).toString()).toBe("%PDF");
  });
});

describe("dossiers confiés", () => {
  const context = { priced: true, invoiced: false, note: "", deliveredFiles: 0 };
  it("exige une explication pour un complément, un refus, ou une remise sans document", () => {
    expect(dossierTransitionProblem("submitted", "needs_info", { ...context, priced: false })).toContain("compléter");
    expect(dossierTransitionProblem("in_progress", "delivered", context)).toContain("document");
    expect(dossierTransitionProblem("in_progress", "delivered", { ...context, deliveredFiles: 1 })).toBeNull();
    expect(dossierTransitionProblem("needs_info", "declined", { ...context, note: "Hors de notre périmètre" })).toContain("déjà été pris en charge");
    expect(dossierTransitionProblem("closed", "in_progress", context)).toContain("ne peut pas passer");
  });
  it("facturable une seule fois, après prise en charge", () => {
    expect(isBillable({ priceXaf: null, invoiceId: null, status: "submitted" })).toBe(false);
    expect(isBillable({ priceXaf: 100, invoiceId: null, status: "in_progress" })).toBe(true);
    expect(isBillable({ priceXaf: 100, invoiceId: 3, status: "delivered" })).toBe(false);
    expect([statusAfterPartnerReply(true), statusAfterPartnerReply(false)]).toEqual(["in_progress", "submitted"]);
  });
  it("une pièce à corriger redevient manquante, et le vrai type de fichier est lu", () => {
    expect(missingStarterDocuments("evisa", [{ documentType: "passport", status: "to_fix" }, { documentType: "photo", status: "received" }])).toEqual(["passport"]);
    expect(sniffUploadMime(Buffer.from("%PDF-1.7"))).toBe("application/pdf");
    expect(sniffUploadMime(Buffer.from("<html>"))).toBeNull();
  });
});

describe("contrat et protocole", () => {
  const text = (kind: "visa_contract" | "visa_protocol", full: boolean) => buildConventionText({
    kind, reference: "REF", issuedAt: new Date("2026-12-26T00:00:00Z"), provider: partnershipProvider(),
    party: { name: "Agence Exemple", country: "Cameroun", representativeName: "Responsable Exemple", representativeRole: "Direction", email: "contact@agence.example", ...(full ? { city: "Douala", legalRegistration: "registre fourni", taxId: "identifiant fourni" } : {}) },
    terms: { termMonths: 12, noticeDays: 30, financialTerms: kind === "visa_contract" ? visaContractFinancialTerms(GRID) : "Aucun paiement." },
  });
  const issue = (value: string) => conventionIssueProblem({ text: value, contactEmail: "contact@agence.example", contactName: "Responsable Exemple", partyName: "Agence Exemple", termMonths: 12, noticeDays: 30 });
  it("le contrat complet peut partir et reprend les prix validés ; une identité incomplète bloque l'envoi", () => {
    const contract = text("visa_contract", true);
    expect(contract.replace(/[\u00A0\u202F]/g, " ")).toContain("150 000");
    expect(issue(contract)).toBeNull();
    expect(issue(text("visa_contract", false))).not.toBeNull();
    expect(issue(text("visa_protocol", true))).toBeNull();
  });
  it("chaque document garde trois déclarations, avec son propre nom", () => {
    for (const kind of CONVENTION_KINDS) expect(conventionDeclarations(kind)).toHaveLength(3);
    expect(conventionDeclarations("visa_contract").join(" ")).not.toContain("convention");
  });
});

describe("traitement demandé par le candidat", () => {
  it("impose un message quand le candidat doit agir ou reçoit le résultat", () => {
    expect(processingTransitionProblem("submitted", "in_review", "")).toBeNull();
    expect(processingTransitionProblem("in_review", "needs_info", "court")).toContain("compléter");
    expect(processingTransitionProblem("in_review", "completed", "")).toContain("résultat");
    expect(processingTransitionProblem("submitted", "completed", "Tout est conforme.")).toContain("ne peut pas passer");
    expect(PROCESSING_STATUSES.map(processingStepIndex)).toEqual([0, 1, 1, 2]);
  });
});

describe("câblage et accès", () => {
  it("chaque procédure d'équipe exige une session, chaque procédure du partenaire vérifie son lien", () => {
    const router = read("server/routers/visaPartners.ts");
    const blocks = router.slice(router.indexOf("export const visaPartnersRouter")).split(/\n {2}(?=(?:admin|space)\w*: publicProcedure)/).slice(1);
    expect(blocks.length).toBeGreaterThan(18);
    for (const block of blocks) expect(block, block.slice(0, 40)).toContain(block.startsWith("admin") ? "requireValidAdminSession(input.sessionToken)" : "partnerFromToken(ctx, input.token");
  });
  it("tarifs, factures et règlements sont réservés aux rôles qui gèrent les paiements", () => {
    for (const name of ["adminSaveRateGrid", "adminIssueInvoice", "adminCancelInvoice", "adminRecordPayment", "adminVoidPayment"]) expect(PROCEDURE_PERMISSIONS[`visaPartners.${name}`]).toBe("payments.manage");
  });
  it("les cloches mènent au bon écran et la page du partenaire reste privée", () => {
    expect(resolveAdminNotificationTarget({ type: "new_document", relatedId: "visa_dossier-4" })).toEqual({ kind: "page", href: "/admin?tab=partners" });
    expect(resolveAdminNotificationTarget({ type: "new_document", relatedId: "processing-7" })).toEqual({ kind: "account", accountId: 7 });
    expect(read("server/publicPrerender.ts").split("\n").find((item) => item.includes('"/partenariat/dossiers"'))).toContain("privateShell(");
    expect(read("server/services/purgeCandidateAccount.ts")).toContain("deleteProcessingRequests(db, candidateId)");
  });
});
