import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { buildDocumentsRelanceMessage, buildFollowUpAlerts, buildUniversityRelanceEmail, mailtoLink, type FollowUpDossierInput } from "../shared/followUpAlerts";
import { completenessDocumentMatches, computeDossierCompleteness, completenessTone } from "../shared/dossierCompleteness";
import { buildDossierJournal, journalKind, journalKindCounts } from "../shared/dossierJournal";
import { containsContactDetails, MESSAGE_TEMPLATE_SCOPES } from "../shared/messageTemplateScopes";

const root = resolve(import.meta.dirname, "..");
const read = (path: string) => readFileSync(resolve(root, path), "utf8");
const now = new Date("2026-12-10T12:00:00Z");
const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000);
const dossier = (over: Partial<FollowUpDossierInput>): FollowUpDossierInput => ({
  ref: "online_1", reference: "3M-2026-0001", fullName: "Awa Ndiaye", status: "en_attente_documents", destination: "Canada",
  createdAt: daysAgo(40), lastStatusAt: daysAgo(20), updatedAt: daysAgo(20), missingDocuments: [], ...over,
});

describe("alertes de relance", () => {
  it("signale un dossier qui attend des pièces depuis N jours, avec la vraie liste des pièces", () => {
    const { alerts, counts } = buildFollowUpAlerts({ now, staleDays: 7, studyApplications: [], dossiers: [dossier({ missingDocuments: ["Passeport valide", "Photo d’identité", "Passeport valide"] })] });
    expect(counts.missing_documents).toBe(1);
    expect(alerts[0]).toMatchObject({ kind: "missing_documents", ref: "online_1", idleDays: 20, missingDocuments: ["Passeport valide", "Photo d’identité"] });
  });

  it("ne signale ni un dossier récent, ni un dossier clos, ni un dossier qui n'attend rien, ni un dépôt récent du candidat", () => {
    const { alerts } = buildFollowUpAlerts({ now, staleDays: 7, studyApplications: [], dossiers: [
      dossier({ ref: "online_2", lastStatusAt: daysAgo(2), updatedAt: daysAgo(2), missingDocuments: ["Passeport"] }),
      dossier({ ref: "online_3", status: "visa_approuve", missingDocuments: ["Passeport"] }),
      dossier({ ref: "online_4", status: "soumis_agences" }),
      dossier({ ref: "online_5", missingDocuments: ["Passeport"], lastDocumentActivityAt: daysAgo(1) }),
    ] });
    expect(alerts).toEqual([]);
  });

  it("signale une candidature études sans réponse de l'établissement, la plus ancienne d'abord", () => {
    const study = { candidateId: 7, candidateName: "Jean Mballa", institutionName: "Université X", programName: "Master Data", intakeLabel: "Septembre 2027", institutionReference: null, submittedAt: daysAgo(30) };
    const { alerts, counts } = buildFollowUpAlerts({ now, staleDays: 14, dossiers: [dossier({ missingDocuments: ["Passeport"] })], studyApplications: [
      { ...study, applicationId: 5, status: "submitted_to_institution", lastStatusAt: daysAgo(30) },
      { ...study, applicationId: 6, status: "submitted_to_institution", lastStatusAt: daysAgo(3) },
      { ...study, applicationId: 8, status: "offer_conditional", lastStatusAt: daysAgo(60) },
    ] });
    expect(counts).toEqual({ missing_documents: 1, university_pending: 1 });
    expect(alerts[0]).toMatchObject({ kind: "university_pending", ref: "account_7", relanceKey: "study_5", idleDays: 30 });
  });

  it("messages de relance : pièces listées, sans liste un rappel poli ; à l'université jamais de coordonnées du candidat", () => {
    const listed = buildDocumentsRelanceMessage({ fullName: "Awa Ndiaye", reference: "3M-2026-0001", destination: "Canada", missingDocuments: ["Passeport valide"] }, "https://x.test/mon-espace");
    expect(listed).toContain("Bonjour Awa Ndiaye,");
    expect(listed).toContain("• Passeport valide");
    expect(listed).toContain("votre dossier 3M-2026-0001");
    expect(buildDocumentsRelanceMessage({ fullName: "Awa Ndiaye", reference: "COMPTE-00012", destination: null, missingDocuments: [] })).toContain("attend encore des pièces");
    const email = buildUniversityRelanceEmail({ fullName: "Jean Mballa", idleDays: 20, study: { applicationId: 5, institutionName: "U", programName: "Master Data", intakeLabel: "Sept. 2027", institutionReference: "AB-12" } }, "en");
    expect(email.subject).toContain("Jean Mballa");
    expect(email.body).toContain("your reference AB-12");
    expect(containsContactDetails(email.body)).toBe(false);
    expect(buildUniversityRelanceEmail({ fullName: "J", idleDays: 1, study: null }, "fr").body).toContain("Madame, Monsieur");
    expect(mailtoLink("admissions@univ.test", "Sujet", "Corps")).toBe("mailto:admissions@univ.test?subject=Sujet&body=Corps");
    expect(mailtoLink("pas une adresse", "S", "C")).toBe("mailto:?subject=S&body=C");
  });

  it("le panneau d'alertes est dans la liste des candidatures et réutilise la relance WhatsApp et l'e-mail de pièces de la 360", () => {
    expect(read("client/src/pages/CandidatesManager.tsx")).toContain("<FollowUpAlertsPanel />");
    const panel = read("client/src/components/FollowUpAlertsPanel.tsx");
    expect(panel).toContain("sendCandidate360DocumentReminder");
    expect(panel).toContain("useLogRelance");
    expect(read("server/routers.ts")).toContain("followUpAlerts: followUpAlertsRouter");
    // l'adresse e-mail du candidat ne sort jamais du serveur
    expect(read("server/routers/followUpAlerts.ts")).not.toMatch(/email:\s*(applications|agencyDossiers|candidates)\.email/);
  });
});

