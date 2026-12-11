// @vitest-environment jsdom
import React from "react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";

(globalThis as any).React = React;

import { computeNextStep, type NextStepInput } from "@/lib/nextStep";
import NextStepCard from "@/components/NextStepCard";
import {
  PASSPORT_RENEWAL_MAX_REMINDERS,
  PASSPORT_RENEWAL_MIN_DAYS_BETWEEN,
  buildPassportRenewalEmail,
  buildPassportRenewalWhatsApp,
  parseRenewalNoticeState,
  passportRenewalNoticeKey,
  passportRenewalSentence,
  planPassportRenewalReminder,
} from "@shared/passportRenewalReminder";
import { GENERAL_THREAD, inheritedDossierRef, messagesForThread, normalizeDossierRef } from "@shared/messageDossierThreads";
import { dossierJourneyStepLabels, describeDossierProgress } from "@shared/dossierProgress";
import { tuitionLabel } from "@shared/studyCatalog";

const read = (path: string) => readFileSync(resolve(import.meta.dirname, "..", path), "utf8").replace(/\r\n/g, "\n");
const base: NextStepInput = { evaluationRequired: false, agreementSignatureRequired: false };
const NOW = new Date("2026-12-10T10:00:00Z");
const DAY = 24 * 60 * 60 * 1000;

