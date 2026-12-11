import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  OFFICIAL_DEADLINES, buildOfficialDeadlineEmail, buildOfficialDeadlineWhatsApp, buildTeamDeadlineDigest, countDeadlinesByKind, officialDeadlineSentence,
  officialDeadlineState, planOfficialNotice, suggestOfficialDueOn, validateOfficialDeadline,
} from "../shared/officialDeadlines";
import { deadlineState } from "../shared/procedureCircuit";
import { buildCorridorStats, buildWeeklyCountryDigest, type CorridorDossier } from "../shared/corridorStats";
import { renderWeeklyReportText, type WeeklyReport } from "../shared/weeklyReport";

const read = (path: string) => readFileSync(path, "utf8");
const NOW = new Date("2026-12-11T12:00:00Z");
const inDays = (days: number) => new Date(NOW.getTime() + days * 86_400_000).toISOString().slice(0, 10);
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000);

describe("délais officiels : types, calcul indicatif, états", () => {
  it("couvre invitation, visite médicale, biométrie et test de langue, chacun avec son délai d'anticipation", () => {
    expect(Object.keys(OFFICIAL_DEADLINES)).toEqual(["invitation", "medical", "biometrics", "language_test", "other"]);
    for (const def of Object.values(OFFICIAL_DEADLINES)) {
      expect(def.soonDays).toBeGreaterThan(0);
      if (def.earlyDays !== null) expect(def.earlyDays).toBeGreaterThan(def.soonDays);
      expect(def.candidateAction.length).toBeGreaterThan(20);
    }
  });

  it("propose une date à partir de l'événement (règles IRCC), sans jamais l'imposer", () => {
    expect(suggestOfficialDueOn("invitation", "2026-12-01")).toBe("2027-01-30");
    expect(suggestOfficialDueOn("biometrics", "2026-12-01")).toBe("2026-12-31");
    expect(suggestOfficialDueOn("medical", "2026-03-15")).toBe("2027-03-15");
    expect(suggestOfficialDueOn("language_test", "2024-02-29")).toBe("2026-02-28");
    expect(suggestOfficialDueOn("other", "2026-12-01")).toBeNull();
    expect(suggestOfficialDueOn("medical", "31/12/2026")).toBeNull();
    for (const kind of ["invitation", "medical", "biometrics", "language_test"] as const) expect(OFFICIAL_DEADLINES[kind].suggestion?.source).toMatch(/IRCC/);
  });

  it("valide la saisie (date réelle, horizon raisonnable, événement avant l'échéance)", () => {
    expect(validateOfficialDeadline({ kind: "medical", dueOn: "2027-06-01" }, NOW)).toBeNull();
    expect(validateOfficialDeadline({ kind: "medical", dueOn: "2026-02-30" }, NOW)).toMatch(/invalide/);
    expect(validateOfficialDeadline({ kind: "medical", dueOn: "2036-01-01" }, NOW)).toMatch(/trop lointaine/);
    expect(validateOfficialDeadline({ kind: "visa", dueOn: "2027-01-01" }, NOW)).toMatch(/inconnu/);
    expect(validateOfficialDeadline({ kind: "invitation", dueOn: "2027-01-01", eventOn: "2027-02-01" }, NOW)).toMatch(/postérieure/);
    expect(validateOfficialDeadline({ kind: "invitation", dueOn: "2026-11-01" }, NOW)).toBeNull();
  });

  it("l'état dépend du type : un test de langue s'anticipe 90 jours avant, une biométrie 14 jours", () => {
    expect(officialDeadlineState({ dueOn: inDays(80), kind: "language_test" }, NOW).state).toBe("early");
    expect(officialDeadlineState({ dueOn: inDays(25), kind: "language_test" }, NOW).state).toBe("soon");
    expect(officialDeadlineState({ dueOn: inDays(25), kind: "biometrics" }, NOW).state).toBe("later");
    expect(officialDeadlineState({ dueOn: inDays(10), kind: "biometrics" }, NOW).state).toBe("early");
    expect(officialDeadlineState({ dueOn: inDays(4), kind: "biometrics" }, NOW)).toEqual({ state: "soon", daysLeft: 4 });
    expect(officialDeadlineState({ dueOn: inDays(-2), kind: "medical" }, NOW).state).toBe("overdue");
    expect(officialDeadlineState({ dueOn: inDays(-2), kind: "medical", doneAt: NOW.toISOString() }, NOW).state).toBe("done");
  });

  it("les échéances libres gardent l'ancien comportement (7 jours), les délais typés suivent leur type", () => {
    const now = new Date("2026-11-28T10:00:00Z");
    expect(deadlineState({ dueOn: "2026-12-03" }, now)).toBe("soon");
    expect(deadlineState({ dueOn: "2027-02-01" }, now)).toBe("later");
    expect(deadlineState({ dueOn: "2026-12-15", kind: "medical" }, now)).toBe("soon");
    expect(deadlineState({ dueOn: "2027-01-20", kind: "medical" }, now)).toBe("later");
  });
});

