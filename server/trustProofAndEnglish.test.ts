import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  TRUST_PAGE_PATHS,
  TRUST_PAGE_SEO,
  formatTrustDisplayName,
  formatTrustMonth,
  isSafeLogoUrl,
  trustMonthError,
} from "../shared/trustProofs";
import { EN_FREE_ASSESSMENT_PATH, englishAssessmentHref, englishProcedureSlug, frIdForEnglishSlug } from "../shared/englishProcedurePages";
import { ENGLISH_PROCEDURE_ENTRIES } from "../client/src/lib/englishProcedures";
import { PROCEDURES_ENGLISH_CONTENT } from "../client/src/data/procedures107English";
import { REDIRECTED_PROCEDURE_IDS } from "../shared/procedurePageRedirects";
import { toPublicTrustProof, trustItemProblem } from "./routers/trustProofs";
import { TRUST_PROOF_ITEMS_DDL } from "./services/trustProofsStore";
import { composePublicPrerender, getIndexablePublicPaths } from "./publicPrerender";
import type { TrustProofItemRow } from "../drizzle/trustProofsSchema";

const read = (file: string) => readFileSync(resolve(process.cwd(), file), "utf8").replace(/\r\n/g, "\n");
const shell = '<!doctype html><html><head><title>t</title></head><body><div id="root"><!--prerender-app--></div></body></html>';
const NOW = new Date("2026-12-10T12:00:00Z");

const baseResult = {
  kind: "result" as const,
  category: "visa_obtained",
  subjectName: "Marie Kamga Ndzi",
  nameDisplay: "first_name_initial" as const,
  destination: "Canada",
  detailFr: null,
  detailEn: null,
  quoteFr: null,
  quoteEn: null,
  resultMonth: "2026-10",
  logoUrl: null,
  website: null,
  logoConsent: false,
  consentChannel: "whatsapp" as const,
  consentDate: "2026-11-02",
  consentProof: "Capture WhatsApp classée au dossier",
  dossierReference: null,
  attestation: true as const,
  sortOrder: 0,
};

const row = (overrides: Partial<TrustProofItemRow>): TrustProofItemRow => ({
  id: 1, kind: "result", category: "visa_obtained", subjectName: "Marie Kamga Ndzi", nameDisplay: "first_name_initial", destination: "Canada",
  detailFr: null, detailEn: null, quoteFr: null, quoteEn: null, resultMonth: "2026-10", logoUrl: null, website: null,
  consentChannel: "whatsapp", consentDate: "2026-11-02", consentProof: "Capture WhatsApp classée au dossier", logoConsent: 0,
  dossierReference: "3M-2026-0001", status: "published", sortOrder: 0, createdBy: "admin@3m", publishedBy: "admin@3m",
  publishedAt: new Date("2026-11-03T10:00:00Z"), history: "créé", createdAt: new Date(), updatedAt: new Date(),
  ...overrides,
});

