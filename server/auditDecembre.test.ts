import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { automaticFlightPriority, departureLabel, departureUrgency, flightDepartureAt, hoursUntilDeparture, passengerCount } from "../shared/flightUrgency";
import { messageContentError } from "../shared/messageContent";
import { displayPersonName } from "../shared/personName";
import { dossierQualificationError } from "../shared/dossierQualification";
import { getAutomaticFlightPriority } from "./routers/flightBooking";

const read = (path: string) => readFileSync(resolve(__dirname, "..", path), "utf8");
const now = new Date("2026-12-01T10:00:00");

describe("vols : urgence de départ calculée sur la date RÉELLE", () => {
  it("un départ passé ou sans date n'est jamais une urgence (plus de « dans 0 h »)", () => {
    expect(departureUrgency({ departureDate: "2026-09-10", departureTime: "10:35" }, now)).toEqual({ urgent: false, hours: null });
    expect(departureUrgency({}, now)).toEqual({ urgent: false, hours: null });
    expect(departureUrgency({ departureDate: "pas une date" }, now)).toEqual({ urgent: false, hours: null });
    expect(departureUrgency(null, now)).toEqual({ urgent: false, hours: null });
    expect(hoursUntilDeparture({ departureDate: "2026-12-01", departureTime: "09:00" }, now)).toBeLessThan(0);
  });
  it("un départ dans les 48 h à venir est urgent, avec les heures réelles", () => {
    expect(departureUrgency({ departureDate: "2026-12-01", departureTime: "15:30" }, now)).toEqual({ urgent: true, hours: 6 });
    expect(departureUrgency({ departureDate: "2026-12-03", departureTime: "09:00" }, now).urgent).toBe(true);
    expect(departureUrgency({ departureDate: "2026-12-03", departureTime: "11:00" }, now).urgent).toBe(false);
    expect(departureUrgency({ departureDate: "2027-01-20", departureTime: "09:00" }, now).urgent).toBe(false);
  });
  it("la priorité automatique à la création ne classe jamais « urgent » un vol passé ou sans date", () => {
    expect(automaticFlightPriority({ departureDate: "2026-09-10", departureTime: "10:35" }, now)).toBe("normal");
    expect(automaticFlightPriority({}, now)).toBe("normal");
    expect(automaticFlightPriority({ departureDate: "2026-12-02", departureTime: "10:00" }, now)).toBe("urgent");
    expect(automaticFlightPriority({ departureDate: "2026-12-05", departureTime: "10:00" }, now)).toBe("high");
    expect(automaticFlightPriority({ departureDate: "2027-03-01", departureTime: "10:00" }, now)).toBe("low");
    expect(getAutomaticFlightPriority({ departureDate: "2020-01-01" })).toBe("normal");
  });
  it("heure sans fuseau convertie nulle part : « heure locale du départ » ; nombre de passagers affiché", () => {
    expect(flightDepartureAt({ departureDate: "2026-12-05", departureTime: "10:35" })).toBeInstanceOf(Date);
    expect(departureLabel({ departureDate: "2026-12-05", departureTime: "10:35" })).toBe("05/12/2026 · 10:35 (heure locale du départ)");
    expect(departureLabel({ departureDate: "2026-12-05", departureTime: "10:35", departureTimeZone: "UTC+1" })).toBe("05/12/2026 · 10:35 UTC+1");
    expect(departureLabel({ departureDate: "2026-12-05" })).toBe("05/12/2026 · heure à confirmer");
    expect(departureLabel({})).toBeNull();
    expect(passengerCount([{}, {}, {}])).toBe(3);
    expect(passengerCount({ passengers: [{}] })).toBe(1);
    expect(passengerCount(null, { adults: 2, children: 1 })).toBe(3);
    expect(passengerCount(null, {})).toBeNull();
  });
  it("marqueur « Test » : exclu du compteur, de l'urgence affichée et des relances, sans suppression", () => {
    const router = read("server/routers/flightBooking.ts");
    expect(router).toMatch(/notInArray\(flightBookingRequests\.id, testIds\)/);
    expect(router).toMatch(/summary\.__tests = testIds\.length/);
    expect(router).toMatch(/setTestFlag: publicProcedure/);
    expect(router).not.toMatch(/db\.delete\(flightBookingRequests\)/);
    expect(read("server/scheduled/flightFollowUps.ts")).toMatch(/filter\(\(request\) => !testIds\.has\(request\.id\)\)/);
    expect(read("server/routers/adminAuth.ts")).toMatch(/flightTestIds/);
    const dashboard = read("client/src/pages/FlightAgentDashboard.tsx");
    expect(dashboard).toMatch(/const isUrgent = !isTest && summary\.urgentHours !== null/);
    expect(dashboard).toMatch(/data-testid="flight-test-badge"/);
    expect(dashboard).toMatch(/data-testid="flight-departure"/);
    expect(dashboard).not.toMatch(/Math\.max\(0, summary\.hoursUntilDeparture\)/);
  });
});