describe("score de complétude", () => {
  it("compte les pièces déposées sur la grille pays + procédure ; une pièce seulement demandée n'est pas reçue", () => {
    const empty = computeDossierCompleteness({ destination: "Canada", procedureType: "travail" })!;
    expect(empty.percent).toBe(0);
    expect(empty.total).toBeGreaterThan(0);
    expect(empty.missing.length).toBe(empty.total);
    const pendingOnly = computeDossierCompleteness({ destination: "Canada", procedureType: "travail", requirements: [{ documentType: "Passeport valide", status: "pending" }] })!;
    expect(pendingOnly.done).toBe(0);
    const withPassport = computeDossierCompleteness({ destination: "Canada", procedureType: "travail", candidateFiles: [{ fileType: "passeport", fileName: "Passeport valide.pdf", status: "verified" }] })!;
    expect(withPassport.done).toBeGreaterThanOrEqual(1);
    expect(withPassport.verified).toBeGreaterThanOrEqual(1);
    expect(withPassport.percent).toBe(Math.round((withPassport.done / withPassport.total) * 100));
  });

  it("une pièce refusée est « à remplacer » et le dossier n'est jamais « complet » tant qu'elle reste", () => {
    const value = computeDossierCompleteness({ destination: "Canada", procedureType: "travail", caseDocuments: [{ documentType: "Passeport valide", fileName: "p.pdf", reviewStatus: "correction_required" }] })!;
    expect(value.toReplace).toContain("Passeport valide");
    expect(completenessTone(100, 1)).not.toBe("complete");
    expect(completenessTone(100, 0)).toBe("complete");
    expect(completenessDocumentMatches({ requirements: [{ documentType: "A", status: "pending" }, { documentType: "B", status: "approved" }] })).toHaveLength(1);
  });

  it("la liste affiche la complétude sous le statut, calculée par le serveur pour la page affichée", () => {
    expect(read("client/src/pages/CandidatesManager.tsx")).toContain("<CompletenessBadge value={completeness.data?.[String(candidate.id)]}");
    expect(read("server/routers/adminCandidateManagement.ts")).toContain("listCompleteness: publicProcedure");
  });
});