describe("barre de progression + prochaine action", () => {
  it("affiche l'étape, les segments du parcours, la suite et les pièces reçues dans la même carte que l'action", () => {
    const step = computeNextStep({ ...base, checklist: { total: 6, missing: 2, replace: 0, firstMissingLabel: "Passeport" } });
    render(<NextStepCard step={step} onAct={() => {}} progress={{ stepNumber: 3, stepCount: 5, stepLabel: "Pièces", nextStepLabel: "Dépôt", percent: 40, stepLabels: ["A", "B", "Pièces", "Dépôt", "E"], checklist: { received: 4, total: 6 } }} />);
    expect(screen.getByTestId("next-step-progress").textContent).toContain("étape 3 sur 5");
    expect(screen.getByText("Dépôt")).toBeTruthy();
    expect(screen.getByTestId("next-step-progress-checklist").textContent).toContain("4/6");
    const segments = screen.getByRole("progressbar").querySelectorAll("li");
    expect(Array.from(segments).map((item) => item.getAttribute("data-state"))).toEqual(["done", "done", "current", "todo", "todo"]);
    expect(screen.getByTestId("next-step-action").textContent).toContain("Envoyer mes documents");
  });

  it("sans étape connue (dossier refusé), pas de barre ; sans progress, la carte reste celle d'avant", () => {
    const step = computeNextStep(base);
    const { container } = render(<NextStepCard step={step} onAct={() => {}} progress={{ stepNumber: null, stepCount: 5, stepLabel: null, nextStepLabel: null, percent: 0 }} />);
    expect(container.querySelector("[data-testid='next-step-progress']")).toBeNull();
  });

  it("les intitulés des segments viennent du même parcours que « Étape N sur M »", () => {
    const input = { destination: "Canada", visaType: "travail", procedureLabel: "travail" };
    expect(dossierJourneyStepLabels(input).length).toBe(describeDossierProgress(input).stepCount);
  });

  it("l'espace client passe l'avancement à la carte (pas pendant l'évaluation obligatoire)", () => {
    const page = read("client/src/pages/EvaluationSpace.tsx");
    expect(page).toMatch(/<NextStepCard[\s\S]*progress=\{evaluationRequired \? null : \{[\s\S]*dossierJourneyStepLabels/);
  });
});

describe("rappels passeport à renouveler", () => {
  it("prochaine action « Renouvelez votre passeport » avant les pièces de la checklist", () => {
    const step = computeNextStep({ ...base, passportRenewal: { status: "expired", message: passportRenewalSentence("expired", "2026-11-30") }, checklist: { total: 6, missing: 2, replace: 0 } });
    expect(step.id).toBe("passport-renewal");
    expect(step.title).toBe("Renouvelez votre passeport");
    expect(step.description).toContain("30/11/2026");
    expect(step.action).toEqual({ kind: "section", section: "documents" });
    expect(computeNextStep({ ...base, passportRenewal: { status: "too_short", message: "x" } }).title).toBe("Pensez à renouveler votre passeport");
  });

  it("au plus 2 rappels par passeport et par statut, espacés de 14 jours, arrêt sur désinscription", () => {
    const empty = parseRenewalNoticeState(null);
    expect(planPassportRenewalReminder({ status: "expired", state: empty, optedOut: false }, NOW)).toMatchObject({ due: true, stage: 1 });
    expect(planPassportRenewalReminder({ status: "ok", state: empty, optedOut: false }, NOW).due).toBe(false);
    expect(planPassportRenewalReminder({ status: "unknown", state: empty, optedOut: false }, NOW).due).toBe(false);
    expect(planPassportRenewalReminder({ status: "expired", state: empty, optedOut: true }, NOW).due).toBe(false);
    const once = { count: 1, lastAt: new Date(NOW.getTime() - (PASSPORT_RENEWAL_MIN_DAYS_BETWEEN - 1) * DAY).toISOString() };
    expect(planPassportRenewalReminder({ status: "too_short", state: once, optedOut: false }, NOW).due).toBe(false);
    const later = { count: 1, lastAt: new Date(NOW.getTime() - PASSPORT_RENEWAL_MIN_DAYS_BETWEEN * DAY).toISOString() };
    expect(planPassportRenewalReminder({ status: "too_short", state: later, optedOut: false }, NOW)).toMatchObject({ due: true, stage: 2 });
    expect(planPassportRenewalReminder({ status: "expired", state: { count: PASSPORT_RENEWAL_MAX_REMINDERS, lastAt: null }, optedOut: false }, NOW).due).toBe(false);
    expect(passportRenewalNoticeKey(123456, "too_short").length).toBeLessThanOrEqual(100);
  });

  it("e-mail et WhatsApp : la date saisie, le lien de dépôt, la désinscription, aucun délai consulaire inventé", () => {
    const email = buildPassportRenewalEmail({ fullName: "Awa <b>", status: "too_short", expiryDate: "2027-02-01", stage: 2, siteUrl: "https://example.test/", whatsappNumber: "237600000000", whatsappDisplay: "+237", stopUrl: "https://example.test/stop" });
    expect(email.subject).toMatch(/^Votre passeport/);
    expect(email.html).toContain("01/02/2027");
    expect(email.html).toContain("https://example.test/mon-espace?section=documents");
    expect(email.html).toContain("https://example.test/stop");
    expect(email.html).toContain("dernier rappel");
    expect(email.html).not.toContain("<b>");
    expect(email.html).not.toMatch(/\b\d+ mois\b/);
    const wa = buildPassportRenewalWhatsApp({ candidateName: "Awa", status: "expired", expiryDate: "2026-11-30", clientSpaceUrl: "https://example.test/mon-espace" });
    expect(wa).toContain("30/11/2026");
    expect(wa).toContain("https://example.test/mon-espace?section=documents");
  });

  it("branché sur la tâche quotidienne existante, sur la même liste que l'alerte équipe, sans lire le scan", () => {
    const job = read("server/scheduled/documentReminderJob.ts");
    expect(job).toContain("runPassportRenewalReminders(db, { dryRun })");
    const runner = read("server/scheduled/passportRenewalReminders.ts");
    expect(runner).toContain("loadPassportAlerts(db, now)");
    expect(runner).toContain("reminderOptOutKey(email)");
    expect(runner).toMatch(/if \(options\.dryRun\) \{[\s\S]*continue;/);
    const space = read("server/routers/clientSpace.ts");
    expect(space).toMatch(/myPassportValidity:[\s\S]*parsePassportIdentity\(latest\?\.extractedData\)/);
  });
});

describe("messagerie par dossier", () => {
  const messages = [
    { id: 1, senderRole: "candidate", dossierRef: "3M-A" },
    { id: 2, senderRole: "advisor", dossierRef: "3M-A" },
    { id: 3, senderRole: "advisor", dossierRef: null },
    { id: 4, senderRole: "candidate", dossierRef: "3M-B" },
  ];

  it("un fil = messages du dossier + messages généraux ; « Tous » = tout", () => {
    expect(messagesForThread(messages, null).map((m) => m.id)).toEqual([1, 2, 3, 4]);
    expect(messagesForThread(messages, "3M-A").map((m) => m.id)).toEqual([1, 2, 3]);
    expect(messagesForThread(messages, "3M-B").map((m) => m.id)).toEqual([3, 4]);
    expect(messagesForThread(messages, GENERAL_THREAD).map((m) => m.id)).toEqual([3]);
  });

  it("la réponse de l'équipe reprend le dossier du dernier message du candidat", () => {
    expect(inheritedDossierRef(messages)).toBe("3M-B");
    expect(inheritedDossierRef(messages.slice(0, 3))).toBe("3M-A");
    expect(inheritedDossierRef([{ id: 9, senderRole: "candidate", dossierRef: null }])).toBeNull();
    expect(inheritedDossierRef([])).toBeNull();
  });

  it("numéro de dossier contrôlé ; envoi refusé pour un dossier qui n'est pas au candidat", () => {
    expect(normalizeDossierRef(" 3M-2026-0042 ")).toBe("3M-2026-0042");
    expect(normalizeDossierRef("x")).toBeNull();
    expect(normalizeDossierRef("3M'; DROP")).toBeNull();
    const router = read("server/routers/candidate.ts");
    expect(router).toMatch(/requestedRef[\s\S]*candidateMessageDossierOptions\(db, \{ id: ctx\.candidate\.id, email: ctx\.candidate\.email \}\)[\s\S]*n’est pas rattaché à votre compte/);
    expect(router).toContain("dossierRef: dossierTags.get(message.id) ?? null");
  });

  it("table additive créée au premier usage, réponses de l'équipe rattachées sans changer les écrans admin", () => {
    const store = read("server/services/candidateMessageDossiers.ts");
    expect(store).toContain("CREATE TABLE IF NOT EXISTS candidate_message_dossiers");
    expect(read("server/routers/adminCandidateManagement.ts")).toContain("inheritDossierForAdvisorReply(db, { candidateId, messageId");
    expect(read("server/routers/admin.ts")).toContain("inheritDossierForAdvisorReply(db, { candidateId: candidateRecord.id, messageId: advisorMessageId })");
  });
});

describe("anglais : vitrine des programmes et formulaire d'admission", () => {
  it("scolarité en anglais sur la page anglaise, inchangée en français", () => {
    const fee = { amount: 12500, currency: "EUR", period: "year" as const, academicYear: "2026-2027", checkedAt: NOW };
    expect(tuitionLabel(fee, NOW)).toContain("par an · année 2026-2027 · indicatif");
    expect(tuitionLabel(fee, NOW, "en")).toContain("EUR per year · academic year 2026-2027 · indicative");
  });

  it("la vitrine demande la version anglaise et le formulaire garde les valeurs françaises enregistrées", () => {
    const showcase = read("client/src/components/StudyOpportunities.tsx");
    expect(showcase).toContain('partnerShowcase.useQuery(en ? { locale: "en" } : undefined');
    expect(showcase).toContain('t("Demander l\'admission", "Request admission")');
    const dialog = read("client/src/components/AdmissionRequestDialog.tsx");
    expect(dialog).toContain("<option key={item} value={item}>{en ? STUDY_EDUCATION_LEVEL_LABELS_EN[item] : item}</option>");
    expect(dialog).toContain("ADMISSION_REQUEST_CONSENT_TEXT_EN");
    expect(read("server/routers/studyCatalog.ts")).toContain('publishedSchoolsView(db, institutions, input?.locale ?? "fr")');
  });
});
