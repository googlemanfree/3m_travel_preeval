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
    expect(LEGAL_IDENTITY).toMatchObject({ legalName: "3M GROUP SARL", brandName: "3M TRAVEL AGENCY", legalForm: "SARL unipersonnelle", rccm: "CM-NSI-01-2026-B13-01038", niu: "M092618996818Q" });
    expect(LEGAL_ENTITY).toBe("3M GROUP SARL (SARL unipersonnelle)");
    expect(LEGAL_ENTITY_EN).toBe("3M GROUP SARL (single-member limited company, SARL unipersonnelle)");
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
  it("activé sur demande du dirigeant (2026-12-09) : interrupteur unique, textes FR et EN renseignés", () => {
    expect(SHOW_SINCE_STATEMENT).toBe(true);
    for (const text of [SINCE_SHORT_FR, SINCE_SHORT_EN, SINCE_STATEMENT_FR, SINCE_STATEMENT_EN]) expect(text).toContain("2019");
    expect(SINCE_SHORT_FR).toBe("Agence en activité depuis 2019 · documents légaux mis à jour");
    expect(SINCE_STATEMENT_FR).toContain("RCCM CM-NSI-01-2026-B13-01038");
  });
  it("ne prétend jamais que la société est « enregistrée » depuis 2019 : le RCCM actuel date de 2026", () => {
    for (const text of [SINCE_SHORT_FR, SINCE_SHORT_EN, SINCE_STATEMENT_FR, SINCE_STATEMENT_EN]) expect(text).not.toMatch(/enregistrée depuis|registered since|created in 2019|créée en 2019/i);
    expect(LEGAL_IDENTITY.rccm).toContain("2026");
  });
  it("s'affiche en pied de page, mentions légales, conditions, contact, à propos et vérification de l'agence", () => {
    const footer = read("client/src/components/Footer.tsx");
    expect(footer).toContain("SINCE_SHORT_FR");
    expect(footer).toContain('data-testid="footer-since"');
    for (const file of ["client/src/pages/MentionsLegales.tsx", "client/src/pages/ConditionsUtilisation.tsx", "client/src/pages/Contact.tsx", "client/src/pages/About.tsx"]) expect(read(file), file).toContain("<LegalSince");
    expect(read("client/src/pages/VerifierAgence.tsx")).toContain('data-testid="agency-since"');
  });
  it("figure dans le texte d'accueil indexé (SEO) à côté de l'identité légale", () => {
    const template = '<!doctype html><html lang="fr"><head><title>t</title></head><body><div id="root"><!--prerender-app--></div></body></html>';
    const html = composePublicPrerender(template, "/").html;
    expect(html).toMatch(/exerce depuis 2019/);
    expect(html).not.toMatch(/enregistrée depuis|since 2019/i);
  });
});

describe("capital social : retiré partout", () => {
  it("la source unique ne porte plus de capital, et aucun texte d'identité ne l'affiche", () => {
    expect("shareCapital" in LEGAL_IDENTITY).toBe(false);
    expect("shareCapital" in COMPANY_PROFILE).toBe(false);
    for (const text of [LEGAL_ENTITY, LEGAL_ENTITY_EN, LEGAL_LINE]) expect(text).not.toMatch(/capital/i);
  });
  it("aucune page publique, aucun document ni aucune image légale n'affiche le capital de la société", () => {
    const template = '<!doctype html><html lang="fr"><head><title>t</title></head><body><div id="root"><!--prerender-app--></div></body></html>';
    for (const path of ["/", "/mentions-legales", "/about", "/contact", "/conditions-utilisation", "/politique-confidentialite"]) {
      expect(composePublicPrerender(template, path).html, path).not.toMatch(/capital (social|de|1)|au capital|1 000 000 FCFA, RCCM/i);
    }
    expect(renderOgImageSvg("3M TRAVEL AGENCY", "/")).not.toMatch(/capital/i);
    const bad: string[] = [];
    for (const file of scanned) {
      if (/procedureData|protocole-accord-02|agreementProtocolCountryTemplates\.ts|i18n\/(batches|frToEn)|\.test\./.test(file)) continue;
      if (/(au capital(?! humain)|capital social|capital de la société|capital 1 000 000)/i.test(readFileSync(file, "utf8"))) bad.push(file.replace(root, ""));
    }
    expect(bad).toEqual([]);
    const agreements = read("shared/agreementProtocolCountryTemplates.ts");
    expect(agreements).not.toMatch(/au capital enregistré|capital 1 000 000/);
  });
});

describe("assistant du site : « Assistant virtuel 3M », explicitement automatique", () => {
  it("le nom affiché est celui de l'assistant virtuel, jamais une personne ; les consignes imposent la transparence et la citation des sources", () => {
    const prompt = read("shared/aureolSiteKnowledge.ts");
    expect(prompt).toContain('Tu es l\'"Assistant virtuel 3M", l\'assistant automatique (intelligence artificielle)');
    expect(prompt).toMatch(/TRANSPARENCE : tu es un assistant automatique/);
    expect(prompt).toMatch(/SOURCES : quand tu t'appuies sur une fiche pays ou un guide, cite la source officielle et sa date de dernière vérification/);
    expect(prompt).not.toMatch(/Ne mentionne jamais l'utilisation d'un outil automatisé/);
    for (const file of ["client/src/components/AiCopilotWidgetEnhanced.tsx", "client/src/components/AureolAssistantChat.tsx", "client/src/components/AureolQuestionField.tsx"]) {
      const text = read(file);
      expect(text, file).toMatch(/Assistant virtuel 3M/);
      expect(text, file).not.toMatch(/je suis Aureol|I am Aureol|Aureol —|Demander à Aureol|Ask Aureol/);
    }
    expect(read("client/src/components/AiCopilotWidgetEnhanced.tsx")).toMatch(/assistant automatique \(intelligence artificielle\), pas un conseiller humain/);
    expect(read("client/src/pages/AdminDashboard.tsx")).toMatch(/Assistant virtuel 3M \(assistant automatique\)/);
  });
});

describe("taux de satisfaction FAQ sans vote", () => {
  it("« — » à l'écran, null côté serveur : jamais 100 % sans aucun vote", () => {
    const server = read("server/routers/admin.ts");
    expect(server).toMatch(/const satisfactionRate = totalVotes > 0 \? Math\.round\(\(totalHelpful \/ totalVotes\) \* 100\) : null;/);
    expect(server).toMatch(/const qRate = qTotal > 0 \? Math\.round\(\(stats\.helpful \/ qTotal\) \* 100\) : null;/);
    expect(read("client/src/pages/AdminDashboard.tsx")).toMatch(/satisfactionRate === null \? "—"/);
  });
});

describe("isolation des sessions dans le même navigateur", () => {
  it("la connexion et la déconnexion candidat vident tout le cache des données", () => {
    const hook = read("client/src/hooks/useCandidateAuth.ts");
    expect((hook.match(/clearAllClientCaches\(\)/g) ?? []).length).toBeGreaterThanOrEqual(2);
    expect(hook).toMatch(/const login = useCallback\([^)]*\) => \{[\s\S]{0,200}clearAllClientCaches\(\)/);
    expect(hook).toMatch(/const logout = useCallback\(\(\) => \{[\s\S]{0,500}clearAllClientCaches\(\)/);
    expect(read("client/src/main.tsx")).toMatch(/registerQueryClient\(queryClient\)/);
  });
});