describe("messagerie : aucun message sans contenu valide", () => {
  it("accepte un message lisible", () => {
    for (const ok of ["Bonjour, où en est mon dossier ?", "Merci", "Mon passeport expire en 2027.", "OK reçu 👍", "<p>Bonjour,</p><p>Votre bilan est prêt.</p>"]) expect(messageContentError(ok), ok).toBeNull();
  });
  it("refuse vide, symboles seuls, bandeau décoratif, caractère répété, lettres au hasard", () => {
    for (const bad of ["", "  ", "a", "▬▬▬▬▬▬▬▬", "=========", "!!!!!!", "aaaaaaaa", "<p> </p>", "qsdfghjklm", "azerty qwerty", "xcvbnmzxcv wxcvbnqs"]) expect(messageContentError(bad), JSON.stringify(bad)).not.toBeNull();
  });
  it("la règle s'applique côté candidat ET côté équipe", () => {
    expect(read("server/routers/candidate.ts")).toMatch(/messageContentError\(input\.content\) === null/);
    expect(read("server/routers/admin.ts")).toMatch(/refine\(\(value\) => messageContentError\(value\) === null/);
  });
});

describe("nom affiché en « Prénom Nom »", () => {
  it("met en forme un nom tout en majuscules sans changer l'ordre ; laisse la casse mixte", () => {
    expect(displayPersonName("DJIZO LAURETTE JENNY")).toBe("Djizo Laurette Jenny");
    expect(displayPersonName("JEAN-PIERRE D'ALMEIDA")).toBe("Jean-Pierre D'Almeida");
    expect(displayPersonName("MARIE DE LA CROIX")).toBe("Marie de la Croix");
    expect(displayPersonName("awa ndiaye")).toBe("Awa Ndiaye");
    expect(displayPersonName("Awa NDIAYE")).toBe("Awa NDIAYE");
    expect(displayPersonName("  ")).toBe("");
    expect(displayPersonName(null)).toBe("");
    expect(read("client/src/pages/EvaluationSpace.tsx")).toMatch(/displayPersonName\(cProfile\.fullName\)/);
  });
});

describe("compteur « Documents » explicite", () => {
  it("écrit « N documents à envoyer » (libellé visible et lecteur d'écran)", () => {
    const space = read("client/src/pages/EvaluationSpace.tsx");
    expect(space).toMatch(/\$\{badge\} document\$\{badge > 1 \? "s" : ""\} à envoyer/);
  });
});

describe("photo : repli quand la caméra est refusée", () => {
  it("propose « Choisir un fichier » avec un message d'aide, sans jamais bloquer", () => {
    const upload = read("client/src/components/RequirementQuickUpload.tsx");
    expect(upload).toMatch(/data-testid="quick-upload-camera-hint"/);
    expect(upload).toMatch(/Choisir un fichier/);
    expect(upload).toMatch(/Autorisez l’appareil photo pour ce site/);
    expect(upload).toMatch(/window\.addEventListener\("focus", onReturn\)/);
  });
});

describe("protocole : aucun envoi ni signature sans dossier qualifié (côté admin comme côté client)", () => {
  it("refuse pays ou type de visa vides ou génériques (« europe », « procédure non qualifiée »)", () => {
    expect(dossierQualificationError({ destination: "Canada", visaType: "etudes" })).toBeNull();
    expect(dossierQualificationError({ destination: "Europe", visaType: "travail" })).toMatch(/pays de destination/);
    expect(dossierQualificationError({ destination: "Allemagne", visaType: "" })).toMatch(/type de visa/);
    expect(dossierQualificationError({ destination: " ", visaType: null })).toMatch(/pays de destination et le type de visa/);
    expect(dossierQualificationError({ destination: "Procédure non qualifiée", visaType: "Autre" })).toMatch(/pays de destination et le type de visa/);
    expect(dossierQualificationError({ destination: "EUROPE ", visaType: "travail" })).toMatch(/pays de destination/); // casse et accents ignorés
  });
  it("les deux chemins d'envoi du protocole côté admin appliquent la règle", () => {
    expect(read("server/routers/adminCandidateManagement.ts")).toMatch(/dossierQualificationError\(\{ destination, visaType \}\)/);
    expect(read("server/services/paymentPackage.ts")).toMatch(/dossierQualificationError\(\{ destination: dossier\.destination, visaType: dossier\.visaType \}\)/);
  });
});

import { buildReviewRows, normalizeReviewPath, publicReviewDate, reviewPriority, reviewKey } from "../shared/pageReview";

describe("registre de relecture des pages : une date publique seulement si la page est marquée relue", () => {
  it("normalise les chemins et ordonne les pages prioritaires d'abord", () => {
    expect(normalizeReviewPath("/Canada/?utm=x#top")).toBe("/canada");
    expect(normalizeReviewPath("")).toBe("/");
    expect(reviewKey("/tarifs/").length).toBeLessThanOrEqual(100);
    const order = ["/blog", "/partenaires", "/tarifs", "/procedures", "/procedures/belgique", "/pays/luxembourg", "/canada", "/"].sort((a, b) => reviewPriority(a) - reviewPriority(b));
    expect(order.slice(0, 7)).toEqual(["/", "/canada", "/pays/luxembourg", "/procedures/belgique", "/procedures", "/tarifs", "/partenaires"]);
  });
  it("liste : prioritaires d'abord, non relues avant relues, comptes exacts", () => {
    const { rows, total, reviewed } = buildReviewRows(["/blog", "/", "/canada", "/contact"], [{ path: "/", reviewedAt: "2026-12-02T10:00:00Z", reviewedBy: "a@3m.test", note: null }]);
    expect(total).toBe(4);
    expect(reviewed).toBe(1);
    expect(rows.map((row) => row.path)).toEqual(["/", "/canada", "/blog", "/contact"]);
  });
  it("jamais de date par défaut : sans marque, rien ; avec marque, la date de la marque", () => {
    expect(publicReviewDate("/canada", {})).toBeNull();
    expect(publicReviewDate("/canada", null)).toBeNull();
    expect(publicReviewDate("/canada/", { "/canada": "2026-12-02T10:00:00Z" })).toBe("2026-12-02T10:00:00Z");
    expect(publicReviewDate("/canada", { "/canada": "pas une date" })).toBeNull();
  });
  it("câblage : date du pied de page et fiches pays conditionnées, panneau admin, procédures protégées", () => {
    expect(read("client/src/components/Footer.tsx")).toMatch(/pageReviewDate && <p/);
    const country = read("client/src/pages/CountryDetailPage.tsx");
    expect(country).toMatch(/const officialVerifiedAt = pageReviewed \? portal\?\.officialVerifiedAt : undefined/);
    expect(country).toMatch(/const sourceVerifiedAt = pageReviewed && institutionalSource/);
    expect(read("client/src/components/PilotageCenterDialog.tsx")).toMatch(/pilotage-tab-review/);
    const router = read("server/routers/pageReview.ts");
    for (const name of ["list", "mark", "unmark"]) expect(router).toMatch(new RegExp(`${name}: publicProcedure[\\s\\S]{0,260}requireValidAdminSession`));
    expect(read("server/routers.ts")).toMatch(/pageReview: pageReviewRouter/);
  });
});

describe("alerte arnaque et suivi par code", () => {
  const read = (p: string) => require("node:fs").readFileSync(require("node:path").resolve(process.cwd(), p), "utf8") as string;
  it("le suivi par code limite les essais par connexion", () => {
    const src = read("server/routers/dossierTracking.ts");
    expect(src).toContain("createSubmissionGuard");
    expect(src).toContain("trackingAttemptGuard.assertAllowed");
    expect(src.indexOf("trackingAttemptGuard.assertAllowed")).toBeLessThan(src.indexOf("Ce lien est invalide"));
  });
  it("la page /alerte-arnaque est enregistrée, liée du pied de page et des e-mails, avec les seuls numéros officiels", () => {
    expect(read("client/src/App.tsx")).toContain('<Route path={"/alerte-arnaque"} component={AlerteArnaque} />');
    expect(read("client/src/components/Footer.tsx")).toContain('href: "/alerte-arnaque"');
    expect(read("server/publicPrerender.ts")).toContain('"/alerte-arnaque"');
    expect(read("shared/brandHtml.ts")).toContain("/alerte-arnaque");
    const page = read("client/src/pages/AlerteArnaque.tsx");
    expect(page).toContain("COMPANY_PROFILE.publicEmail");
    expect(page).not.toMatch(/\+237\s?\d/); // numéros lus dans la config centrale, jamais recopiés
  });
});

describe("série 3 : employeurs et agences", () => {
  const read = (p: string) => require("node:fs").readFileSync(require("node:path").resolve(process.cwd(), p), "utf8") as string;
  it("les relances dues passent en tête et les sources sont comptées", async () => {
    const { followUpDue, sortHiringNeeds, countBySource } = await import("../shared/hiringNeeds");
    const base = { code: "A", createdAt: "2026-11-01T00:00:00Z", company: "Exemple", country: "CA", role: "r", positions: 1, startDate: null, contactName: "x", contactEmail: "x@example.com", contactPhone: null, message: null, source: "site" as const, lastContactAt: null, notes: null };
    const now = new Date("2026-12-01T00:00:00Z");
    const due = { ...base, code: "D", createdAt: "2026-10-01T00:00:00Z", stage: "contacted" as const, nextFollowUpAt: "2026-11-30" };
    const placed = { ...base, code: "P", stage: "placed" as const, nextFollowUpAt: "2026-11-30" };
    const recent = { ...base, code: "R", createdAt: "2026-11-30T00:00:00Z", stage: "need_received" as const, nextFollowUpAt: null };
    expect(followUpDue(due, now)).toBe(true);
    expect(followUpDue(placed, now)).toBe(false);
    expect(sortHiringNeeds([recent, placed, due], now)[0].code).toBe("D");
    expect(countBySource([{ source: "site" }, { source: "linkedin" }, { source: "site" }]).site).toBe(2);
  });
  it("le dépôt de besoin est limité, protégé par un champ piège, et ne donne aucun accès aux profils", () => {
    const router = read("server/routers/hiringNeeds.ts");
    expect(router).toContain("createSubmissionGuard");
    expect(router).toContain("input.website");
    expect(router).toContain("acceptContact: z.literal(true)");
    expect(router).not.toMatch(/sendEmail|notifyAdmins|sendWhatsApp/); // aucun envoi automatique
    expect(read("server/routers.ts")).toContain("hiringNeeds: hiringNeedsRouter");
  });
  it("les fiches d'exemple sont fictives, marquées « Exemple », sans nom ni photo ; la page est bilingue et lit l'identité centralisée", async () => {
    const { EXAMPLE_TALENTS, HIRE_COPY, HIRE_STEPS } = await import("../client/src/data/hireAfricanTalent");
    expect(EXAMPLE_TALENTS).toHaveLength(5);
    for (const talent of EXAMPLE_TALENTS) expect(Object.keys(talent).sort()).toEqual(["availability", "education", "id", "languages", "targets", "trade", "years"]);
    expect(HIRE_COPY.fr.exampleBadge).toBe("Exemple");
    expect(HIRE_COPY.en.exampleBadge).toBe("Example");
    expect(HIRE_STEPS.fr).toHaveLength(5);
    for (const lang of ["fr", "en"] as const) for (const step of HIRE_STEPS[lang]) expect(step.delay).toMatch(/confirm/i);
    const page = read("client/src/pages/HireAfricanTalent.tsx");
    expect(page).toContain("COMPANY_PROFILE.legalIdentifiers");
    expect(page).not.toMatch(/CM-NSI|M0926/);
    const prerender = read("server/publicPrerender.ts");
    expect(prerender).toContain('"/en/hire-african-talent": "/recruter-des-talents-africains"');
  });
  it("l'annuaire des partenaires vérifiés n'affiche rien sans accord écrit daté", async () => {
    const { publishablePartners, VERIFIED_PARTNERS } = await import("../client/src/data/verifiedPartners");
    expect(VERIFIED_PARTNERS).toHaveLength(0);
    expect(publishablePartners([{ name: "X", country: "CA", kind: "k", writtenAgreementOn: "" }, { name: "Y", country: "CA", kind: "k", writtenAgreementOn: "2026-11-30" }]).map((p) => p.name)).toEqual(["Y"]);
  });
  it("la charte et les modèles d'e-mail restent des brouillons hors du site", () => {
    expect(read("docs/propositions-a-valider/charte-recrutement-ethique.md")).toContain("À VALIDER");
    expect(read("docs/propositions-a-valider/modeles-email-employeurs.md")).toContain("aucun envoi automatique");
  });
});

describe("état fournisseur de vols : une seule information fiable", () => {
  it("clé présente mais aucune recherche : « pas encore testée », jamais « non configurée »", async () => {
    const { providerDisplayState } = await import("../shared/providerStatus");
    expect(providerDisplayState("not_configured", true)).toBe("untested");
    expect(providerDisplayState("not_configured", false)).toBe("not_configured");
    expect(providerDisplayState("live", true)).toBe("live");
    expect(providerDisplayState("quota_limited", true)).toBe("quota_limited");
  });
});

describe("historique de commission et libellé « dossiers »", () => {
  it("garde qui, quand, ancien et nouveau taux, du plus récent au plus ancien, et lit un historique abîmé sans planter", async () => {
    const { appendCommissionChange, parseCommissionHistory, describeCommissionChange } = await import("../shared/commissionHistory");
    let history = appendCommissionChange([], { at: "2026-12-01T10:00:00Z", by: "a@3m.test", from: null, to: 5 });
    history = appendCommissionChange(history, { at: "2026-12-02T10:00:00Z", by: "b@3m.test", from: 5, to: 8 });
    expect(history.map((c) => c.to)).toEqual([8, 5]);
    expect(describeCommissionChange(history[1])).toBe("a@3m.test : aucune commission enregistrée → 5 %");
    expect(describeCommissionChange(history[0])).toBe("b@3m.test : 5 % → 8 %");
    expect(parseCommissionHistory("pas du json")).toEqual([]);
    expect(parseCommissionHistory(JSON.stringify([{ at: 1 }, history[0]]))).toHaveLength(1);
    expect(appendCommissionChange(Array.from({ length: 100 }, (_, i) => ({ at: String(i), by: "x", from: 1, to: 2 })), history[0])).toHaveLength(100);
  });
  it("le routeur trace chaque changement avant de l'appliquer ; le compteur de documents explique sa règle", () => {
    const flights = require("node:fs").readFileSync("server/routers/flights.ts", "utf8") as string;
    expect(flights.indexOf("appendCommissionChange(")).toBeGreaterThan(0);
    expect(flights.indexOf("appendCommissionChange(")).toBeLessThan(flights.indexOf("input.commissionPercent.toString()"));
    const docs = require("node:fs").readFileSync("client/src/components/AdminDocumentsManagement.tsx", "utf8") as string;
    expect(docs).toContain("Dossiers sans pièce à traiter");
    expect(docs).not.toContain(">Dossiers complets<");
    expect(docs).toContain("complete-dossiers-rule");
  });
});

describe("pièces : silence de 7 jours", () => {
  it("signale le silence depuis le dernier dépôt, ou depuis la création sans dépôt, du plus long au plus court", async () => {
    const { silentCandidates, silenceDetail } = await import("../shared/documentSilence");
    const now = new Date("2026-12-10T12:00:00Z");
    const base = { fullName: "Exemple", phone: null, email: "e@example.com", destination: "canada" };
    const rows = [
      { ...base, candidateId: 1, createdAt: "2026-11-01T00:00:00Z", lastUploadAt: "2026-12-08T00:00:00Z" }, // 2 jours : pas de relance
      { ...base, candidateId: 2, createdAt: "2026-11-01T00:00:00Z", lastUploadAt: "2026-12-02T00:00:00Z" }, // 8 jours
      { ...base, candidateId: 3, createdAt: "2026-11-20T00:00:00Z", lastUploadAt: null }, // 20 jours, aucun dépôt
      { ...base, candidateId: 4, createdAt: "2026-12-05T00:00:00Z", lastUploadAt: null }, // 5 jours : pas encore
    ];
    const silent = silentCandidates(rows, now);
    expect(silent.map((c) => c.candidateId)).toEqual([3, 2]);
    expect(silent[0].neverUploaded).toBe(true);
    expect(silenceDetail(silent[0])).toBe("Aucune pièce reçue depuis 20 jours (aucun dépôt depuis l'ouverture) · canada");
    expect(silenceDetail(silent[1])).toBe("Aucune pièce reçue depuis 8 jours · canada");
  });
  it("la section « Pilotage du jour » relance par message prérédigé, sans envoi automatique", () => {
    const center = require("node:fs").readFileSync("server/services/pilotageCenter.ts", "utf8") as string;
    expect(center).toContain('key: "documents_silent"');
    const dialog = require("node:fs").readFileSync("client/src/components/PilotageCenterDialog.tsx", "utf8") as string;
    expect(dialog).toContain('sectionKey === "documents_silent"');
    expect(require("node:fs").readFileSync("server/services/documentSilence.ts", "utf8")).not.toMatch(/sendEmail|sendWhatsApp|notifyAdmins/);
  });
});

describe("profil : ce qui est déjà connu n'est pas redemandé", () => {
  it("complète seulement les champs vides, sans jamais écraser une valeur du profil", async () => {
    const { fillProfileGaps, languageSummary } = await import("../shared/profileFromEvaluation");
    const profile = { phone: "", nationality: "Camerounaise", dateOfBirth: null, educationLevel: "  ", employmentStatus: null, languageLevel: null };
    const filled = fillProfileGaps(profile, { phone: "+237 600 00 00 00", nationality: "Gabonaise", dateOfBirth: "1990-05-01", educationLevel: "Licence", employmentStatus: "Salarié", frenchLevel: "C1", englishLevel: "B1" });
    expect(filled).toMatchObject({ phone: "+237 600 00 00 00", nationality: "Camerounaise", dateOfBirth: "1990-05-01", educationLevel: "Licence", employmentStatus: "Salarié", languageLevel: "Français : C1 · Anglais : B1" });
    expect(filled.prefilledFromEvaluation.sort()).toEqual(["dateOfBirth", "educationLevel", "employmentStatus", "languageLevel", "phone"]);
    expect(languageSummary({ englishLevel: "B2" })).toBe("Anglais : B2");
    expect(languageSummary({})).toBeNull();
  });
  it("sans évaluation, le profil reste tel quel, et le compte relié à la plateforme reprend les données de son dossier", async () => {
    const { fillProfileGaps } = await import("../shared/profileFromEvaluation");
    const empty = { phone: null, nationality: null, dateOfBirth: null, educationLevel: null, employmentStatus: null, languageLevel: null };
    expect(fillProfileGaps(empty, null)).toMatchObject({ ...empty, prefilledFromEvaluation: [] });
    const src = require("node:fs").readFileSync("server/routers/candidate.ts", "utf8") as string;
    expect(src).toContain("latestEvaluationAnswers(c.email)");
    expect(src).toContain("linkedCandidate?.phone");
    expect(src).not.toMatch(/phone: null,\n\s*nationality: null,\n\s*dateOfBirth: null,\n\s*destination: 'autre'/);
  });
});

describe("doublons : l'outil ne promet pas une fusion qu'il ne fait pas", () => {
  const read = (p: string) => require("node:fs").readFileSync(p, "utf8") as string;
  it("l'écran parle d'archivage réversible, jamais de fusion, et la confirmation dit ce qui change et ce qui ne change pas", () => {
    const screen = read("client/src/components/Candidate360Workspace.tsx");
    expect(screen).not.toContain("Fusionner (archiver)");
    expect(screen).not.toContain("`Fusionner avec");
    expect(screen).toContain("Rien n'est fusionné ni déplacé");
    expect(screen).toContain("corbeille (vous pourrez le restaurer)");
    expect(screen).toContain('confirmation: "CORBEILLE"');
  });
  it("côté serveur, seuls les pré-comptes redondants vérifiés sont archivés, avec leur auteur et un journal, jamais supprimés", () => {
    const store = read("server/services/redundantPreAccountsStore.ts");
    expect(store).toContain("loadRedundantPreAccounts(db)"); // la liste est recalculée côté serveur : on ne fait pas confiance au navigateur
    expect(store).toContain("deletedAt: now, deletedBy: input.adminEmail");
    expect(store).toContain("adminActivityLogs");
    expect(store).not.toMatch(/\.delete\(/);
  });
});