describe("Preuves et confiance : aucune donnée inventée, aucune donnée personnelle exposée", () => {
  it("n'affiche jamais le nom complet d'un candidat", () => {
    expect(formatTrustDisplayName("marie Kamga Ndzi", "first_name_initial", "fr")).toBe("Marie N.");
    expect(formatTrustDisplayName("Marie Kamga", "initials", "fr")).toBe("M. K.");
    expect(formatTrustDisplayName("Marie Kamga", "anonymous", "en")).toBe("A candidate supported by 3M");
    expect(formatTrustDisplayName("Marie Kamga", "anonymous", "fr")).toBe("Un candidat accompagné par 3M");
  });

  it("un résultat est daté d'un mois passé (jamais futur, jamais avant 2019) et exige l'accord écrit", () => {
    expect(trustMonthError("2026-10", NOW)).toBeNull();
    expect(trustMonthError("2027-01", NOW)).toMatch(/futur/);
    expect(trustMonthError("2018-12", NOW)).toMatch(/2019/);
    expect(trustMonthError("10/2026", NOW)).toMatch(/AAAA-MM/);
    expect(trustItemProblem(baseResult, NOW)).toBeNull();
    expect(trustItemProblem({ ...baseResult, resultMonth: null }, NOW)).toMatch(/mois/);
    expect(trustItemProblem({ ...baseResult, consentDate: "2027-01-01" }, NOW)).toMatch(/futur/);
    expect(trustItemProblem({ ...baseResult, category: "promesse" }, NOW)).toMatch(/inconnu/);
    expect(trustItemProblem({ ...baseResult, logoUrl: "https://exemple.org/logo.png" }, NOW)).toMatch(/logo/);
  });

  it("un logo de partenaire n'est publié qu'avec un accord exprès et une adresse https", () => {
    const partner = { ...baseResult, kind: "partner" as const, category: "employer", subjectName: "Entreprise réelle", resultMonth: null };
    expect(trustItemProblem(partner, NOW)).toBeNull();
    expect(trustItemProblem({ ...partner, logoUrl: "https://exemple.org/logo.png" }, NOW)).toMatch(/expressément/);
    expect(trustItemProblem({ ...partner, logoUrl: "javascript:alert(1)", logoConsent: true }, NOW)).toMatch(/https/);
    expect(isSafeLogoUrl("http://exemple.org/logo.png")).toBe(false);
    expect(isSafeLogoUrl("https://exemple.org/logo.png")).toBe(true);
  });

  it("la forme publique ne contient ni nom complet, ni preuve d'accord, ni historique, ni référence de dossier", () => {
    const publicItem = toPublicTrustProof(row({}), "fr");
    const serialized = JSON.stringify(publicItem);
    expect(publicItem.displayName).toBe("Marie N.");
    for (const secret of ["Kamga", "Capture WhatsApp", "3M-2026-0001", "admin@3m", "créé"]) expect(serialized).not.toContain(secret);
    expect(toPublicTrustProof(row({ kind: "partner", category: "employer", subjectName: "Entreprise réelle", logoUrl: "https://e.org/l.png", logoConsent: 0 })).logoUrl).toBeNull();
    expect(toPublicTrustProof(row({ kind: "partner", category: "employer", subjectName: "Entreprise réelle", logoUrl: "https://e.org/l.png", logoConsent: 1 })).logoUrl).toBe("https://e.org/l.png");
    expect(formatTrustMonth("2026-10", "fr")).toBe("octobre 2026");
    expect(formatTrustMonth("2026-10", "en")).toBe("October 2026");
  });

  it("la table est créée au premier usage (aucune migration manuelle) et la page publique ne lit que les éléments publiés", () => {
    expect(TRUST_PROOF_ITEMS_DDL).toMatch(/^CREATE TABLE IF NOT EXISTS trust_proof_items/);
    const router = read("server/routers/trustProofs.ts");
    expect(router).toContain('eq(trustProofItems.status, "published")');
    expect(router).toMatch(/requireValidAdminSession/);
    // Une modification d'un élément publié le repasse en brouillon ; un élément publié ne se supprime pas sans être retiré.
    expect(router).toContain('wasPublished ? "draft"');
    expect(router).toContain("Retirez d'abord l'élément");
  });

  it("la page n'embarque aucun témoignage, chiffre ou logo écrit en dur : états vides honnêtes", () => {
    const page = read("client/src/pages/TrustProof.tsx");
    expect(page).toContain('data-testid="trust-results-empty"');
    expect(page).toContain('data-testid="trust-testimonials-empty"');
    expect(page).toContain('data-testid="trust-partners-empty"');
    expect(page).toContain("trpc.trustProofs.listPublished");
    expect(page).toContain("trpc.customerReview.listApproved");
    expect(page).not.toMatch(/\b\d+\s*(%|candidats|visas|clients|partenaires)\b/i);
    expect(page).not.toMatch(/garanti/i);
  });

  it("FR et EN : titres SEO ≤ 65 caractères, prérendu indexable, hreflang croisés, présents dans le plan du site", () => {
    for (const lang of ["fr", "en"] as const) expect(TRUST_PAGE_SEO[lang].title.length).toBeLessThanOrEqual(65);
    const indexable = getIndexablePublicPaths();
    for (const path of [TRUST_PAGE_PATHS.fr, TRUST_PAGE_PATHS.en]) {
      expect(indexable).toContain(path);
      const { status, html } = composePublicPrerender(shell, path);
      expect(status).toBe(200);
      expect(html).toContain(`hreflang="fr" href="https://www.3mtravelagency.com${TRUST_PAGE_PATHS.fr}"`);
      expect(html).toContain(`hreflang="en" href="https://www.3mtravelagency.com${TRUST_PAGE_PATHS.en}"`);
      expect(html).toContain("CM-NSI-01-2026-B13-01038");
    }
  });
});