describe("délais officiels : une alerte par étape, jamais en arrière", () => {
  const base = { dueOn: inDays(50), kind: "medical" as const };
  it("progresse « à retenir » → « proche » → « dépassée », une fois chacune", () => {
    expect(planOfficialNotice({ ...base }, NOW)).toMatchObject({ due: true, stage: "early" });
    expect(planOfficialNotice({ ...base, lastStage: "early" }, NOW)).toMatchObject({ due: false });
    expect(planOfficialNotice({ ...base, dueOn: inDays(10), lastStage: "early" }, NOW)).toMatchObject({ due: true, stage: "soon" });
    expect(planOfficialNotice({ ...base, dueOn: inDays(-1), lastStage: "soon" }, NOW)).toMatchObject({ due: true, stage: "overdue", silent: false });
    expect(planOfficialNotice({ ...base, dueOn: inDays(-1), lastStage: "overdue" }, NOW)).toMatchObject({ due: false });
    // Saisie tardive : directement l'étape du jour, sans rattraper les précédentes.
    expect(planOfficialNotice({ ...base, dueOn: inDays(3) }, NOW)).toMatchObject({ due: true, stage: "soon" });
  });

  it("une échéance déjà signalée par l'ancien système compte comme « proche » ; rien pour une échéance faite", () => {
    expect(planOfficialNotice({ dueOn: inDays(3), legacyNotifiedAt: "2026-12-08T09:00:00Z" }, NOW).due).toBe(false);
    expect(planOfficialNotice({ dueOn: inDays(-3), legacyNotifiedAt: "2026-12-08T09:00:00Z" }, NOW)).toMatchObject({ due: true, stage: "overdue" });
    expect(planOfficialNotice({ dueOn: inDays(3), doneAt: NOW.toISOString() }, NOW).due).toBe(false);
  });

  it("l'équipe n'est prévenue qu'aux étapes « proche » et « dépassée »", () => {
    expect(planOfficialNotice({ ...base }, NOW, "team").due).toBe(false);
    expect(planOfficialNotice({ ...base, dueOn: inDays(10) }, NOW, "team")).toMatchObject({ due: true, stage: "soon" });
  });

  it("une échéance dépassée depuis plus de 30 jours est seulement marquée, sans envoi", () => {
    expect(planOfficialNotice({ dueOn: inDays(-45), kind: "invitation" }, NOW)).toMatchObject({ due: true, stage: "overdue", silent: true });
  });
});

