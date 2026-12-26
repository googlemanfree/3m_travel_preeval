import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { DEFAULT_RELANCE_SETTINGS, isUnreadReminderDue } from "../shared/autoRelance";
import { advisorMessageStage, contactInitials, conversationTime, daySeparator, isClosingMessage, messageExcerpt } from "../shared/clientMessenger";
import {
  EMPTY_PARTNER_HISTORY, PARTNER_STOP_UNTIL, buildPartnerRelanceEmail, buildPartnerWhatsAppText, partnerLanguageFor, partnerTeamAlert, planPartnerRelance,
  sanitizePartnerRelanceSettings, sortPartnerItems, type PartnerItem,
} from "../shared/partnerRelance";
import { documentMarkLabel, isMarkableKey, markKeyForSource } from "../shared/documentMarks";
import { buildDocumentReadyEmail } from "./services/documentMarks";
import { partnerAlertMessage } from "./scheduled/partnerReminders";
import { buildAdvisorReplyEmail } from "./services/advisorReply";
import { relanceExpiry, relanceUrl, renderPartnerRelance } from "./services/partnerFollowUps";
import { historyFromLog, type PartnerLogRow } from "./services/partnerRelanceStore";

const read = (path: string) => readFileSync(resolve(import.meta.dirname, "..", path), "utf8");
const DAY = 86_400_000;
// Mercredi 16 décembre 2026, 10 h à Douala.
const NOW = new Date("2026-12-16T09:00:00Z");
const ago = (days: number) => new Date(NOW.getTime() - days * DAY);
const item = (over: Partial<PartnerItem> = {}): PartnerItem => ({
  key: "protocole:4", kind: "protocole", waitingOn: "partner", partnerName: "Horizon Voyages", contactName: "Paul Essomba", contactEmail: "contact@horizon-voyages.cm", contactPhone: null, country: "Cameroun",
  reference: "PART-2026-0004", detail: "", since: ago(4), clockFrom: ago(4), expiresAt: new Date(NOW.getTime() + 10 * DAY), profileCodes: [], language: "fr", anchor: "admin-partnership", ...over,
});
const log = (over: Partial<PartnerLogRow>): PartnerLogRow => ({ id: 1, itemKey: "protocole:4", kind: "protocole", entry: "relance", partnerName: "", email: null, status: "sent", step: 1, outcome: null, note: null, pausedUntil: null, actor: null, createdAt: ago(1).toISOString(), ...over });

