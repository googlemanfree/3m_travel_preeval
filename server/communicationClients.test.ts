import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PROGRESS_UPDATE_EVERY_DAYS, SILENCE_TARGET_DAYS, buildProgressUpdate, formatWait, messageWait, planProgressUpdate, silenceState } from "../shared/clientCommunication";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const DAY = 24 * 60 * 60 * 1000;
const now = new Date("2026-11-28T10:00:00.000Z");
const ago = (days: number) => new Date(now.getTime() - days * DAY);

describe("messages de clients sans réponse", () => {
  it("niveaux : ok avant 24 h, en retard à 24 h, critique à 72 h", () => {
    expect(messageWait(new Date(now.getTime() - 3 * 3600_000), now).level).toBe("ok");
    expect(messageWait(new Date(now.getTime() - 24 * 3600_000), now).level).toBe("late");
    expect(messageWait(new Date(now.getTime() - 72 * 3600_000), now).level).toBe("critical");
  });
  it("libellés d'attente lisibles", () => {
    expect(formatWait(0.2)).toBe("moins d'une heure");
    expect(formatWait(30)).toBe("30 h");
    expect(formatWait(96)).toBe("4 jours");
  });
});

describe("silence de l'agence par étape", () => {
  it("délai propre à chaque étape ; pas de suivi pour un dossier décidé", () => {
    expect(silenceState({ status: "evaluation", lastContactAt: ago(3), since: ago(30), now })).toMatchObject({ overdue: false, target: SILENCE_TARGET_DAYS.evaluation });
    expect(silenceState({ status: "evaluation", lastContactAt: ago(6), since: ago(30), now })).toMatchObject({ overdue: true, over: 2 });
    expect(silenceState({ status: "traitement", lastContactAt: ago(6), since: ago(30), now })).toMatchObject({ overdue: false });
    expect(silenceState({ status: "approuve", lastContactAt: ago(90), since: ago(100), now })).toBeNull();
    expect(silenceState({ status: "refuse", lastContactAt: null, since: ago(100), now })).toBeNull();
  });
  it("sans aucun contact enregistré, on compte depuis l'ouverture du dossier", () => {
    expect(silenceState({ status: "documents", lastContactAt: null, since: ago(10), now })).toMatchObject({ days: 10, overdue: true });
  });
});

describe("point d'étape automatique", () => {
  const base = { hasActiveDossier: true, status: "documents", lastProgressUpdateAt: null, lastAgencyContactAt: null, optedOut: false };
  it("dû pour un client actif sans contact récent", () => expect(planProgressUpdate(base, now)).toEqual({ due: true }));
  it("jamais : sans dossier actif, dossier décidé, client qui a coupé les messages", () => {
    expect(planProgressUpdate({ ...base, hasActiveDossier: false }, now)).toEqual({ due: false, reason: "no_active_dossier" });
    expect(planProgressUpdate({ ...base, status: "approuve" }, now)).toEqual({ due: false, reason: "closed" });
    expect(planProgressUpdate({ ...base, optedOut: true }, now)).toEqual({ due: false, reason: "opted_out" });
  });
  it("pas de doublon : un seul tous les 14 jours, et rien si l'agence a écrit récemment", () => {
    expect(planProgressUpdate({ ...base, lastProgressUpdateAt: ago(PROGRESS_UPDATE_EVERY_DAYS - 1) }, now)).toEqual({ due: false, reason: "recent_progress_update" });
    expect(planProgressUpdate({ ...base, lastProgressUpdateAt: ago(PROGRESS_UPDATE_EVERY_DAYS) }, now)).toEqual({ due: true });
    expect(planProgressUpdate({ ...base, lastAgencyContactAt: ago(3) }, now)).toEqual({ due: false, reason: "recent_contact" });
    expect(planProgressUpdate({ ...base, lastAgencyContactAt: ago(8) }, now)).toEqual({ due: true });
  });
  it("message bilingue, factuel, sans promesse de résultat", () => {
    const fr = buildProgressUpdate({ language: "fr", firstName: "Aïcha", dossierRef: "3M-2026-00042", stageLabel: "Dossier ouvert : collecte et contrôle de vos pièces.", teamDoing: null, myTurn: ["Renvoyer 2 pièce(s) à remplacer."], spaceUrl: "https://x.test/mon-espace" });
    expect(fr.body).toContain("à l'étape : Dossier ouvert : collecte et contrôle de vos pièces.");
    expect(fr.body).toContain("De votre côté : Renvoyer 2 pièce(s) à remplacer.");
    expect(fr.body).toContain("ne promet aucun résultat");
    expect(fr.whatsapp).toContain("https://x.test/mon-espace");
    const none = buildProgressUpdate({ language: "fr", firstName: "", dossierRef: "", stageLabel: "Dossier en traitement.", teamDoing: null, myTurn: [], spaceUrl: "u" });
    expect(none.body).toContain("Rien à faire de votre côté pour le moment.");
    const en = buildProgressUpdate({ language: "en", firstName: "Ada", dossierRef: "3M-1", stageLabel: "File being processed.", teamDoing: null, myTurn: [], spaceUrl: "u" });
    expect(en.title).toBe("Progress update on your file");
    expect(en.body).toContain("Nothing is needed from you for now.");
    for (const text of [fr.body, none.body, en.body]) expect(text).not.toMatch(/COMPTE|garantit|guarantee/);
  });
});