describe("délais officiels : messages", () => {
  const input = { stage: "soon" as const, kind: "biometrics", label: "Prise des données biométriques", dueOn: inDays(4), daysLeft: 4, dossierNumber: "3M-2026-0042" };
  it("phrase candidat : date, jours restants, ce qu'il faut faire", () => {
    const sentence = officialDeadlineSentence(input);
    expect(sentence).toContain("15/12/2026");
    expect(sentence).toContain("dans 4 jours");
    expect(sentence).toContain("centre de collecte");
    expect(officialDeadlineSentence({ ...input, stage: "overdue", daysLeft: -2 })).toMatch(/dépassée.*Contactez votre conseiller/);
  });

  it("e-mail et WhatsApp : lien de désinscription, aucune donnée injectée telle quelle", () => {
    const mail = buildOfficialDeadlineEmail({ ...input, label: "<b>x</b>", fullName: "Awa <script>", siteUrl: "https://www.3mtravelagency.com/", whatsappNumber: "237698104832", whatsappDisplay: "+237 698 104 832", stopUrl: "https://www.3mtravelagency.com/api/reminders/stop?e=a&t=b" });
    expect(mail.subject.startsWith("Échéance de votre dossier")).toBe(true);
    expect(mail.subject).toContain("Biométrie");
    expect(mail.html).not.toContain("<script>");
    expect(mail.html).not.toContain("<b>x</b>");
    expect(mail.html).toContain("Ne plus recevoir ces rappels");
    expect(buildOfficialDeadlineWhatsApp({ ...input, candidateName: "Awa", clientSpaceUrl: "https://www.3mtravelagency.com/mon-espace" })).toContain("Biométrie : date limite proche");
  });

  it("récapitulatif équipe : dépassés d'abord, sans coordonnées du candidat", () => {
    const digest = buildTeamDeadlineDigest([
      { candidateName: "Awa N.", dossierNumber: "3M-1", kind: "medical", label: "Validité de la visite médicale", dueOn: inDays(-1), stage: "overdue" },
      { candidateName: "Paul K.", dossierNumber: "3M-2", kind: "invitation", label: "Dépôt de la demande après invitation", dueOn: inDays(5), stage: "soon" },
    ], "https://www.3mtravelagency.com/admin");
    expect(digest.subject).toBe("Délais officiels : 1 dépassé(s), 1 proche(s)");
    expect(digest.text.indexOf("DÉPASSÉS")).toBeLessThan(digest.text.indexOf("PROCHES"));
    expect(digest.text).not.toMatch(/@|\+237/);
  });

  it("compte par type pour le rapport", () => {
    expect(countDeadlinesByKind([{ kind: "medical", state: "overdue" }, { kind: "medical", state: "soon" }, { kind: null, state: "soon" }, { kind: "biometrics", state: "later" }])).toEqual([
      { kind: "medical", label: "Visite médicale", overdue: 1, soon: 1 },
      { kind: "other", label: "Autre échéance", overdue: 0, soon: 1 },
    ]);
  });
});

describe("délais officiels : branchements", () => {
  it("la tâche quotidienne et la minuterie du circuit lancent les alertes ; l'équipe saisit le type et peut calculer la date", () => {
    expect(read("server/scheduled/documentReminderJob.ts")).toMatch(/runOfficialDeadlineReminders\(db, \{ dryRun \}\)/);
    expect(read("server/services/procedureCircuit.ts")).toContain("runOfficialDeadlineReminders(db, { now })");
    const runner = read("server/scheduled/officialDeadlineReminders.ts");
    expect(runner).toContain("reminderOptOutKey");
    expect(runner).toContain("emailAllowed");
    expect(runner).toContain("whatsappOptIn");
    expect(runner).toContain("OFFICIAL_DEADLINE_RUN_CAP");
    const panel = read("client/src/components/AdminProcedureCircuitPanel.tsx");
    expect(panel).toContain("Calculer la date limite");
    expect(panel).toContain("Vérifiez toujours la date imprimée sur le document");
    expect(read("client/src/components/ClientProcedureCircuitCard.tsx")).toContain("deadline.action");
    expect(read("server/routers/adminProcedureCircuit.ts")).toContain("kind: z.enum(OFFICIAL_DEADLINE_KINDS).optional()");
  });
});

