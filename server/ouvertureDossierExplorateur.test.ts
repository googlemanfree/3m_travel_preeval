import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  dedupeExplorerItems,
  explorerFolderOf,
  filterExplorerItems,
  normalizeExplorerItems,
  summarizeExplorerFolders,
} from "../shared/documentExplorer";
import { impliedFileType } from "../shared/fileCoherence";
import { buildCredentialsMessage } from "../client/src/components/AdminClientHandover";

const read = (path: string) => readFileSync(path, "utf8");

describe("ouverture d'un dossier avec accès client", () => {
  it("génère un mot de passe provisoire (jamais par e-mail) quand l'agence ouvre le compte", () => {
    const router = read("server/routers/admin.ts");
    expect(router).toMatch(/accessMode: z\.enum\(\["temporary_password", "invite"\]\)\.default\("temporary_password"\)/);
    expect(router).toMatch(/sendInviteEmail: input\.accessMode === "invite"/);
    expect(router).toMatch(/access\.needsPassword/);
    expect(router).toMatch(/resetCandidatePassword\(db, access\.candidateId/);
    expect(router).toMatch(/clientCredentials,/);
  });

  it("n'écrit jamais le mot de passe dans les journaux", () => {
    const router = read("server/routers/admin.ts");
    const block = router.slice(router.indexOf("importAgencyDossier"), router.indexOf("uploadDocumentForCandidate"));
    expect(block).not.toMatch(/console\.(log|warn|error)\([^)]*temporaryPassword/);
  });

  it("le dépôt en série ne prévient le client qu'une fois", () => {
    expect(read("server/routers/admin.ts")).toMatch(/notify: z\.boolean\(\)\.default\(true\)/);
    expect(read("client/src/components/AdminClientHandover.tsx")).toMatch(/notify: index === items\.length - 1/);
  });

  it("l'écran remet identifiant, mot de passe et message WhatsApp prêt à envoyer", () => {
    const message = buildCredentialsMessage({ fullName: "Awa Ndiaye", loginEmail: "awa@example.com", password: "3M-ABCD-1234", url: "https://www.3mtravelagency.com/espace", expiresAt: "2026-12-06T00:00:00Z" });
    expect(message).toContain("awa@example.com");
    expect(message).toContain("3M-ABCD-1234");
    expect(message).toContain("choisissez votre propre mot de passe");
    expect(read("client/src/pages/AdminDashboard.tsx")).toMatch(/AdminClientHandover/);
  });

  it("propose un type de pièce d'après le nom du fichier", () => {
    expect(impliedFileType("Passeport_Awa.pdf")).toBe("passeport");
    expect(impliedFileType("CV 2026.docx")).toBe("cv");
    expect(impliedFileType("scan0001.jpg")).toBeNull();
  });
});

describe("explorateur de fichiers", () => {
  const rows = [
    { id: 1, fileName: "passeport.pdf", fileType: "passeport", status: "uploaded", uploadedAt: "2026-11-01", fileUrl: "https://x/p.pdf" },
    { id: 2, fileName: "diplome-master.pdf", fileType: "diplome", status: "rejected", rejectionReason: "Illisible", uploadedAt: "2026-11-05", fileUrl: "https://x/d.pdf" },
    { id: 3, documentName: "Équivalence de diplôme", documentType: "evaluation", verificationStatus: "verified", source: "agency_scan", createdAt: "2026-11-09", documentUrl: "https://x/e.pdf" },
    { id: 4, fileName: "cv.pdf", fileType: "cv", status: "verified", uploadedAt: "2026-10-20", fileUrl: "https://x/c.pdf" },
    { id: 5, fileName: "scan.jpg", fileType: "autre", status: "uploaded", uploadedAt: "2026-11-02" },
  ];
  const items = normalizeExplorerItems(rows);

  it("range chaque pièce dans le bon dossier", () => {
    expect(items.map(explorerFolderOf)).toEqual(["identite", "etudes", "agence", "professionnel", "autres"]);
  });

  it("normalise les statuts des deux côtés (candidat et admin)", () => {
    expect(items.map((item) => item.status)).toEqual(["pending", "rejected", "verified", "verified", "pending"]);
    expect(items[1].comment).toBe("Illisible");
  });

  it("filtre, cherche sans tenir compte des accents et trie les pièces à traiter d'abord", () => {
    expect(filterExplorerItems(items, { folder: "etudes", status: "all", search: "", sort: "recent" })).toHaveLength(1);
    expect(filterExplorerItems(items, { folder: "all", status: "all", search: "equivalence", sort: "recent" })).toHaveLength(1);
    expect(filterExplorerItems(items, { folder: "all", status: "all", search: "", sort: "status" })[0].status).toBe("rejected");
    expect(filterExplorerItems(items, { folder: "all", status: "all", search: "", sort: "recent" })[0].name).toBe("Équivalence de diplôme");
  });

  it("compte les pièces à corriger par dossier et garde les dossiers vides visibles", () => {
    const summary = summarizeExplorerFolders(items);
    expect(summary).toHaveLength(7);
    expect(summary.find((folder) => folder.id === "etudes")?.toFix).toBe(1);
    expect(summary.find((folder) => folder.id === "paiements")?.total).toBe(0);
  });

  it("retire les doublons évidents", () => {
    const twice = normalizeExplorerItems([rows[0], { ...rows[0], id: 9 }]);
    expect(dedupeExplorerItems(twice)).toHaveLength(1);
  });

  it("est branché côté candidat et côté administrateur", () => {
    expect(read("client/src/pages/EvaluationSpace.tsx")).toMatch(/<DocumentExplorer\s+audience="candidate"/);
    expect(read("client/src/components/Candidate360Workspace.tsx")).toMatch(/<DocumentExplorer audience="admin"/);
  });
});
