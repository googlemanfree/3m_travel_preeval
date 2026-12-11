import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  BANK_STATEMENT_SOON_DAYS,
  bankStatementSentence,
  bankValidityLabel,
  bankValidityStatus,
  buildBankStatementEmail,
  buildBankStatementWhatsApp,
  buildTeamBankDigest,
  isBankStatementLabel,
  planBankNotice,
  validateBankValidityInput,
} from "../shared/bankStatementValidity";
import { isReportDay, renderWeeklyReportText, type WeeklyReport } from "../shared/weeklyReport";

const NOW = new Date("2026-12-10T09:00:00Z");

describe("relevés bancaires : reconnaissance de la pièce", () => {
  it("reconnaît les intitulés de relevé bancaire et de justificatif de fonds", () => {
    for (const label of ["Relevé bancaire", "Relevés bancaires des 3 derniers mois", "Justificatif de ressources", "Justificatif de fonds", "bank_statement", "Bank statement", "Extrait de compte", "Attestation de solde", "Proof of funds"]) {
      expect(isBankStatementLabel(label), label).toBe(true);
    }
  });
  it("n'confond jamais avec un relevé de notes ni une autre pièce", () => {
    for (const label of ["Relevé de notes", "Relevés de notes du baccalauréat", "Passeport", "CV", "Justificatif de domicile", "", null]) {
      expect(isBankStatementLabel(label as string), String(label)).toBe(false);
    }
  });
});

describe("relevés bancaires : saisie de la date", () => {
  it("accepte une date cohérente, avec ou sans période couverte", () => {
    expect(validateBankValidityInput({ validUntil: "2027-01-31" }, NOW)).toBeNull();
    expect(validateBankValidityInput({ validUntil: "2027-01-31", periodStart: "2026-09-01", periodEnd: "2026-11-30" }, NOW)).toBeNull();
    // Déjà passée : acceptée (pièce périmée à remplacer, l'alerte « expiré » partira).
    expect(validateBankValidityInput({ validUntil: "2026-11-01" }, NOW)).toBeNull();
  });
  it("refuse les dates impossibles ou incohérentes", () => {
    expect(validateBankValidityInput({ validUntil: "2027-02-30" }, NOW)).toMatch(/invalide/);
    expect(validateBankValidityInput({ validUntil: "31/01/2027" }, NOW)).toMatch(/invalide/);
    expect(validateBankValidityInput({ validUntil: "2030-01-01" }, NOW)).toMatch(/trop lointaine/);
    expect(validateBankValidityInput({ validUntil: "2027-01-31", periodStart: "2026-11-30", periodEnd: "2026-09-01" }, NOW)).toMatch(/commence après sa fin/);
    expect(validateBankValidityInput({ validUntil: "2026-10-01", periodStart: "2026-09-01", periodEnd: "2026-11-30" }, NOW)).toMatch(/précède la fin/);
    expect(validateBankValidityInput({ validUntil: "2027-01-31", periodEnd: "2026-12-20" }, NOW)).toMatch(/futur/);
  });
});

describe("relevés bancaires : état et alertes", () => {
  it("calcule l'état à partir de la date saisie", () => {
    expect(bankValidityStatus("2027-01-31", NOW)).toEqual({ status: "ok", daysLeft: 52 });
    expect(bankValidityStatus("2026-12-24", NOW)).toEqual({ status: "soon", daysLeft: 14 });
    expect(bankValidityStatus("2026-12-10", NOW)).toEqual({ status: "soon", daysLeft: 0 });
    expect(bankValidityStatus("2026-12-09", NOW)).toEqual({ status: "expired", daysLeft: -1 });
    expect(bankValidityStatus("n'importe quoi", NOW)).toBeNull();
    expect(BANK_STATEMENT_SOON_DAYS).toBe(14);
  });
  it("étiquettes lisibles pour l'équipe", () => {
    expect(bankValidityLabel("2027-01-31", NOW)).toBe("Valable jusqu'au 31/01/2027");
    expect(bankValidityLabel("2026-12-20", NOW)).toBe("Expire dans 10 j (20/12/2026)");
    expect(bankValidityLabel("2026-12-10", NOW)).toBe("Expire aujourd'hui (10/12/2026)");
    expect(bankValidityLabel("2026-12-01", NOW)).toBe("Expiré depuis le 01/12/2026");
  });
  it("prévient une seule fois par étape, jamais en arrière", () => {
    expect(planBankNotice({ validUntil: "2027-01-31", lastStage: null }, NOW)).toEqual({ due: false, stage: null });
    expect(planBankNotice({ validUntil: "2026-12-20", lastStage: null }, NOW)).toEqual({ due: true, stage: "soon" });
    expect(planBankNotice({ validUntil: "2026-12-20", lastStage: "soon" }, NOW)).toEqual({ due: false, stage: "soon" });
    expect(planBankNotice({ validUntil: "2026-12-01", lastStage: "soon" }, NOW)).toEqual({ due: true, stage: "expired" });
    expect(planBankNotice({ validUntil: "2026-12-01", lastStage: "expired" }, NOW)).toEqual({ due: false, stage: "expired" });
    // Saisi déjà expiré : seule l'alerte « expiré » part.
    expect(planBankNotice({ validUntil: "2026-12-01", lastStage: null }, NOW)).toEqual({ due: true, stage: "expired" });
  });
});