describe("rapport hebdomadaire par pays", () => {
  const dossier = (ref: string, status: string, destination: string, overrides: Partial<CorridorDossier> = {}): CorridorDossier => ({
    ref, source: "online", reference: ref, fullName: "", status, destination, procedure: "travail", createdAt: daysAgo(120), lastStatusAt: daysAgo(1), updatedAt: daysAgo(1), ...overrides,
  });
  const dossiers = [
    dossier("online_1", "documents_recus", "Canada"),
    dossier("online_2", "en_attente_documents", "canada", { lastStatusAt: daysAgo(30), updatedAt: daysAgo(30) }),
    dossier("online_3", "visa_approuve", "Canada"),
    dossier("online_4", "paye", "Luxembourg"),
    dossier("online_5", "visa_approuve", "France", { lastStatusAt: daysAgo(200), updatedAt: daysAgo(200) }),
  ];
  const transitions = [
    { ref: "online_1", from: "nouveau", to: "paye", at: daysAgo(40) },
    { ref: "online_1", from: "paye", to: "documents_recus", at: daysAgo(3) },
    { ref: "online_4", from: "nouveau", to: "paye", at: daysAgo(20) },
  ];
  const build = (periodDays: number) => buildCorridorStats({ now: NOW, periodDays, staleDays: 14, dossiers, transitions });

  it("par pays : en cours, avancés cette semaine, bloqués, délai moyen par étape sur la période longue", () => {
    const digest = buildWeeklyCountryDigest(build(7), build(90));
    expect(digest.staleDays).toBe(14);
    expect(digest.averagePeriodDays).toBe(90);
    expect(digest.rows.map((row) => row.countryLabel)).toEqual(["Canada", "Luxembourg"]);
    const canada = digest.rows[0];
    expect(canada).toMatchObject({ open: 2, advancedThisWeek: 1, blocked: 1, approved: 1, refused: 0 });
    expect(canada.blockedAt).toBe("Documents");
    expect(canada.averageStepDays).not.toBeNull();
    expect(digest.rows[1]).toMatchObject({ open: 1, advancedThisWeek: 0, blocked: 0 });
    expect(digest.otherCountries).toBeNull();
  });

  it("au-delà de la limite, les autres pays sont regroupés", () => {
    const digest = buildWeeklyCountryDigest(build(7), build(90), 1);
    expect(digest.rows).toHaveLength(1);
    expect(digest.otherCountries).toEqual({ countries: 1, open: 1 });
  });

  it("le texte du rapport présente la section par pays et les délais officiels", () => {
    const report: WeeklyReport = {
      generatedAt: NOW.toISOString(), periodDays: 7,
      registrations: { total: 0, previous: 0, activated: 0, opened: 0, signed: 0 }, biggestLoss: null, bySource: [],
      email: { sent: 0, failed: 0, failureRate: 0, topReason: null },
      blocked: { incoherent: 0, overdueDeadlines: 1, stuck: [] },
      officialDeadlines: { overdue: 1, soon: 2, byKind: [{ label: "Visite médicale", overdue: 1, soon: 0 }, { label: "Biométrie", overdue: 0, soon: 2 }] },
      byCountry: buildWeeklyCountryDigest(build(7), build(90)),
    };
    const text = renderWeeklyReportText(report);
    expect(text).toContain("PAR PAYS");
    expect(text).toMatch(/Canada : 2 en cours · 1 avancé\(s\) · 1 bloqué\(s\) \(surtout « Documents »\)/);
    expect(text).toContain("Délais officiels : 1 dépassé(s), 2 proche(s) — Visite médicale : 1 dépassé(s), 0 proche(s) ; Biométrie : 0 dépassé(s), 2 proche(s)");
    expect(read("server/services/weeklyReport.ts")).toContain('optional("par pays"');
  });
});
