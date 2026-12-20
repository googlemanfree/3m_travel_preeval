import { describe, expect, it } from "vitest";
import { adminNotificationLink, resolveAdminNotificationTarget } from "../shared/adminNotificationLinks";
import { clientNotificationLink } from "../shared/clientNotificationLinks";

const link = (type: string, relatedId: string | null, title = "") => adminNotificationLink(resolveAdminNotificationTarget({ type, relatedId, title }));

describe("cloche admin : chaque alerte mène au bon endroit", () => {
  it("actions et messages du client → compte (résolu en dossier côté serveur)", () => {
    for (const prefix of ["doc", "clarif", "passport", "paycode", "activation", "protocol2", "cinetpay", "msg"]) {
      expect(resolveAdminNotificationTarget({ type: "new_document", relatedId: `${prefix}-42` })).toEqual({ kind: "account", accountId: 42 });
    }
    expect(resolveAdminNotificationTarget({ type: "new_contact_message", relatedId: "satisfaction:7" })).toEqual({ kind: "account", accountId: 7 });
    expect(link("new_contact_message", "msg-42")).toEqual({ href: "/admin?open=account_42", label: "Ouvrir le dossier" });
  });

  it("références de dossier, échéances, bilans", () => {
    expect(link("payment_received", "online_12").href).toBe("/admin?open=online_12");
    expect(link("payment_received", "agency_4").href).toBe("/admin?open=agency_4");
    expect(link("new_document", "deadline:agency:9:3").href).toBe("/admin?open=agency_9");
    expect(link("new_evaluation", "evaluation_decision:40").href).toBe("/admin?open=online_40");
    expect(link("new_evaluation", "evaluation_viewed:41").href).toBe("/admin?open=online_41");
  });

  it("évaluations sans compte → tableau des évaluations", () => {
    expect(link("new_evaluation", "evaluation-5").href).toBe("/admin/ai-evaluations?q=evaluation_5");
    expect(link("new_evaluation", "evaluation_6").href).toBe("/admin/ai-evaluations?q=evaluation_6");
    expect(link("evaluation_review_deadline", "8").href).toBe("/admin/ai-evaluations?q=evaluation_8");
  });

  it("demandes de service et partenaires → leur section", () => {
    expect(link("new_contact_message", "3M-FL-ABC-1234").href).toBe("/admin?tab=flights");
    expect(link("new_contact_message", "DGT-2026-123456").href).toBe("/admin/digital-services");
    expect(link("new_contact_message", "ASR-2026-123456").href).toBe("/admin/insurance-requests");
    expect(link("new_contact_message", "TRM-2026-123456").href).toBe("/admin?tab=tourism");
    expect(link("new_contact_message", "job_application:3").href).toBe("/admin?tab=job-offers");
    expect(link("new_contact_message", "need:3").href).toBe("/admin?tab=partners");
    expect(link("new_contact_message", "universite-2").href).toBe("/admin?tab=partners");
    expect(link("new_contact_message", "stay_request:2").href).toBe("/admin?tab=stay-programs");
    expect(link("new_contact_message", "avis-a@b.c").href).toBe("/admin/customer-reviews");
  });

  it("forme inconnue → section du type, jamais d'erreur", () => {
    expect(link("payment_received", "3M-2026-0001").href).toBe("/admin?tab=payments");
    expect(link("new_contact_message", null, "Paiement manuel à suivre").href).toBe("/admin?tab=payments");
    expect(link("new_contact_message", "12", "Nouvelle inscription partenaire B2B").href).toBe("/admin?tab=partners");
    expect(link("simulator_load_failed", null).href).toBe("/admin?tab=simulator-health");
    expect(link("new_contact_message", "quelque-chose").href).toBe("/admin?tab=inbox");
  });
});

describe("espace client : une notification sans lien mène à la bonne rubrique", () => {
  it("garde le lien enregistré", () => {
    expect(clientNotificationLink({ type: "document_approved", actionUrl: "/mon-espace?section=documents" })).toEqual({ href: "/mon-espace?section=documents", label: "Ouvrir" });
  });
  it("déduit la rubrique du type", () => {
    expect(clientNotificationLink({ type: "document_clarification_requested" })?.href).toBe("/mon-espace?section=documents");
    expect(clientNotificationLink({ type: "agreement_signature_reminder" })?.href).toBe("/mon-espace?section=signatures");
    expect(clientNotificationLink({ type: "admin_message" })?.href).toBe("/mon-espace?section=messages");
    expect(clientNotificationLink({ type: "payment_validated" })?.href).toBe("/mon-espace?section=overview");
    expect(clientNotificationLink({ type: "dossier_step" })?.href).toBe("/mon-espace?section=dossier");
    expect(clientNotificationLink({ type: "new_device_login" })?.href).toBe("/mon-espace?section=profile");
    expect(clientNotificationLink({ type: "evaluation_delivered" })?.href).toBe("/mon-espace?section=overview");
  });
  it("aucun lien inventé pour un type inconnu", () => {
    expect(clientNotificationLink({ type: "autre_chose" })).toBeNull();
    expect(clientNotificationLink({ type: null })).toBeNull();
  });
});
