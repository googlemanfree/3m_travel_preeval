import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { BRAND } from "../shared/brandHtml";
import { FORBIDDEN_LEGACY_MENTIONS, LEGAL_ENTITY, LEGAL_ENTITY_EN, LEGAL_FOOTER_FR, LEGAL_IDENTITY, LEGAL_IDS_FR, LEGAL_LINE, SHOW_SINCE_STATEMENT, SINCE_SHORT_EN, SINCE_SHORT_FR, SINCE_STATEMENT_EN, SINCE_STATEMENT_FR } from "../shared/legalIdentity";
import { COMPANY_PROFILE, GROUP_LEGAL_NAME } from "../client/src/lib/companyContacts";
import { composePublicPrerender } from "./publicPrerender";
import { renderOgImageSvg } from "./seoAssets";

const root = resolve(__dirname, "..");
const read = (path: string) => readFileSync(resolve(root, path), "utf8");

/** Tous les fichiers texte du dépôt qui peuvent porter une mention légale (hors dépendances, build, formulaires binaires). */
function textFiles(): string[] {
  const out: string[] = [];
  const skipDir = new Set(["node_modules", "dist", ".git", "forms", "test-results", "drizzle"]);
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name);
      const stat = statSync(full);
      if (stat.isDirectory()) { if (!skipDir.has(name)) walk(full); continue; }
      if (/\.(ts|tsx|mts|mjs|js|json|md|txt|html|css|py)$/.test(name) && stat.size < 3_000_000) out.push(full);
    }
  };
  for (const dir of ["client/src", "client/public", "server", "shared", "scripts", "docs"]) if (existsSync(resolve(root, dir))) walk(resolve(root, dir));
  for (const file of readdirSync(root)) if (/\.(md|mjs|txt)$/.test(file)) out.push(resolve(root, file));
  return out;
}
const FILES = textFiles();
const SELF = ["identiteLegale.test.ts", "legalIdentity.ts"];
const scanned = FILES.filter((file) => !SELF.some((name) => file.endsWith(name)));

describe("identité légale : source unique", () => {
  it("les données officielles sont celles de la direction", () => {
    expect(LEGAL_IDENTITY).toMatchObject({ legalName: "3M GROUP SARL", brandName: "3M TRAVEL AGENCY", legalForm: "SARL unipersonnelle", rccm: "CM-NSI-01-2026-B13-01038", niu: "M092618996818Q", shareCapital: "1 000 000 FCFA" });
    expect(LEGAL_ENTITY).toBe("3M GROUP SARL (SARL unipersonnelle, capital 1 000 000 FCFA)");
    expect(LEGAL_ENTITY_EN).toContain("capital FCFA 1,000,000");
  });
  it("le site, la marque et le papier à en-tête lisent ce fichier (aucune copie parallèle)", () => {
    expect(COMPANY_PROFILE.legalIdentifiers.registration).toBe(LEGAL_IDENTITY.rccm);
    expect(COMPANY_PROFILE.legalIdentifiers.taxpayerId).toBe(LEGAL_IDENTITY.niu);
    expect(COMPANY_PROFILE.legalName).toBe(LEGAL_IDENTITY.legalName);
    expect(GROUP_LEGAL_NAME).toBe(LEGAL_IDENTITY.legalName);
    expect(BRAND.rccm).toBe(LEGAL_IDENTITY.rccm);
    expect(BRAND.niu).toBe(LEGAL_IDENTITY.niu);
    expect(read("client/src/lib/companyContacts.ts")).toMatch(/from "@shared\/legalIdentity"/);
    expect(read("shared/brandHtml.ts")).toMatch(/from "\.\/legalIdentity"/);
  });
  it("aucune ancienne mention d'immatriculation n'existe plus dans le dépôt", () => {
    const offenders: string[] = [];
    for (const file of scanned) {
      const text = readFileSync(file, "utf8");
      for (const old of FORBIDDEN_LEGACY_MENTIONS) if (text.includes(old)) offenders.push(`${file.replace(root, "")} : ${old}`);
    }
    expect(offenders).toEqual([]);
  });
  it("tout numéro RCCM et tout NIU écrits quelque part sont exactement ceux de la source unique", () => {
    const bad: string[] = [];
    for (const file of scanned) {
      const text = readFileSync(file, "utf8");
      for (const match of text.matchAll(/RCCM[\s:]{0,4}(CM-[A-Z0-9-]{6,})/g)) if (match[1] !== LEGAL_IDENTITY.rccm) bad.push(`${file.replace(root, "")} : RCCM ${match[1]}`);
      for (const match of text.matchAll(/\bM0\d{11}[A-Z]\b/g)) if (match[0] !== LEGAL_IDENTITY.niu) bad.push(`${file.replace(root, "")} : NIU ${match[0]}`);
    }
    expect(bad).toEqual([]);
  });
  it("la dénomination sociale est écrite de la même façon partout", () => {
    const bad = scanned.filter((file) => /3M Group SARL/.test(readFileSync(file, "utf8"))).map((file) => file.replace(root, ""));
    expect(bad).toEqual([]);
  });
});

