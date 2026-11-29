import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { duplicateIndex, findDuplicateGroups, normalizeName, normalizePhoneKey, type DuplicateRow } from "../shared/candidateDuplicates";

const read = (path: string) => readFileSync(resolve(__dirname, "..", path), "utf8");
const row = (over: Partial<DuplicateRow> & { id: string }): DuplicateRow => ({ source: "web", fullName: "Awa Ndiaye", email: "awa@mail.cm", phone: "+237 655 12 34 56", destination: "Canada", visaType: "Permis de travail", paymentStatus: "non_paye", documentsCount: 0, createdAt: "2026-01-01T00:00:00Z", ...over });

describe("doublons probables · règles", () => {
  it("normalise noms et téléphones", () => {
    expect(normalizeName("  Éloïse  ZÈBRE ")).toBe("eloise zebre");
    expect(normalizeName("Zèbre Éloïse")).toBe("eloise zebre");
    expect(normalizePhoneKey("+237 6 55 12 34 56")).toBe("55123456");
    expect(normalizePhoneKey("123")).toBe("");
  });
  it("règle A : même e-mail + destination + procédure sur deux dossiers", () => {
    const groups = findDuplicateGroups([row({ id: "online_1" }), row({ id: "agency_2", source: "agence", createdAt: "2026-02-01T00:00:00Z" }), row({ id: "online_3", destination: "France" })]);
    expect(groups).toHaveLength(1);
    expect(groups[0].kind).toBe("meme_dossier");
    expect(groups[0].members.map((m) => m.id).sort()).toEqual(["agency_2", "online_1"]);
    expect(groups[0].suggestedKeepId).toBe("online_1"); // à égalité, le plus ancien
  });
  it("le dossier payé est conservé et jamais archivable ; le plus de pièces vient ensuite", () => {
    const [group] = findDuplicateGroups([row({ id: "online_1", documentsCount: 5 }), row({ id: "online_2", paymentStatus: "paye", createdAt: "2026-03-01T00:00:00Z" }), row({ id: "online_3", documentsCount: 1 })]);
    expect(group.suggestedKeepId).toBe("online_2");
    const byId = Object.fromEntries(group.members.map((m) => [m.id, m]));
    expect(byId.online_2.archivable).toBe(false);
    expect(byId.online_1.archivable).toBe(true);
    expect(byId.online_3.archivable).toBe(true);
  });
  it("deux dossiers payés : un seul est proposé à garder, l'autre est protégé", () => {
    const [group] = findDuplicateGroups([row({ id: "online_1", paymentStatus: "paye" }), row({ id: "online_2", paymentStatus: "paye", createdAt: "2026-02-01T00:00:00Z" })]);
    const other = group.members.find((m) => m.id !== group.suggestedKeepId)!;
    expect(other.archivable).toBe(false);
    expect(other.archiveBlockedReason).toMatch(/payé/);
  });
  it("règle B : même nom (ordre indifférent) + même téléphone, e-mails différents ; un compte n'est jamais archivable", () => {
    const groups = findDuplicateGroups([
      row({ id: "online_1", fullName: "Ndiaye Awa", email: "a@x.cm" }),
      row({ id: "account_9", source: "compte", fullName: "Awa NDIAYE", email: "b@x.cm", destination: "Non spécifiée" }),
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0].kind).toBe("meme_personne");
    expect(groups[0].members.find((m) => m.id === "account_9")!.archivable).toBe(false);
  });
  it("ne fabrique pas de faux doublons : homonymes à téléphone différent, nom d'un seul mot, même e-mail seul, données de test", () => {
    expect(findDuplicateGroups([row({ id: "online_1", email: "a@x.cm" }), row({ id: "online_2", email: "b@x.cm", phone: "+237 677 00 00 01" })])).toEqual([]);
    expect(findDuplicateGroups([row({ id: "online_1", fullName: "Awa", email: "a@x.cm" }), row({ id: "online_2", fullName: "Awa", email: "b@x.cm" })])).toEqual([]);
    expect(findDuplicateGroups([row({ id: "online_1" }), row({ id: "online_2", destination: "France" })])).toEqual([]);
    expect(findDuplicateGroups([row({ id: "online_1", isTest: true }), row({ id: "online_2", isTest: true })])).toEqual([]);
  });
  it("l'index donne le groupe de chaque ligne concernée", () => {
    const groups = findDuplicateGroups([row({ id: "online_1" }), row({ id: "online_2" }), row({ id: "online_9", email: "z@z.cm", fullName: "Autre Personne", phone: "+237 600 00 00 00" })]);
    const index = duplicateIndex(groups);
    expect(Object.keys(index).sort()).toEqual(["online_1", "online_2"]);
  });
});

describe("doublons probables · câblage", () => {
  it("l'écran réutilise la corbeille réversible existante, avec confirmation", () => {
    const component = read("client/src/components/CandidateDuplicates.tsx");
    expect(component).toContain("trpc.admin.archiveDuplicateRecord.useMutation");
    expect(component).toContain('confirmation: "CORBEILLE"');
    expect(component).toContain("window.confirm");
    expect(component).toContain('data-testid="duplicate-badge"');
    const client = read("client/src/pages/CandidatesManager.tsx");
    expect(client).toContain("<DuplicatesDialog");
    expect(client).toContain("<DuplicateBadge");
    expect(client).toContain('data-testid="duplicates-open"');
  });
  it("la détection est en lecture seule et réservée à une session administrateur", () => {
    const router = read("server/routers/adminCandidateManagement.ts");
    const block = router.slice(router.indexOf("duplicateGroups: publicProcedure"), router.indexOf("relanceLog: publicProcedure"));
    expect(block).toContain("requireAdminSessionFromCookie");
    expect(block).not.toMatch(/\.(update|delete|insert)\(/);
  });
});
