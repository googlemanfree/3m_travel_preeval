import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { HOME_CATALOGUE_INDEX } from "@/data/homeCatalogueIndex.generated";
import { buildHomeCatalogueIndex } from "@/lib/homeCatalogueIndexSource";
import { PREFETCH_3G_PATHS, prefetchPolicy } from "@/lib/lazyWithTimeout";

const read = (file: string) => readFileSync(resolve(process.cwd(), file), "utf8");

describe("accueil allégé pour les connexions lentes", () => {
  it("l'index léger généré correspond exactement au catalogue complet (sinon : npx tsx scripts/generate-home-catalogue-index.mts)", () => {
    expect(HOME_CATALOGUE_INDEX).toEqual(buildHomeCatalogueIndex());
  });

  it("les composants de l'accueil n'importent plus le catalogue complet de façon statique", () => {
    for (const file of ["client/src/components/ServicesOverviewSection.tsx", "client/src/components/HomeLiveStrips.tsx", "client/src/data/worldDestinationDirectory.ts", "client/src/components/HomeSearchBar.tsx"]) {
      const source = read(file);
      expect(source, file).not.toMatch(/import \{[^}]*\} from "@\/(data\/procedures107Complete|lib\/publicDestinationCatalog)"/);
    }
    // La recherche charge le catalogue à la première interaction seulement.
    expect(read("client/src/components/HomeSearchBar.tsx")).toContain('import("@/data/procedures107Complete")');
    // La garde d'administration n'est plus dans le premier chargement public.
    expect(read("client/src/App.tsx")).toContain('const AdminGuard = lazyRoutePage(() => import("./components/AdminGuard"));');
    expect(read("client/src/App.tsx")).not.toContain('import AdminGuard from "./components/AdminGuard";');
  });

  it("préchargement selon le réseau : rien en économie de données / 2G, le parcours principal en 3G, tout ailleurs", () => {
    expect(prefetchPolicy({ saveData: true, effectiveType: "4g" })).toBe("none");
    expect(prefetchPolicy({ effectiveType: "2g" })).toBe("none");
    expect(prefetchPolicy({ effectiveType: "slow-2g" })).toBe("none");
    expect(prefetchPolicy({ effectiveType: "3g" })).toBe("priority");
    expect(prefetchPolicy({ effectiveType: "4g" })).toBe("all");
    expect(prefetchPolicy(undefined)).toBe("all");
    const preloads = read("client/src/App.tsx");
    for (const path of PREFETCH_3G_PATHS) expect(preloads, path).toContain(`["${path}", `);
  });
});
