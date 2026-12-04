import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = resolve(__dirname, "..");
const read = (file: string) => readFileSync(resolve(root, file), "utf8");
const sourceFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(entry.name) && !/\.test\./.test(entry.name) ? [path] : [];
  });

describe("avis : étoiles et langue", () => {
  const page = read("client/src/pages/CountryDetailPage.tsx");

  it("les étoiles d'avis ont un rôle image (aria-label interdit sur une div sans rôle)", () => {
    expect(page).toContain('role="img" aria-label={`${review.rating ?? 0} / 5`}');
    expect(page).not.toContain('<div className="flex gap-0.5 mb-2" aria-label=');
  });

  it("les avis en français affichés sur une page anglaise sont marqués lang=\"fr\"", () => {
    expect(page).toContain("const looksFrench");
    expect(page).toContain("lang={locale === 'en' && looksFrench(review.reviewText) ? 'fr' : undefined}");
  });
});

describe("contraste du petit texte orange et ambre", () => {
  it("plus aucun texte text-xs en amber-600 ou orange-600 (contraste < 4,5 sur fond clair)", () => {
    const offenders = sourceFiles(resolve(root, "client/src")).filter((file) => {
      const source = readFileSync(file, "utf8");
      return [...source.matchAll(/className="([^"]*)"/g)].some(([, classes]) => /\btext-xs\b/.test(classes) && /\btext-(amber|orange)-600\b/.test(classes));
    });
    expect(offenders).toEqual([]);
  });

  it("les titres de /vols utilisent amber-700", () => {
    const flights = read("client/src/components/FlightDiscoverySections.tsx");
    expect(flights).toContain("uppercase tracking-widest text-amber-700\">Avis de nos clients");
    expect(flights).toContain("uppercase tracking-widest text-amber-700\">Meilleures offres");
  });
});

describe("liens directs (sans passer par une redirection)", () => {
  const app = read("client/src/App.tsx");
  const aliases = [...app.matchAll(/<Route path=\{"([^"]+)"\}>\{\(\) => <Redirect to=/g)].map((m) => m[1]);

  it("l'application déclare bien des alias redirigés", () => {
    expect(aliases.length).toBeGreaterThan(30);
    expect(aliases).toContain("/evisa-demande");
  });

  it("aucune page ni composant ne pointe vers un alias redirigé (href ou to)", () => {
    const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
    const offenders: string[] = [];
    for (const file of sourceFiles(resolve(root, "client/src"))) {
      if (file.endsWith("App.tsx")) continue;
      const source = readFileSync(file, "utf8");
      for (const alias of aliases) {
        if (new RegExp(`(?:href|to)=\\{?["'\`]${escape(alias)}["'\`?#]`).test(source)) offenders.push(`${file.replace(`${root}/`, "")} → ${alias}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("« Lancer ma procédure » conserve la destination choisie", () => {
    expect(read("client/src/pages/CountryComparisonPage.tsx")).toContain("href={`/?destination=${country.id}#evaluation-multi`}");
  });

  it("/evisa mène directement à la demande", () => {
    const evisa = read("client/src/pages/Evisa.tsx");
    expect(evisa).toContain('<Link href="/evisas/request">');
    expect(evisa).not.toContain("/evisa-demande");
  });
});

describe("contrôle d'accessibilité après publication", () => {
  it("lance axe sur 12 pages au format téléphone et signale serious/critical", () => {
    const script = read("scripts/post-publish-check.mjs");
    expect(script).toContain("@axe-core/playwright");
    expect(script).toContain('["serious", "critical"]');
    expect(script).toContain("12 pages vérifiées");
  });
});