describe("journal d'activité du dossier", () => {
  it("classe chaque action : validation, refus, envoi, statut, pièce", () => {
    expect(journalKind("candidate_file_approved")).toBe("validation");
    expect(journalKind("requirement_rejected")).toBe("refus");
    expect(journalKind("candidate_file_rejected")).toBe("refus");
    expect(journalKind("candidate_whatsapp_relance")).toBe("envoi");
    expect(journalKind("documents_reminder_sent")).toBe("envoi");
    expect(journalKind("workflow_updated")).toBe("statut");
    expect(journalKind("requirement_added")).toBe("piece");
    expect(journalKind("document_status_changed", "verified")).toBe("validation");
    expect(journalKind("document_status_changed", "rejected")).toBe("refus");
  });

  it("fusionne l'activité du dossier et les statuts, sans doublon de statut à la même seconde", () => {
    const entries = buildDossierJournal(
      [{ id: 1, action: "candidate_file_approved", adminEmail: "a@3m.test", details: '{"note":"passeport — p.pdf"}', createdAt: "2026-12-01T10:00:00Z" }],
      [],
      60,
      [
        { id: "case-1", at: "2026-12-02T10:00:00Z", actor: "b@3m.test", label: "Relance des pièces envoyée par e-mail", detail: "Relance envoyée pour 2 document(s) manquant(s).", kind: "envoi" },
        { id: "status-1", at: "2026-12-03T10:00:00.100Z", actor: "b@3m.test", label: "Statut du dossier modifié", detail: "Payé → Documents attendus", kind: "statut" },
        { id: "agency-1", at: "2026-12-03T10:00:00.900Z", actor: "b@3m.test", label: "Statut du dossier modifié", detail: "Payé → Documents attendus", kind: "statut" },
      ],
    );
    expect(entries.map((entry) => entry.id)).toEqual(["status-1", "case-1", "audit-1"]);
    expect(entries[2]).toMatchObject({ label: "Pièce validée", detail: "passeport — p.pdf", kind: "validation" });
    expect(journalKindCounts(entries)).toMatchObject({ validation: 1, envoi: 1, statut: 1 });
  });

  it("la validation et le refus d'une pièce du candidat laissent une trace nominative", () => {
    const admin = read("server/routers/admin.ts");
    expect(admin).toContain('action: "candidate_file_approved"');
    expect(admin).toContain('action: "candidate_file_rejected"');
    expect(read("server/services/dossierJournal.ts")).toContain("caseActivityLogs");
  });
});

describe("modèles employeurs et universités", () => {
  it("deux nouvelles familles de modèles, avec migration additive et garde automatique", () => {
    expect(MESSAGE_TEMPLATE_SCOPES).toEqual(expect.arrayContaining(["employer_message", "university_message"]));
    const migration = read("drizzle/0102_message_template_partner_scopes.sql");
    expect(migration).toContain("'employer_message','university_message'");
    expect(read("drizzle/richTextSchema.ts").match(/"university_message"/g)).toHaveLength(2);
    expect(read("server/routers/richTextTemplatesRouter.ts")).toContain("await ensureTemplateScopes(db);");
  });

  it("garde-fou employeur : bloque e-mail et téléphone, laisse passer les références de dossier et les coordonnées de 3M", () => {
    expect(containsContactDetails("Contact : awa.ndiaye@gmail.com")).toBe(true);
    expect(containsContactDetails("Appelez le +237 6 99 12 34 56")).toBe(true);
    expect(containsContactDetails("Profil 3M-2026-0001, rentrée 2027")).toBe(false);
    expect(containsContactDetails("Écrivez à hello@3mtravelagency.com ou au +237 698 104 832")).toBe(false);
    const dialog = read("client/src/components/PartnerMessageDialog.tsx");
    expect(dialog).toContain('audience === "employer_message" && containsContactDetails(plain)');
    expect(dialog).toContain('{ dossier: variables.dossier, destination: variables.destination }');
    expect(read("client/src/components/Candidate360Workspace.tsx")).toContain("<PartnerMessageDialog");
  });
});
