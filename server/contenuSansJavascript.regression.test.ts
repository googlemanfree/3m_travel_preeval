import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { composePublicPrerender, getIndexablePublicPaths } from "./publicPrerender";
import { PRERENDER_SNAPSHOTS } from "./prerenderSnapshots.generated";

const root = resolve(__dirname, "..");
const config = JSON.parse(readFileSync(resolve(root, "scripts/prerender-snapshot-paths.json"), "utf8")) as { exclude: string[]; paths: string[] };
const template = '<!doctype html><html lang="fr"><head><title>x</title><meta name="description" content="y" /><link rel="canonical" href="https://www.3mtravelagency.com/" /></head><body><div id="root"><!--prerender-app--></div></body></html>';
const words = (html: string) => html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<noscript[\s\S]*?<\/noscript>|<[^>]+>/g, " ").split(/\s+/).filter(Boolean).length;
const mainOf = (html: string) => html.match(/<main class="seo-prerender"[\s\S]*?<\/main>/)?.[0] ?? html;

describe("contenu lisible sans JavaScript (instantanés de texte)", () => {
  it("chaque page listée a un instantané, sauf les exclusions explicites (pages juridiques ou dynamiques)", () => {
    for (const path of config.paths) {
      if (config.exclude.includes(path)) { expect(PRERENDER_SNAPSHOTS[path], path).toBeUndefined(); continue; }
      expect(PRERENDER_SNAPSHOTS[path], `${path} : relancer node scripts/make-prerender-snapshots.mjs`).toBeTruthy();
    }
    expect(Object.keys(PRERENDER_SNAPSHOTS).every((p) => config.paths.includes(p) && !config.exclude.includes(p))).toBe(true);
  });

  it("les pages juridiques et dynamiques restent exclues", () => {
    for (const path of ["/conditions-utilisation", "/mentions-legales", "/accessibilite", "/avis", "/flights", "/pays", "/quoi-de-neuf", "/outils/liste-de-pieces", "/3m-solutions"]) {
      expect(config.exclude, path).toContain(path);
      expect(PRERENDER_SNAPSHOTS[path], path).toBeUndefined();
    }
  });

  it("aucune page indexable ne reste mince (< 180 mots) sans être exclue explicitement", () => {
    const thin: string[] = [];
    for (const path of getIndexablePublicPaths()) {
      if (config.exclude.includes(path)) continue;
      const count = words(mainOf(composePublicPrerender(template, path).html));
      if (count < 180 && !["/outils/parcours-mobilite", "/pre-evaluation", "/verifier-document"].includes(path)) thin.push(`${path} (${count})`);
    }
    expect(thin, "ajouter ces pages à scripts/prerender-snapshot-paths.json puis régénérer").toEqual([]);
  });

  it("le HTML initial contient le texte capturé, sans élément parasite (menu, lien d'évitement, boutons)", () => {
    const html = composePublicPrerender(template, "/etudes").html;
    expect(html).toContain('data-prerender-snapshot="true"');
    expect(words(mainOf(html))).toBeGreaterThan(400);
    const snapshot = PRERENDER_SNAPSHOTS["/etudes"];
    expect(snapshot).toContain("Nous ne promettons ni admission ni visa");
    expect(snapshot).not.toContain("Aller au contenu principal");
    expect(snapshot).not.toMatch(/<(button|input|form|nav|header|footer|script|svg)\b/i);
    expect(snapshot).not.toMatch(/<h1\b/i);
  });

  it("les instantanés n'embarquent aucun lien de partage, mailto ou tel", () => {
    for (const [path, html] of Object.entries(PRERENDER_SNAPSHOTS)) {
      expect(html, path).not.toMatch(/href="(mailto:|tel:|javascript:|https?:\/\/(wa\.me|api\.whatsapp\.com))/i);
      expect(html.length, path).toBeLessThan(15000);
    }
  });

  it("l'instantané ne change aucun texte juridique ni identité : les pages juridiques gardent leur HTML initial d'origine", () => {
    for (const path of ["/mentions-legales", "/conditions-utilisation", "/accessibilite"]) {
      expect(composePublicPrerender(template, path).html, path).not.toContain("data-prerender-snapshot");
    }
  });

  it("le générateur et son contrôle de fraîcheur sont branchés au contrôle avant publication", () => {
    const pre = readFileSync(resolve(root, "scripts/pre-publish-check.mjs"), "utf8");
    expect(pre).toContain("make-prerender-snapshots.mjs");
    expect(pre).toContain("--check");
    const generator = readFileSync(resolve(root, "scripts/make-prerender-snapshots.mjs"), "utf8");
    expect(generator).toContain("#contenu-principal");
    expect(generator).toContain("--check");
  });
});
