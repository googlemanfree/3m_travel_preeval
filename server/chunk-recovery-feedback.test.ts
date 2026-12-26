import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const projectRoot = resolve(import.meta.dirname, "..");
const readProjectFile = (relativePath: string) =>
  readFileSync(resolve(projectRoot, relativePath), "utf8");

describe("chunk recovery feedback contracts", () => {
  it("keeps page loading calm until recovery starts", () => {
    const fallback = readProjectFile("client/src/components/PageLoadingFallback.tsx");

    expect(fallback).toContain("LAZY_PAGE_TIMEOUT_MS");
    expect(fallback).toContain("secondsLeft");
    expect(fallback).toContain("progressbar");
    expect(fallback).toContain("Chargement de la page…");
    expect(fallback).toContain('"En cours"');
    expect(fallback).not.toContain("${secondsLeft} s");
    expect(fallback).not.toContain("Nouvelle tentative automatique dans");
    expect(fallback).toContain("Récupération automatique en cours");
    expect(fallback).toContain("Nous préparons votre espace");
    expect(fallback).toContain("We are preparing your space");
    expect(fallback).toContain("useLanguage");
    expect(fallback).toContain("3M TRAVEL AGENCY");
    expect(fallback).toContain("route-loader");
    expect(fallback).not.toMatch(/blur-3xl|animate-pulse|shadow-\[0_0_/);
  });

  it("offers a manual retry on the error screen and marks the reload reason", () => {
    const boundary = readProjectFile("client/src/components/ErrorBoundary.tsx");

    expect(boundary).toContain("handleManualRetry");
    expect(boundary).toContain("Réessayer la page");
    expect(boundary).toContain("CHUNK_RELOAD_FLAG_KEY");
    expect(boundary).toContain("reloadAfterChunkFailure");
  });

  it("notifies before and after a network-triggered reload", () => {
    const main = readProjectFile("client/src/main.tsx");
    const notice = readProjectFile("client/src/components/ChunkReloadNotice.tsx");
    const app = readProjectFile("client/src/App.tsx");

    expect(main).toContain('toast.info("Problème réseau détecté"');
    expect(main).toContain("reloadAfterChunkFailure");
    expect(notice).toContain("Rechargement automatique terminé");
    expect(notice).toContain("problème réseau");
    expect(app).toContain("<ChunkReloadNotice />");
  });

  it("offers explicit recovery actions after the countdown expires", () => {
    const fallback = readProjectFile("client/src/components/PageLoadingFallback.tsx");

    expect(fallback).toContain("Recharger la page");
    expect(fallback).toContain("Retour à l’accueil");
    expect(fallback).toContain("window.location.reload");
    expect(fallback).toContain('window.location.href = "/"');
  });
});
