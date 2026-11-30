import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { buildDossierCockpit, type CockpitInput } from "../shared/dossierCockpit";
import { applyMessageVariables, buildMessageVariables, buildMissingDocumentsMessage, unresolvedVariables } from "../shared/messageVariables";
import { buildDossierJournal, journalDetail, journalLabel } from "../shared/dossierJournal";
import { SHARED_BILINGUAL_TEMPLATES } from "./services/bilingualCommunicationTemplates";
import { composePublicPrerender } from "./publicPrerender";

const read = (path: string) => readFileSync(resolve(__dirname, "..", path), "utf8");
const base: CockpitInput = { evaluationConfirmed: true, paymentConfirmed: true, protocolSigned: true, checklist: null, pendingDocuments: 0, guided: null, sla: null };

describe("passeport dans le cockpit du dossier", () => {
  it("n'ajoute rien quand aucun passeport n'est déposé", () => {
    expect(buildDossierCockpit(base).items.some((item) => item.key === "passport")).toBe(false);
    expect(buildDossierCockpit({ ...base, passport: null }).items.some((item) => item.key === "passport")).toBe(false);
  });
  it("expiré : bloque ; trop court : à traiter ; conforme : validé ; non saisi : à traiter", () => {
    const state = (status: NonNullable<CockpitInput["passport"]>["status"]) => buildDossierCockpit({ ...base, passport: { status, message: "m" } }).items.find((item) => item.key === "passport")!;
    expect(state("expired")).toMatchObject({ state: "blocked", tab: "documents" });
    expect(state("too_short")).toMatchObject({ state: "todo", tab: "documents" });
    expect(state("ok").state).toBe("ok");
    expect(state("unentered")).toMatchObject({ state: "todo", tab: "documents" });
    expect(state("unentered").detail).toMatch(/date d'expiration/);
  });
  it("un passeport expiré compte parmi les points bloquants", () => {
    const result = buildDossierCockpit({ ...base, passport: { status: "expired", message: "Passeport expiré depuis 3 jour(s)." } });
    expect(result.blockers.map((item) => item.key)).toEqual(["passport"]);
  });
  it("le tableau « À faire aujourd'hui » et la file d'alertes partagent le même service", () => {
    expect(read("server/services/pilotageCenter.ts")).toMatch(/loadPassportAlerts/);
    expect(read("server/services/pilotageCenter.ts")).toMatch(/key: "passports"/);
    expect(read("server/routers/adminPassportIdentity.ts")).toMatch(/loadPassportAlerts\(db\)/);
    expect(read("client/src/pages/AdminDashboard.tsx")).toMatch(/adminPassportIdentity\.get\.useQuery/);
  });
});

describe("variables des réponses types", () => {
  const vars = buildMessageVariables({ fullName: "Djizo Laurette", dossier: "3M-001", destination: "Canada", missingDocuments: ["passeport", "photo"] });
  it("remplace les variables connues et renseignées", () => {
    expect(applyMessageVariables("<p>Bonjour {{nom_complet}} — dossier {{ dossier }}</p>", vars)).toBe("<p>Bonjour Djizo Laurette — dossier 3M-001</p>");
    expect(vars.nb_pieces).toBe("2");
    expect(vars.pieces_manquantes).toBe("• passeport\n• photo");
  });
  it("ne remplace jamais par du vide : la variable reste visible et est signalée", () => {
    const empty = buildMessageVariables({ fullName: "A B" });
    const out = applyMessageVariables("Pièces : {{pieces_manquantes}} ({{inconnue}})", empty);
    expect(out).toBe("Pièces : {{pieces_manquantes}} ({{inconnue}})");
    expect(unresolvedVariables(out)).toEqual(["{{pieces_manquantes}}", "{{inconnue}}"]);
    expect(unresolvedVariables("Bonjour Marie")).toEqual([]);
  });
  it("échappe les valeurs (le contenu est du HTML) et n'invente pas de prénom", () => {
    expect(applyMessageVariables("{{nom_complet}}", buildMessageVariables({ fullName: "<img src=x onerror=alert(1)>" }))).toBe("&lt;img src=x onerror=alert(1)&gt;");
    expect("prenom" in vars).toBe(false);
    expect(applyMessageVariables("Bonjour {{prenom}}", vars)).toBe("Bonjour {{prenom}}");
  });
  it("message « pièces manquantes » : seulement s'il y a des pièces, dossier cité s'il existe", () => {
    expect(buildMissingDocumentsMessage(buildMessageVariables({ fullName: "A B" }))).toBeNull();
    const withDossier = buildMissingDocumentsMessage(vars)!;
    expect(withDossier).toContain("Bonjour Djizo Laurette,");
    expect(withDossier).toContain("votre dossier 3M-001");
    expect(withDossier).toContain("• passeport\n• photo");
    expect(buildMissingDocumentsMessage(buildMessageVariables({ fullName: "A B", missingDocuments: ["photo"] }))).toContain("avancer votre dossier :");
  });
  it("les modèles partagés n'utilisent que des variables connues, en français comme en anglais", () => {
    const known = new Set(["{{nom_complet}}", "{{nb_pieces}}", "{{pieces_manquantes}}", "{{dossier}}", "{{destination}}"]);
    const used = SHARED_BILINGUAL_TEMPLATES.flatMap((template) => unresolvedVariables(template.contentHtml));
    expect(used.length).toBeGreaterThan(0);
    for (const variable of used) expect(known.has(variable), variable).toBe(true);
    expect(SHARED_BILINGUAL_TEMPLATES.filter((template) => template.language === "fr")).toHaveLength(SHARED_BILINGUAL_TEMPLATES.filter((template) => template.language === "en").length);
  });
  it("l'envoi est bloqué tant qu'une variable reste, et l'éditeur reçoit les valeurs du dossier", () => {
    const workspace = read("client/src/components/Candidate360Workspace.tsx");
    expect(workspace).toMatch(/unresolvedVariables\(quickMessageText\)\.length > 0/);
    expect(workspace).toMatch(/variables=\{messageVariables\}/);
    expect(workspace).toMatch(/quick-message-unresolved/);
    expect(read("client/src/components/RichTextEditor.tsx")).toMatch(/applyMessageVariables\(template\.contentHtml, variables\)/);
  });
});

describe("journal des interventions du dossier", () => {
  it("libellés en français, jamais d'identifiant technique pour les actions connues", () => {
    expect(journalLabel("tracking_link_issued")).toBe("Lien de suivi remis au client");
    expect(journalLabel("profile.reopen_bilan")).toBe("Bilan rouvert pour correction");
    expect(journalLabel("profile.autre_action")).toBe("autre action");
  });
  it("n'affiche que le motif lisible, jamais le JSON brut", () => {
    expect(journalDetail('{"reason":"Nom du dossier erroné","token":"secret"}')).toBe("Nom du dossier erroné");
    expect(journalDetail('{"expiresAt":"2027-01-01"}')).toBe("");
    expect(journalDetail("{pas du json")).toBe("");
    expect(journalDetail(null)).toBe("");
  });
  it("fusionne les deux journaux, du plus récent au plus ancien, et plafonne", () => {
    const entries = buildDossierJournal(
      [{ id: 1, action: "tracking_link_issued", adminEmail: "a@3m.test", details: null, createdAt: new Date("2026-11-01T10:00:00Z") }, { id: 2, action: "dossier_advisor_assigned", adminEmail: null, details: '{"assignee":"b@3m.test"}', createdAt: "2026-11-03T10:00:00Z" }],
      [{ id: 9, action: "profile.reopen_bilan", actorLabel: "Admin Un", details: "Erreur de nom", createdAt: new Date("2026-11-02T10:00:00Z") }],
    );
    expect(entries.map((entry) => entry.id)).toEqual(["audit-2", "privacy-9", "audit-1"]);
    expect(entries[0]).toMatchObject({ actor: "Administrateur", detail: "b@3m.test" });
    expect(entries[1]).toMatchObject({ actor: "Admin Un", detail: "Erreur de nom" });
    expect(buildDossierJournal(entries.map((entry, i) => ({ id: i, action: "x", adminEmail: "a", details: null, createdAt: entry.at })), [], 2)).toHaveLength(2);
  });
  it("l'assignation d'un conseiller laisse une trace, et l'onglet Historique affiche le journal", () => {
    expect(read("server/routers/admin.ts")).toMatch(/dossier_advisor_assigned/);
    expect(read("client/src/components/Candidate360Workspace.tsx")).toMatch(/<DossierJournalPanel sessionToken=\{sessionToken\} candidateId=\{String\(candidate\.id\)\}/);
    expect(read("server/routers/adminCandidateManagement.ts")).toMatch(/dossierJournal: publicProcedure/);
  });
});

describe("données structurées des pages d'offre et de contact", () => {
  const template = "<!doctype html><html><head><title>t</title></head><body><div id=\"root\"></div></body></html>";
  const graphOf = (path: string) => {
    const html = composePublicPrerender(template, path).html;
    const json = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)?.[1] ?? "{}";
    return (JSON.parse(json.replace(/\\u003c/g, "<"))["@graph"] ?? []) as Array<Record<string, unknown>>;
  };
  it("/contact : agence (adresse, téléphone), page de contact et fil d'Ariane", () => {
    const types = graphOf("/contact").map((node) => node["@type"]);
    expect(types).toEqual(expect.arrayContaining(["TravelAgency", "ContactPage", "BreadcrumbList"]));
    const agency = graphOf("/contact").find((node) => node["@type"] === "TravelAgency")!;
    expect(agency.address).toBeTruthy();
    expect(agency.telephone).toBeTruthy();
  });
  it.each(["/etudes", "/travail", "/services"])("%s : service décrit sans prix, délai ni promesse", (path) => {
    const graph = graphOf(path);
    const service = graph.find((node) => node["@type"] === "Service")!;
    expect(service).toBeTruthy();
    expect(service.provider).toEqual({ "@id": expect.stringContaining("#localbusiness") });
    expect(graph.some((node) => node["@type"] === "BreadcrumbList")).toBe(true);
    const text = JSON.stringify(service);
    expect(text).not.toMatch(/offers|price|garanti|délai de|%/i);
  });
  it("l'accueil garde son graphe Organisation / Site", () => {
    const types = graphOf("/").map((node) => node["@type"]);
    expect(types).toEqual(expect.arrayContaining(["Organization", "WebSite"]));
  });
});