describe("relevés bancaires : messages", () => {
  it("phrase candidat sans durée inventée, avec la date saisie", () => {
    expect(bankStatementSentence("soon", "2026-12-20")).toBe("Votre relevé bancaire arrive en fin de validité le 20/12/2026. Pensez à demander dès maintenant un relevé récent à votre banque.");
    expect(bankStatementSentence("expired", "2026-12-01", "Justificatif de ressources")).toContain("Votre pièce « Justificatif de ressources » n'est plus à jour depuis le 01/12/2026");
    expect(bankStatementSentence("soon", "2026-12-20")).not.toMatch(/\d+\s*(jours|mois)/);
  });
  it("e-mail candidat : échappé, lien de dépôt, lien de désinscription", () => {
    const mail = buildBankStatementEmail({ fullName: "<b>Awa</b>", stage: "expired", validUntil: "2026-12-01", siteUrl: "https://www.3mtravelagency.com/", whatsappNumber: "237698104832", whatsappDisplay: "+237 698 104 832", stopUrl: "https://www.3mtravelagency.com/api/reminders/stop?e=a&t=b" });
    expect(mail.subject).toBe("Votre relevé bancaire — à remplacer");
    expect(mail.html).not.toContain("<b>Awa</b>");
    expect(mail.html).toContain("&lt;b&gt;Awa&lt;/b&gt;");
    expect(mail.html).toContain("https://www.3mtravelagency.com/mon-espace?section=documents");
    expect(mail.html).toContain("Ne plus recevoir ces rappels");
  });
  it("WhatsApp candidat", () => {
    const text = buildBankStatementWhatsApp({ candidateName: "Awa", stage: "soon", validUntil: "2026-12-20", clientSpaceUrl: "https://www.3mtravelagency.com/mon-espace" });
    expect(text).toContain("20/12/2026");
    expect(text).toContain("https://www.3mtravelagency.com/mon-espace?section=documents");
  });
  it("récapitulatif équipe : expirés puis bientôt, noms échappés, aucune coordonnée", () => {
    const digest = buildTeamBankDigest([
      { candidateName: "Awa Ndiaye", caseNumber: "3M-0042", label: "Relevé bancaire", validUntil: "2026-12-20", stage: "soon" },
      { candidateName: "<script>x</script>", caseNumber: null, label: "Justificatif de fonds", validUntil: "2026-12-01", stage: "expired" },
    ], "https://www.3mtravelagency.com/admin");
    expect(digest.subject).toBe("Relevés bancaires : 1 expiré(s), 1 bientôt");
    expect(digest.text.indexOf("EXPIRÉS")).toBeLessThan(digest.text.indexOf("BIENTÔT"));
    expect(digest.text).toContain("Awa Ndiaye (3M-0042) — Relevé bancaire : expire le 20/12/2026");
    expect(digest.html).not.toContain("<script>");
    expect(digest.html).not.toMatch(/@|\+237/);
  });
});