describe("identité légale : toutes les surfaces", () => {
  const template = '<!doctype html><html lang="fr"><head><title>t</title></head><body><div id="root"><!--prerender-app--></div></body></html>';
  it("les pages publiques servies aux robots portent la nouvelle identité (mentions légales, accueil, JSON-LD)", () => {
    for (const path of ["/", "/mentions-legales", "/contact", "/about"]) {
      const html = composePublicPrerender(template, path).html;
      expect(html, path).not.toContain(FORBIDDEN_LEGACY_MENTIONS[0]);
      expect(html.includes(LEGAL_IDENTITY.rccm) || path === "/about" || path === "/contact", path).toBe(true);
    }
    const legal = composePublicPrerender(template, "/mentions-legales").html;
    expect(legal).toContain(LEGAL_IDENTITY.rccm);
    expect(legal).toContain(LEGAL_IDENTITY.niu);
    expect(legal).toContain("3M GROUP SARL");
    const home = composePublicPrerender(template, "/").html;
    expect(home).toContain(`N° RCCM : ${LEGAL_IDENTITY.rccm}`);
    expect(home).toContain(`NIU : ${LEGAL_IDENTITY.niu}`);
    expect(composePublicPrerender(template, "/procedures").html).toContain(LEGAL_IDS_FR);
    const contact = composePublicPrerender(template, "/contact").html;
    expect(contact).toContain('"propertyID":"RCCM"');
    expect(contact).toContain(`"value":"${LEGAL_IDENTITY.rccm}"`);
  });
  it("l'image d'aperçu (OG) porte la dénomination, la forme, le RCCM et le NIU", () => {
    const svg = renderOgImageSvg("3M TRAVEL AGENCY", "/");
    for (const part of ["3M GROUP SARL", "SARL unipersonnelle", LEGAL_IDENTITY.rccm, LEGAL_IDENTITY.niu]) expect(svg).toContain(part);
    expect(svg).not.toContain(FORBIDDEN_LEGACY_MENTIONS[0]);
  });
  it("le pied de page, la page « Vérifier une agence » (FR/EN), les mentions et les conditions lisent la source", () => {
    expect(read("client/src/components/Footer.tsx")).toMatch(/\{LEGAL_ENTITY\}[\s\S]{0,200}RCCM : \{COMPANY_PROFILE\.legalIdentifiers\.registration\}/);
    expect(read("client/src/pages/VerifierAgence.tsx")).toMatch(/\{LEGAL_ENTITY\}/);
    expect(read("client/src/pages/VerifierAgence.tsx")).toMatch(/Numéro RCCM/);
    expect(read("client/src/pages/EnVerifyAgency.tsx")).toMatch(/\{LEGAL_ENTITY_EN\}/);
    expect(read("client/src/pages/MentionsLegales.tsx")).toMatch(/Immatriculation \(RCCM\)/);
    expect(read("client/src/pages/ConditionsUtilisation.tsx")).toMatch(/agence enregistrée au RCCM sous le numéro/);
    expect(read("client/src/pages/PolitiqueConfidentialite.tsx")).toContain(`${LEGAL_ENTITY.replace(")", "")}, RCCM ${LEGAL_IDENTITY.rccm}, NIU ${LEGAL_IDENTITY.niu})`);
  });
  it("le papier à en-tête (PDF, e-mails) porte la mention légale officielle, source et image générée", () => {
    const html = read("docs/brand/v3/entete.html");
    const text = html.replace(/&nbsp;|<[^>]+>/g, " ").replace(/\s*·\s*/g, " · ").replace(/\s+/g, " ");
    expect(text).toContain(LEGAL_LINE);
    expect(read("shared/brandLetterheadAssets.ts")).toContain(`Mention légale peinte : ${LEGAL_LINE} */`);
  });
  it("les pieds d'e-mails et de documents reprennent les mêmes numéros", () => {
    for (const file of ["server/services/paymentPackageEmail.ts", "server/services/signedAgreementEmail.ts", "server/utils/confirmationEmail.ts", "server/routers/adminCandidateManagement.ts"]) {
      const text = read(file);
      expect(text, file).toContain(`RCCM ${LEGAL_IDENTITY.rccm}`);
      expect(text, file).not.toContain(FORBIDDEN_LEGACY_MENTIONS[0]);
    }
    expect(LEGAL_FOOTER_FR).toBe(`3M TRAVEL AGENCY — 3M GROUP SARL · RCCM ${LEGAL_IDENTITY.rccm} | NIU : ${LEGAL_IDENTITY.niu}`);
  });
});

describe("rappel « activité depuis 2019 »", () => {
  it("retiré jusqu'à validation de la direction : interrupteur unique, aucun texte affiché", () => {
    expect(SHOW_SINCE_STATEMENT).toBe(false);
    for (const text of [SINCE_SHORT_FR, SINCE_SHORT_EN, SINCE_STATEMENT_FR, SINCE_STATEMENT_EN]) expect(text).toBe("");
  });
  it("aucune page publique ne dit « depuis 2019 » ni « enregistrée depuis »", () => {
    const template = '<!doctype html><html lang="fr"><head><title>t</title></head><body><div id="root"><!--prerender-app--></div></body></html>';
    for (const path of ["/", "/mentions-legales", "/about", "/contact", "/conditions-utilisation", "/politique-confidentialite"]) {
      const html = composePublicPrerender(template, path).html;
      expect(html, path).not.toMatch(/depuis 2019|enregistrée depuis|since 2019/i);
    }
    for (const file of ["client/src/components/Footer.tsx", "client/src/pages/MentionsLegales.tsx", "client/src/pages/ConditionsUtilisation.tsx", "client/src/pages/VerifierAgence.tsx"]) expect(read(file), file).not.toMatch(/depuis 2019|enregistrée depuis/i);
  });
});
