import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const read = (relativePath: string) => readFileSync(resolve(process.cwd(), relativePath), "utf8");

describe("public critical page boot resilience", () => {
  // Ces pages ne sont plus dans le lot d'entrée (JS de l'accueil allégé), mais elles restent protégées contre la page
  // blanche : préchargées AVANT le premier rendu quand on arrive dessus, préchargées pendant les temps morts sinon.
  it("preloads the conversion and procedure pages before the first render instead of showing a lazy fallback", () => {
    const app = read("client/src/App.tsx");
    const main = read("client/src/main.tsx");
    const criticalPages = [
      "Flights",
      "VisaEtudes",
      "Schengen",
      "Formation",
      "CniPasseport",
      "Services",
      "DestinationsHub",
      "Evisa",
      "About",
      "Contact",
      "HowItWorks",
      "Tourism",
      "PartnersHub",
      "ProceduresAdvanced",
    ];

    for (const page of criticalPages) {
      expect(app).toContain(`const ${page} = lazyRoutePage(() => import("./pages/${page}"));`);
      expect(app).not.toContain(`const ${page} = lazyWithTimeout(() => import("./pages/${page}"));`);
      expect(app).toMatch(new RegExp(`\\["/[^"]*", ${page}\\]`));
    }
    expect(main).toContain("preloadRouteForPath(INITIAL_ROUTE_PRELOADS, window.location.pathname, INITIAL_ROUTE_PRELOAD_MAX_WAIT_MS).finally(renderApp)");
    expect(main).toContain("prefetchRoutesWhenIdle(INITIAL_ROUTE_PRELOADS)");
  });

  it("keeps lazy route pages on the shared timeout/retry loader and never remounts a mounted page", () => {
    const helper = read("client/src/lib/lazyWithTimeout.ts");
    expect(helper).toContain("export function lazyRoutePage");
    expect(helper).toContain("loadWithTimeout(loader, timeoutMs, retries)");
    expect(helper).toContain("const [Direct] = useState<T | undefined>(() => loaded);");
    // Un échec de préchargement n'est pas mémorisé : le rendu retente puis passe par la récupération habituelle.
    expect(helper).toContain("pending = undefined;");
  });

  it("keeps the global prerender guard and boot-slow recovery", () => {
    const html = read("client/index.html");
    expect(html).toContain("html.app-ready .seo-prerender");
    expect(html).toContain("html.app-boot-slow:not(.app-ready) .seo-prerender");
    expect(html).toContain("window.setTimeout(function ()");
  });
});
