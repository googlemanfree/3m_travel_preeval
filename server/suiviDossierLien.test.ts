import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TRACKING_LINK_DAYS, TRACKING_TOKEN_PATTERN, buildTrackingMessage, buildTrackingView, publicFirstName } from "../shared/dossierTracking";

const read = (path: string) => readFileSync(resolve(__dirname, "..", path), "utf8");

const store = vi.hoisted(() => new Map<string, string>());
vi.mock("./services/documentDrafts", () => ({
  readDraftSetting: async (_db: unknown, key: string) => store.get(key) ?? null,
  writeDraftSetting: async (_db: unknown, key: string, value: string) => { store.set(key, value); },
}));
import { issueTrackingLink, isTrackableRef, resolveTrackingToken, revokeTrackingLink } from "./services/trackingLinks";

describe("suivi de dossier · vue publique", () => {
  it("ne montre qu'un prénom et l'initiale du dernier nom", () => {
    expect(publicFirstName("Awa Marie Ndiaye")).toBe("Awa N.");
    expect(publicFirstName("Moussa")).toBe("Moussa");
    expect(publicFirstName("   ")).toBe("");
  });
  it("marque les étapes faites, en cours et à venir, sans jamais afficher « Refusé » sur le lien partagé", () => {
    const view = buildTrackingView({ fullName: "Awa Ndiaye", stage: "documents", destination: "Canada", visaType: "Études" });
    expect(view.steps.map((step) => step.state)).toEqual(["done", "done", "done", "current", "todo", "todo"]);
    expect(view.project).toBe("Études · Canada");
    expect(view.nextStep).toMatch(/Déposez les pièces manquantes/);
    const refused = buildTrackingView({ fullName: "Awa Ndiaye", stage: "refuse" });
    expect(refused.steps.some((step) => /refus/i.test(step.label))).toBe(false);
    expect(refused.headline).toBe("Une décision a été rendue sur votre dossier.");
    expect(refused.nextStep).toMatch(/Contactez votre conseiller/);
  });
  it("ne contient AUCUNE donnée de contact, de paiement ou interne (liste blanche de champs)", () => {
    const view = buildTrackingView({ fullName: "Awa Ndiaye", stage: "traitement", missing: ["Passeport", "Passeport", " "], toReplace: ["Photo"], pendingReview: 2.9, updatedAt: "2026-11-20T10:00:00Z" } as never);
    expect(Object.keys(view).sort()).toEqual(["firstName", "headline", "lastUpdate", "missing", "nextStep", "pendingReview", "project", "steps", "toReplace"].sort());
    expect(view.missing).toEqual(["Passeport"]);
    expect(view.pendingReview).toBe(2);
    expect(JSON.stringify(view)).not.toMatch(/@|\+237|FCFA|XAF|password|token/i);
  });
  it("ignore une destination « non spécifiée » et une date illisible", () => {
    const view = buildTrackingView({ fullName: "Awa", stage: "nouveau", destination: "Non spécifiée", visaType: "", updatedAt: "pas une date" });
    expect(view.project).toBe("");
    expect(view.lastUpdate).toBeNull();
  });
  it("le message au client donne le lien, la durée de validité et demande de ne pas le partager", () => {
    const message = buildTrackingMessage({ fullName: "Awa Ndiaye", url: "https://x.test/suivi/abc" });
    expect(message).toContain("Bonjour Awa,");
    expect(message).toContain("https://x.test/suivi/abc");
    expect(message).toContain(`${TRACKING_LINK_DAYS} jours`);
    expect(message).toMatch(/personnel/);
  });
});