describe("branchements", () => {
  it("le point d'étape est désactivé par défaut et respecte les préférences du client", () => {
    const service = read("./services/clientCommunication.ts");
    expect(service).toContain('(row?.value ?? "off")');
    expect(service).toContain("PROGRESS_UPDATE_AUTO");
    expect(service).toContain("whatsappOptIn === 1");
    expect(service).toContain("inQuietHours");
    expect(service).toContain("isWithinSendWindow");
    expect(read("./_core/index.ts")).toContain("startProgressUpdateAuto()");
  });
  it("le bureau Communication est relié au tableau d'administration et au poste de travail", () => {
    expect(read("../client/src/pages/AdminDashboard.tsx")).toContain('<TabsContent value="communication"');
    const bar = read("../client/src/components/AdminWorkQueueBar.tsx");
    for (const id of ["late-messages", "silent-dossiers", "overdue-requests"]) expect(bar).toContain(id);
    const router = read("./routers/adminOps.ts");
    for (const name of ["adminCommunicationDesk", "adminSetProgressUpdateAuto", "adminPreviewProgressUpdates"]) expect(router).toContain(name);
  });
  it("le bureau est en lecture seule (hors réglage du point d'étape)", () => {
    const loader = read("./services/clientCommunication.ts").split("// ── Point d'étape automatique")[0];
    expect(loader).not.toMatch(/\.(insert|update|delete)\(/);
  });
});

describe("espace client : prochaine étape et chronologie après paiement", () => {
  const router = read("./routers/clientSpace.ts");
  it("le client voit le protocole à signer et le solde d'une avance dans « À faire de mon côté »", () => {
    expect(router).toContain('kind: "protocol"');
    expect(router).toContain('kind: "balance"');
    expect(router).toContain("Lire et signer votre protocole d'accord");
    expect(router).toContain("Régler le solde de vos frais d'ouverture");
    expect(router).toContain('ledger.status === "advance"');
  });
  it("la chronologie du client reprend paiement, envoi, versement et signature avec des libellés fixes bilingues", () => {
    for (const text of ["Paiement des frais d'ouverture confirmé", "Reçu et protocole d'accord envoyés", "Versement complémentaire enregistré", "Protocole d'accord signé", "Opening fees payment confirmed", "Agreement protocol signed"]) expect(router).toContain(text);
    // jamais le détail interne du journal (administrateur, montants internes)
    expect(router).not.toMatch(/adminName|adminEmail|details:\s*row\./);
  });
});