describe("relances des partenaires", () => {
  it("restent coupées tant que la direction ne les active pas", () => {
    expect(sanitizePartnerRelanceSettings(null).enabled).toBe(false);
    expect(sanitizePartnerRelanceSettings({ enabled: "oui" }).enabled).toBe(false);
    expect(DEFAULT_RELANCE_SETTINGS.kinds.message).toBe(false);
  });

  it("suivent les étapes, avec un écart minimal et jamais le week-end", () => {
    expect(planPartnerRelance(item(), EMPTY_PARTNER_HISTORY, NOW)).toEqual({ due: true, step: 1 });
    expect(planPartnerRelance(item({ clockFrom: ago(2) }), EMPTY_PARTNER_HISTORY, NOW)).toEqual({ due: false, reason: "pas_encore" });
    expect(planPartnerRelance(item({ clockFrom: ago(8) }), { ...EMPTY_PARTNER_HISTORY, sent: 1, lastSentAt: ago(1) }, NOW)).toEqual({ due: false, reason: "pas_encore" });
    expect(planPartnerRelance(item(), EMPTY_PARTNER_HISTORY, new Date("2026-12-19T09:00:00Z"))).toEqual({ due: false, reason: "week_end" });
  });

  it("s'arrêtent sur une pause, un « stop », un lien expiré, trois échecs ou un vieux dossier", () => {
    const reason = (over: Partial<PartnerItem>, history = {}) => { const plan = planPartnerRelance(item(over), { ...EMPTY_PARTNER_HISTORY, ...history }, NOW); return plan.due === false ? plan.reason : "due"; };
    expect(reason({}, { pausedUntil: PARTNER_STOP_UNTIL })).toBe("en_pause");
    expect(reason({ expiresAt: ago(1) })).toBe("lien_expire");
    expect(reason({}, { failed: 3 })).toBe("echecs");
    expect(reason({ clockFrom: ago(60) })).toBe("trop_ancienne");
    expect(reason({ contactEmail: "sans-arobase" })).toBe("email_manquant");
    expect(reason({ kind: "candidature", waitingOn: "agency" })).toBe("terminee");
  });

  it("un « stop » reste valable quand un nouveau profil est présenté, mais le compteur de relances repart", () => {
    const rows = [log({ id: 3, entry: "reponse", status: "noted", outcome: "stop", pausedUntil: PARTNER_STOP_UNTIL.toISOString(), createdAt: ago(5).toISOString() }), log({ id: 2, createdAt: ago(9).toISOString() })];
    const history = historyFromLog(rows, ago(2));
    expect(history).toMatchObject({ sent: 0, lastOutcome: { outcome: "stop" } });
    expect(history.pausedUntil?.getTime()).toBe(PARTNER_STOP_UNTIL.getTime());
  });

  it("alertent l'équipe quand 3M doit agir ou que le partenaire ne répond plus", () => {
    expect(partnerTeamAlert(item({ kind: "contresignature", waitingOn: "agency", since: ago(3) }), EMPTY_PARTNER_HISTORY, NOW)).toContain("depuis 3 j");
    expect(partnerTeamAlert(item(), { ...EMPTY_PARTNER_HISTORY, sent: 3, lastSentAt: ago(4) }, NOW)).toContain("3 relances sans réponse");
    expect(partnerTeamAlert(item(), EMPTY_PARTNER_HISTORY, NOW)).toBeNull();
    expect(partnerAlertMessage(Array.from({ length: 8 }, () => ({ item: item(), reason: "à appeler" }))).message).toContain("et 2 autre(s)");
  });

  it("classent d'abord ce que 3M doit au partenaire, les pauses en dernier", () => {
    const rows = [{ id: 1, waitingOn: "partner" as const, since: ago(9), paused: false }, { id: 2, waitingOn: "agency" as const, since: ago(1), paused: true }, { id: 3, waitingOn: "agency" as const, since: ago(2), paused: false }];
    expect(sortPartnerItems(rows).map((row) => row.id)).toEqual([3, 1, 2]);
  });

  it("écrivent dans la langue du partenaire, sans faille d'injection ni nom de candidat", () => {
    expect([partnerLanguageFor("Côte d’Ivoire"), partnerLanguageFor("Poland"), partnerLanguageFor(null)]).toEqual(["fr", "en", "fr"]);
    const mail = renderPartnerRelance(item(), { message: "<script>x</script>", url: relanceUrl(item(), "jeton") });
    expect(mail.html).not.toContain("<script>x");
    expect(mail.html).toContain("token=jeton");
    const profile = buildPartnerRelanceEmail({ kind: "profil", language: "en", partnerName: "Baltic Works", contactName: "", reference: null, since: ago(6), expiresAt: null, profileCodes: ["3M-P-01", "3M-P-02"] });
    expect(profile.subject).toContain("2 profiles");
    expect(buildPartnerWhatsAppText(item())).not.toContain("http");
  });

  it("l'envoi automatique ne prolonge pas l'échéance de signature ; l'envoi manuel la renouvelle", () => {
    const expiring = item({ expiresAt: new Date(NOW.getTime() + 2 * DAY) });
    expect(relanceExpiry(expiring, "auto", NOW)).toEqual(expiring.expiresAt);
    expect(relanceExpiry(expiring, "manual", NOW)!.getTime()).toBeGreaterThan(expiring.expiresAt!.getTime());
  });
});