describe("relevés bancaires : branchements serveur", () => {
  const desk = readFileSync("server/routers/adminCaseDesk.ts", "utf8");
  const job = readFileSync("server/scheduled/documentReminderJob.ts", "utf8");
  const run = readFileSync("server/scheduled/bankStatementExpiryReminders.ts", "utf8");
  const store = readFileSync("server/services/bankStatementValidityStore.ts", "utf8");

  it("la date se saisit à la validation d'une pièce (décision ou dépôt validé) et se contrôle AVANT d'écrire", () => {
    const decision = desk.slice(desk.indexOf("setRequirementStatus:"), desk.indexOf("approveRequirementsBulk:"));
    expect(decision.indexOf("validateBankValidityInput")).toBeGreaterThan(-1);
    expect(decision.indexOf("validateBankValidityInput")).toBeLessThan(decision.indexOf(".update(documentRequirements)"));
    expect(decision).toMatch(/input\.status === "approved" && input\.bankStatementValidity/);
    expect(desk).toMatch(/input\.validate && input\.bankStatementValidity/);
    expect(desk).toMatch(/bankValiditySet:/);
    expect(desk).toMatch(/requirement\.status !== "approved"/);
    expect(desk).toMatch(/bank_statement_validity_set/);
  });
  it("table additive créée au premier usage, aucune migration manuelle", () => {
    expect(store).toMatch(/CREATE TABLE IF NOT EXISTS bank_statement_validity/);
    expect(store).not.toMatch(/ALTER TABLE/);
    // Une nouvelle date remet les alertes à zéro, écrit avant validUntil.
    expect(store.indexOf("candidateNoticeStage = IF(validUntil = VALUES(validUntil)")).toBeLessThan(store.indexOf("validUntil = VALUES(validUntil), periodStart"));
    // Pièce rouverte, rejetée ou dossier clôturé : plus d'alerte.
    expect(store).toMatch(/r\.status = 'approved' AND c\.closedAt IS NULL/);
  });
  it("tourne dans la tâche quotidienne existante, sans masquer le reste, et respecte l'aperçu", () => {
    expect(job).toMatch(/runBankStatementExpiryReminders\(db, \{ dryRun \}\)/);
    expect(job).toMatch(/runWeeklyReport\(db, new Date\(\), \{ wholeMonday: true, dryRun \}\)/);
    expect(run).toMatch(/if \(options\.dryRun\) \{/);
    expect(run).toMatch(/emailAllowed\(db, person\.id, now\)/);
    expect(run).toMatch(/reminderOptOutKey\(email\)/);
    expect(run).toMatch(/BANK_STATEMENT_DAILY_CAP/);
    expect(run).toMatch(/to: BANK_TEAM_EMAIL/);
  });
});

describe("rapport hebdomadaire : dossiers, relances, blocages", () => {
  const base: WeeklyReport = {
    generatedAt: "2026-12-07T09:00:00Z", periodDays: 7,
    registrations: { total: 0, previous: 0, activated: 0, opened: 0, signed: 0 }, biggestLoss: null, bySource: [],
    email: { sent: 0, failed: 0, failureRate: 0, topReason: null },
    blocked: { incoherent: 0, overdueDeadlines: 0, stuck: [] },
  };
  it("affiche les nouvelles rubriques quand elles sont présentes, sans chiffre inventé", () => {
    const text = renderWeeklyReportText({
      ...base,
      dossiers: { open: 12, newThisWeek: 3, byStage: [{ label: "Documents", count: 5 }, { label: "Traitement", count: 7 }] },
      followUps: { staleDays: 7, missingDocuments: 4, universityPending: 1, top: [{ fullName: "Awa Ndiaye", reference: "3M-0042", reason: "Pièces manquantes", idleDays: 12 }], automatic: { documents: 6, passport: 1, bankStatement: 2 } },
      validity: { passportAlerts: 2, bankExpired: 1, bankSoon: 3, bankWithoutDate: 4 },
    });
    expect(text).toContain("DOSSIERS EN COURS : 12 (dont 3 nouveau(x) cette semaine)");
    expect(text).toContain("Documents : 5 · Traitement : 7");
    expect(text).toContain("RELANCES : 4 dossier(s) en attente de pièces et 1 candidature(s) sans réponse d'université depuis 7 j ou plus");
    expect(text).toContain("Awa Ndiaye (3M-0042) — Pièces manquantes, 12 j sans mouvement");
    expect(text).toContain("Rappels automatiques envoyés (7 jours) : 6 pièces manquantes, 1 passeport, 2 relevé bancaire");
    expect(text).toContain("Relevés bancaires : 1 expiré(s), 3 bientôt expiré(s), 4 validé(s) sans date de validité");
  });
  it("une rubrique indisponible est simplement absente", () => {
    const text = renderWeeklyReportText(base);
    expect(text).not.toContain("DOSSIERS EN COURS");
    expect(text).not.toContain("RELANCES");
    expect(text).not.toContain("Relevés bancaires");
  });
  it("la tâche quotidienne envoie le lundi (heure de Douala) à toute heure", () => {
    expect(isReportDay(new Date("2026-12-07T10:00:00Z"))).toBe(true);
    expect(isReportDay(new Date("2026-12-06T23:30:00Z"))).toBe(true); // lundi 0 h 30 à Douala
    expect(isReportDay(new Date("2026-12-07T23:30:00Z"))).toBe(false); // mardi 0 h 30 à Douala
    expect(isReportDay(new Date("2026-12-08T10:00:00Z"))).toBe(false);
  });
  it("par défaut (jamais réglé), le rapport part à l'équipe ; les relances viennent des alertes de relance", () => {
    const service = readFileSync("server/services/weeklyReport.ts", "utf8");
    expect(service).toMatch(/DEFAULT_WEEKLY_REPORT_EMAIL = RECRUITMENT_TEAM_EMAIL/);
    expect(readFileSync("server/services/recruitmentRelay.ts", "utf8")).toMatch(/RECRUITMENT_TEAM_EMAIL = "hello@3mtravelagency\.com"/);
    expect(service).toMatch(/loadFollowUpAlerts\(db, \{ staleDays: DEFAULT_FOLLOW_UP_DAYS/);
    expect(service).toMatch(/if \(options\.dryRun\) return \{ sent: 0, skipped: "aperçu" \}/);
    expect(readFileSync("server/routers/followUpAlerts.ts", "utf8")).toMatch(/loadFollowUpAlerts\(db, \{ staleDays: input\.staleDays \}\)/);
  });
});
