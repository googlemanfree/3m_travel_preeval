import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { buildRelanceMessage, isRelanceAction, normalizeWhatsappNumber, RELANCE_ACTIONS, whatsappLink } from "../shared/candidateRelance";
import { NEXT_ACTION_KEYS } from "../shared/candidateListMeta";

const read = (path: string) => readFileSync(resolve(__dirname, "..", path), "utf8");

describe("relance WhatsApp · numéro et message", () => {
  it("normalise les numéros (indicatif, 00, local camerounais) et refuse les numéros inutilisables", () => {
    expect(normalizeWhatsappNumber("+237 6 55 12 34 56")).toBe("237655123456");
    expect(normalizeWhatsappNumber("00237655123456")).toBe("237655123456");
    expect(normalizeWhatsappNumber("655123456")).toBe("237655123456");
    expect(normalizeWhatsappNumber("+33 6 12 34 56 78")).toBe("33612345678");
    expect(normalizeWhatsappNumber("")).toBeNull();
    expect(normalizeWhatsappNumber(null)).toBeNull();
    expect(normalizeWhatsappNumber("12345")).toBeNull();
    expect(normalizeWhatsappNumber("1234567890123456")).toBeNull();
  });
  it("un message par action à relancer, aucun pour les tâches internes", () => {
    for (const key of NEXT_ACTION_KEYS) {
      const message = buildRelanceMessage(key, { fullName: "Moïse Fabrice Tchoua", destination: "Canada" });
      if (RELANCE_ACTIONS.includes(key)) {
        expect(message, key).toContain("Bonjour Moïse,");
        expect(message, key).toContain("3M TRAVEL AGENCY");
      } else {
        expect(message, key).toBeNull();
        expect(isRelanceAction(key)).toBe(false);
      }
    }
  });
  it("le message ne contient jamais de mot de passe ni de montant, et omet une destination non précisée", () => {
    for (const key of RELANCE_ACTIONS) {
      const message = buildRelanceMessage(key, { fullName: "Aïcha", destination: "Non spécifiée", url: "https://exemple.test/mon-espace" })!;
      expect(message).not.toMatch(/mot de passe|FCFA|€|\d{4,}/i);
      expect(message).not.toContain("Non spécifiée");
      expect(message).toContain("https://exemple.test/mon-espace");
    }
  });
  it("le lien wa.me encode le message et se tait sans numéro", () => {
    const href = whatsappLink("+237655123456", "Bonjour & merci")!;
    expect(href).toBe("https://wa.me/237655123456?text=Bonjour%20%26%20merci");
    expect(whatsappLink("abc", "x")).toBeNull();
  });
});

describe("relance WhatsApp · journal partagé", () => {
  it("n'accepte que de vraies références de candidats", async () => {
    const { isValidCandidateRef } = await import("./services/candidateRelanceLog");
    for (const ok of ["online_1", "agency_22", "account_1380001", "evaluation_5"]) expect(isValidCandidateRef(ok)).toBe(true);
    for (const bad of ["", "online_", "online_x", "x_1", "online_1;DROP", "../etc", "online_12345678901"]) expect(isValidCandidateRef(bad)).toBe(false);
  });
  it("écrit une entrée par référence valide, sans contenu de message", async () => {
    const writes: Array<[string, string]> = [];
    vi.resetModules();
    vi.doMock("./services/documentDrafts", () => ({ writeDraftSetting: async (_db: unknown, key: string, value: string) => { writes.push([key, value]); } }));
    const { recordRelance } = await import("./services/candidateRelanceLog");
    await recordRelance({} as never, "account_7", { at: "2026-11-29T10:00:00.000Z", action: "follow", by: "a@b.c" });
    expect(writes).toEqual([["relance:account_7", JSON.stringify({ at: "2026-11-29T10:00:00.000Z", action: "follow", by: "a@b.c" })]]);
    vi.doUnmock("./services/documentDrafts");
  });
});

describe("relance WhatsApp · câblage", () => {
  it("la liste porte la sélection, le bouton par ligne et la relance par lot", () => {
    const client = read("client/src/pages/CandidatesManager.tsx");
    expect(client).toContain('data-testid="select-all"');
    expect(client).toContain('data-testid="select-row"');
    expect(client).toContain('data-testid="selection-bar"');
    expect(client).toContain("<RelanceButton");
    expect(client).toContain("<RelanceBatchDialog");
    const component = read("client/src/components/CandidateRelance.tsx");
    expect(component).toContain('data-testid="relance-whatsapp"');
    expect(component).toContain('rel="noopener noreferrer"');
    expect(component).toContain("logRelance");
  });
  it("les procédures exigent une session administrateur et journalisent sans le message", () => {
    const router = read("server/routers/adminCandidateManagement.ts");
    const block = router.slice(router.indexOf("relanceLog: publicProcedure"), router.indexOf("list: publicProcedure.input(candidateFilterSchema)"));
    expect((block.match(/requireAdminSessionFromCookie/g) ?? []).length).toBe(2);
    expect(block).toContain("candidate_whatsapp_relance");
    expect(block).not.toMatch(/details:[^}]*message/i);
  });
});