describe("messagerie clients", () => {
  it("présente les conversations comme une messagerie", () => {
    expect([contactInitials("Aline Mbarga"), contactInitials("Paul"), contactInitials(" ")]).toEqual(["AM", "PA", "?"]);
    expect(messageExcerpt("Pièce jointe envoyée.", "passeport.pdf")).toBe("📎 passeport.pdf");
    expect(messageExcerpt("a".repeat(200)).length).toBe(90);
    expect(conversationTime(ago(1), NOW)).toBe("Hier");
    // 23 h 30 UTC la veille = 0 h 30 à Douala : c'est aujourd'hui.
    expect(daySeparator(new Date("2026-12-15T23:30:00Z"), NOW)).toBe("Aujourd'hui");
    expect([advisorMessageStage({ senderRole: "candidate", isRead: true }), advisorMessageStage({ senderRole: "advisor", isRead: false }), advisorMessageStage({ senderRole: "advisor", isRead: true })]).toEqual([null, "sent", "read"]);
  });

  it("ne réclame pas de réponse à un simple merci", () => {
    for (const text of ["Merci beaucoup !", "D'accord merci", "Bien reçu", "OK"]) expect(isClosingMessage(text)).toBe(true);
    for (const text of ["Merci, quand est mon rendez-vous ?", "Bonjour", "ok mais je n'ai pas reçu le reçu"]) expect(isClosingMessage(text)).toBe(false);
  });

  it("l'e-mail de réponse contient le texte complet, échappé, et ouvre la messagerie", () => {
    const mail = buildAdvisorReplyEmail({ fullName: "Aline Mbarga", content: "Votre dossier est complet.\n\n<b>À demain</b>" });
    expect(mail.html).toContain("Votre dossier est complet.");
    expect(mail.html).toContain("&lt;b&gt;À demain");
    expect(mail.html).toContain("/mon-espace?section=messages");
  });

  it("l'ouverture côté admin ne marque lus que les messages du client", () => {
    const router = read("server/routers/clientMessenger.ts");
    expect(router.slice(router.indexOf("markRead:"), router.indexOf("reply:"))).toContain('eq(candidateMessages.senderRole, "candidate")');
    for (const name of ["flags:", "conversations:", "thread:", "markRead:", "reply:"]) expect(router.slice(router.indexOf(name), router.indexOf(name) + 700)).toContain("await open(ctx)");
  });

  it("un seul rappel de message non lu, entre 2 et 10 jours", () => {
    expect([1, 2, 10, 11].map((days) => isUnreadReminderDue(ago(days), NOW))).toEqual([false, true, true, false]);
  });

  it("la messagerie n'apparaît pas sur les pages de connexion", () => {
    expect(read("client/src/App.tsx")).toContain('!["/admin/login", "/admin/access-secret", "/admin/change-password"].includes(pathnameOnly)');
  });
});

describe("documents traités et envoyés au candidat", () => {
  it("une clé désigne un seul fichier ; les fichiers sans identité en base ne sont pas signalables", () => {
    expect([markKeyForSource("candidate", 5), markKeyForSource("client", 5), markKeyForSource("agency", 5)]).toEqual(["cf-5", "ev-5", "ad-5"]);
    expect(["cv-3", "a-application-cv-1", "cf-0", "cf-1 OR 1=1"].map(isMarkableKey)).toEqual([true, false, false, false]);
  });

  it("la fiche 360 et l'espace client emploient la même clé pour un dépôt d'évaluation", () => {
    expect(read("client/src/components/Candidate360Workspace.tsx")).toContain('document.documentSource === "client" ? "ev"');
    expect(read("client/src/pages/EvaluationSpace.tsx")).toContain("explorerKey: `ev-${document.id}`");
  });

  it("le candidat voit qui a traité, l'équipe voit l'envoi", () => {
    const at = "2026-12-26T03:00:00.000Z";
    expect(documentMarkLabel({ status: "treated", at }, "candidate")).toContain("Traité par 3M le 26");
    expect(documentMarkLabel({ status: "sent", at }, "admin")).toContain("Envoyé au candidat le 26");
  });

  it("l'e-mail ne promet que ce que le candidat peut ouvrir, et échappe le nom du fichier", () => {
    const attached = buildDocumentReadyEmail({ fullName: "Aline Mbarga", fileName: "<i>visa</i>.pdf", message: "", attached: true, hasAccount: false });
    expect(attached.html).toContain("joint à cet e-mail");
    expect(attached.html).not.toContain("/mon-espace");
    expect(attached.html).not.toContain("<i>visa");
    expect(buildDocumentReadyEmail({ fullName: "", fileName: "visa.pdf", message: "", attached: false, hasAccount: true }).html).not.toContain("joint à cet e-mail");
  });

  it("les noms de fichiers accentués arrivent intacts sur tous les dépôts", () => {
    for (const path of ["server/multerConfig.ts", "server/routers/openingPaymentProofUpload.ts", "server/routers/candidateUpload.ts", "server/routers/adminMessageAttachmentUpload.ts", "server/routers/agencyDossierUpload.ts"]) expect(read(path)).toContain('defParamCharset: "utf8"');
  });
});