describe("suivi de dossier · lien privé", () => {
  beforeEach(() => store.clear());
  const db = {} as never;
  const now = new Date("2026-11-30T10:00:00Z");

  it("génère un jeton aléatoire de 192 bits, dont seule l'empreinte est conservée", async () => {
    const link = await issueTrackingLink(db, { ref: "agency_7", by: "a@3m.test" }, now);
    expect(link.token).toMatch(TRACKING_TOKEN_PATTERN);
    expect([...store.keys()].some((key) => key.includes(link.token))).toBe(false);
    expect([...store.values()].some((value) => value.includes(link.token))).toBe(false);
    expect(await resolveTrackingToken(db, link.token, now)).toBe("agency_7");
    const second = await issueTrackingLink(db, { ref: "online_9", by: "a@3m.test" }, now);
    expect(second.token).not.toBe(link.token);
  });
  it("un nouveau lien REMPLACE l'ancien du même dossier (un seul lien actif)", async () => {
    const first = await issueTrackingLink(db, { ref: "account_3", by: "a@3m.test" }, now);
    const second = await issueTrackingLink(db, { ref: "account_3", by: "b@3m.test" }, now);
    expect(await resolveTrackingToken(db, first.token, now)).toBeNull();
    expect(await resolveTrackingToken(db, second.token, now)).toBe("account_3");
  });
  it("expire au bout de 90 jours et se révoque immédiatement", async () => {
    const link = await issueTrackingLink(db, { ref: "online_5", by: "a@3m.test" }, now);
    expect(await resolveTrackingToken(db, link.token, new Date(now.getTime() + (TRACKING_LINK_DAYS - 1) * 86_400_000))).toBe("online_5");
    expect(await resolveTrackingToken(db, link.token, new Date(now.getTime() + (TRACKING_LINK_DAYS + 1) * 86_400_000))).toBeNull();
    expect(await revokeTrackingLink(db, "online_5")).toBe(true);
    expect(await resolveTrackingToken(db, link.token, now)).toBeNull();
    expect(await revokeTrackingLink(db, "online_5")).toBe(false);
  });
  it("refuse tout jeton mal formé ou inconnu, sans rien révéler", async () => {
    for (const bad of ["", "abc", "x".repeat(31), "x".repeat(33), "../../etc/passwd", `${"a".repeat(31)}$`, "a".repeat(32)]) expect(await resolveTrackingToken(db, bad, now), bad).toBeNull();
  });
  it("ne génère de lien que pour une vraie référence de dossier", async () => {
    for (const ok of ["online_1", "agency_22", "account_333"]) expect(isTrackableRef(ok)).toBe(true);
    for (const bad of ["evaluation_1", "online_", "online_x", "x_1", "online_1;DROP", "online_12345678901"]) expect(isTrackableRef(bad), bad).toBe(false);
    await expect(issueTrackingLink(db, { ref: "evaluation_1", by: "a" }, now)).rejects.toThrow();
  });
});

describe("suivi de dossier · câblage", () => {
  const router = read("server/routers/dossierTracking.ts");
  it("générer et révoquer exigent une session administrateur ; la lecture publique répond toujours pareil en cas d'erreur", () => {
    expect((router.match(/requireValidAdminSession/g) ?? []).length).toBeGreaterThanOrEqual(3);
    expect(router).toContain("tracking_link_issued");
    expect(router).toContain("tracking_link_revoked");
    const view = router.slice(router.indexOf("view: publicProcedure"));
    expect(view).not.toContain("requireValidAdminSession");
    expect((view.match(/throw invalid/g) ?? []).length).toBe(3);
    expect(view).toContain("Ce lien est invalide ou a expiré");
  });
  it("la page est publique, non indexée, sans coordonnées ; le lien est exclu des robots ; le bouton est dans le cockpit", () => {
    expect(read("client/src/App.tsx")).toContain('<Route path={"/suivi/:token"} component={DossierTracking} />');
    const page = read("client/src/pages/DossierTracking.tsx");
    expect(page).toContain("noindex, nofollow");
    expect(page).not.toMatch(/email|phone|whatsapp/i);
    expect(read("client/public/robots.txt")).toContain("Disallow: /suivi/");
    expect(read("client/src/components/ActiveDossierCockpit.tsx")).toContain("<TrackingLinkButton");
    expect(read("server/routers.ts")).toContain("dossierTracking: dossierTrackingRouter");
  });
  it("le service de lecture ne sélectionne aucune colonne de contact ou de paiement pour la vue publique", () => {
    const service = read("server/services/trackingLinks.ts");
    const viewPart = service.slice(service.indexOf("export async function loadTrackingView"));
    expect(viewPart).not.toMatch(/phone|whatsapp|paymentAmount|paymentStatus|adminNote|scoring/i);
  });
});