describe("Anglais : toutes les fiches de procédure ont leur version /en", () => {
  it("chaque fiche publique non redirigée a une adresse anglaise, unique, cohérente avec les quatre textes rédigés", () => {
    expect(ENGLISH_PROCEDURE_ENTRIES.length).toBeGreaterThanOrEqual(100);
    const slugs = ENGLISH_PROCEDURE_ENTRIES.map((entry) => entry.enSlug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const written of PROCEDURES_ENGLISH_CONTENT) expect(englishProcedureSlug(written.frId)).toBe(written.enSlug);
    for (const entry of ENGLISH_PROCEDURE_ENTRIES) {
      expect(REDIRECTED_PROCEDURE_IDS).not.toContain(entry.frId);
      expect(frIdForEnglishSlug(entry.enSlug)).toBe(entry.frId);
      expect(entry.name).not.toMatch(/[éèêàç]|Allemagne|Royaume|Suède|Italie|Espagne/);
    }
    expect(englishProcedureSlug("royaume-uni-etudes")).toBe("united-kingdom-study");
    expect(englishProcedureSlug("pays-inconnu-travail")).toBeNull();
  });

  it("hreflang croisés et plan du site pour chaque paire FR/EN ; prérendu anglais sans texte français", () => {
    const indexable = getIndexablePublicPaths();
    for (const entry of ENGLISH_PROCEDURE_ENTRIES) {
      expect(indexable).toContain(entry.enPath);
      expect(indexable).toContain(entry.frPath);
    }
    for (const entry of ENGLISH_PROCEDURE_ENTRIES.filter((item) => ["italie-travail", "royaume-uni-etudes", "grece-visiteur", "maroc-evisa"].includes(item.frId))) {
      const en = composePublicPrerender(shell, entry.enPath);
      expect(en.status).toBe(200);
      expect(en.html).toContain(`hreflang="fr" href="https://www.3mtravelagency.com${entry.frPath}"`);
      expect(en.html).toContain(`<link rel="canonical" href="https://www.3mtravelagency.com${entry.enPath}"`);
      const body = en.html.slice(en.html.indexOf('<section aria-label="Procedure details">'));
      expect(body).toContain(`${entry.name} procedure`);
      expect(body.split("</section>")[0]).not.toMatch(/\b(Étapes|Documents à préparer|Passeport valide|vous|votre)\b/);
      const fr = composePublicPrerender(shell, entry.frPath);
      expect(fr.html).toContain(`hreflang="en" href="https://www.3mtravelagency.com${entry.enPath}"`);
    }
  });

  it("l'évaluation gratuite existe en anglais et les pages anglaises y renvoient", () => {
    expect(englishAssessmentHref("etudes", "canada-etudes")).toBe(`${EN_FREE_ASSESSMENT_PATH}?project=etudes&destination=canada-etudes#evaluation-multi`);
    expect(getIndexablePublicPaths()).toContain(EN_FREE_ASSESSMENT_PATH);
    expect(read("client/src/App.tsx")).toContain('path={"/en/free-assessment"}');
    expect(read("client/src/pages/CountryDetailPage.tsx")).toContain("englishAssessmentHref(evaluationProject, country.id)");
    expect(read("client/src/pages/EnProcedures.tsx")).toContain("ENGLISH_PROCEDURE_ENTRIES");
  });
});
