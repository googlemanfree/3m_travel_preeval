import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

/** Base factice : chaque lecture rend le jeu suivant ; toutes les méthodes de chaînage sont acceptées. */
function fakeDb(datasets: unknown[][], fail = false) {
  let index = 0;
  const chain: any = new Proxy({}, { get: (_t, prop) => (prop === "limit" ? async () => { if (fail) throw new Error("base indisponible"); return datasets[index++] ?? []; } : () => chain) });
  return { select: () => chain } as never;
}

describe("synthèse : toutes les pièces du candidat, avec son accord", () => {
  it("reprend les pièces déposées dans l'espace et en agence ; écarte les pièces refusées ; repère le CV", async () => {
    const { loadCandidateDeposits } = await import("./services/bilanAuto/dbAdapters");
    const db = fakeDb([
      [
        { id: 1, fileType: "cv", fileName: "cv.pdf", fileUrl: "https://f/cv.pdf", status: "uploaded" },
        { id: 2, fileType: "diplome", fileName: "licence.pdf", fileUrl: "https://f/licence.pdf", status: "verified" },
        { id: 3, fileType: "passeport", fileName: "passeport.pdf", fileUrl: "https://f/p.pdf", status: "rejected" },
        { id: 4, fileType: "releve_notes", fileName: "releves.pdf", fileUrl: "https://f/r.pdf", status: "uploaded" },
      ],
      [{ id: 9, type: "diplome", name: "master.pdf", url: "https://f/master.pdf", status: "pending" }],
    ]);
    const sources = await loadCandidateDeposits(db, { candidateId: 5, email: "awa@example.com" });
    expect(sources.map((source) => source.id)).toEqual(["file-1", "file-2", "file-4", "agency-9"]);
    expect(sources.find((source) => source.id === "file-1")).toMatchObject({ isCv: true, kind: "cv" });
    expect(sources.find((source) => source.id === "file-4")?.kind).toBe("diplome");
    expect(sources.find((source) => source.id === "agency-9")).toMatchObject({ kind: "diplome", isCv: false });
  });

  it("ne lève jamais : un problème de lecture laisse l'analyse continuer avec les pièces de l'évaluation", async () => {
    const { loadCandidateDeposits } = await import("./services/bilanAuto/dbAdapters");
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    expect(await loadCandidateDeposits(fakeDb([], true), { candidateId: 5, email: "a@b.fr" })).toEqual([]);
  });

  it("le consentement du candidat reste la condition de toute lecture ; le CV de l'évaluation prime sur celui de l'espace", () => {
    const adapters = read("server/services/bilanAuto/dbAdapters.ts");
    expect(adapters).toContain("Sans l'accord du candidat à la lecture de son CV, aucun fichier n'est téléchargé ni lu.");
    expect(adapters).toMatch(/if \(options\.content && consented\) \{\s+for \(let index = 0; index < docRows\.length/);
    expect(adapters).toContain("const cvUrl = ev.cvFileUrl ?? depositedCv?.url ?? null;");
    expect(read("server/routers/placementPortal.ts")).toContain("Le consentement à la lecture reste celui de l'évaluation : sans lui, rien n'est transmis au modèle.");
  });
});
