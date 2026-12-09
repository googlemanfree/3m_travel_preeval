import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { buildAccessDecisionEmail } from "./services/partnerAccessDecision";

const root = resolve(import.meta.dirname, "..");
const portal = readFileSync(resolve(root, "server/routers/placementPortal.ts"), "utf8").replace(/\r\n/g, "\n");
const review = portal.slice(portal.indexOf("adminReviewAccessRequest:"), portal.indexOf("adminCreateOrganization:"));

describe("Inscription employeur / agence : l'organisation est prévenue de la décision de 3M", () => {
  it("validation et refus envoient un e-mail ; la mise en examen n'en envoie pas", () => {
    expect(review).toContain('sendAccessDecisionEmail({ decision: "rejected"');
    expect(review).toContain('sendAccessDecisionEmail({ decision: "approved"');
    const underReview = review.slice(review.indexOf('input.decision === "under_review"'), review.indexOf('input.decision === "rejected"'));
    expect(underReview).not.toContain("sendAccessDecisionEmail");
  });

  it("l'e-mail de validation ne contient jamais de mot de passe ni la note interne", () => {
    const mail = buildAccessDecisionEmail({ decision: "approved", legalName: "Acier Nord SA", contactFullName: "Marie Dupont", organizationType: "employer" });
    expect(mail.subject).toContain("validée");
    expect(mail.html).toContain("Acier Nord SA");
    expect(mail.html).toContain("employeur vérifié");
    expect(mail.html).toContain("Bonjour Marie");
    expect(mail.html).toContain("/employeurs?tab=login");
    expect(review).not.toMatch(/sendAccessDecisionEmail\([^)]*(temporaryPassword|reviewNote)/);
  });

  it("le refus reste courtois, sans motif interne, et l'agence de placement est bien nommée", () => {
    const mail = buildAccessDecisionEmail({ decision: "rejected", legalName: "Agence <Test>", contactFullName: "Paul", organizationType: "placement_partner" });
    expect(mail.html).toContain("ne pouvons pas donner suite");
    expect(mail.html).toContain("Agence &lt;Test&gt;");
    const approved = buildAccessDecisionEmail({ decision: "approved", legalName: "X", contactFullName: "P", organizationType: "placement_partner" });
    expect(approved.html).toContain("agence de placement vérifiée");
  });
});
