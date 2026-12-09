import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildPlacementSummaryPdf, normalizePlacementSummaryDraft } from "./services/placementProfileSummary";
import { englishCountryName, englishGeneratedText, englishProcedure, summaryLocaleOrDefault } from "./services/placementSummaryLocale";

const base = { firstName: "Aïcha", identity: "Aïcha N.", documents: [{ type: "CV", status: "Validé" }, { type: "Passeport", status: "Validé" }, { type: "Diplôme", status: "En vérification" }] };
const common = {
  destination: "Allemagne", procedure: "Visa travail", sector: "Logistique", experience: "5 ans", languages: "Français C1 · Anglais B2",
  profileSummary: "Gestionnaire logistique, 5 ans d'expérience. Joignable au +237 699 00 00 00 ou aicha@mail.test.",
  headline: "Gestionnaire logistique", experiences: ["Responsable logistique — Transports Kamer (2020 – 2025)"], education: ["Licence en logistique (2019)"],
  skills: ["Planification"], availability: "Disponible sous 4 semaines", objective: "Chef d'entrepôt", recipient: "employeur",
};
const draft = () => normalizePlacementSummaryDraft(common, base);
const pdfText = (locale?: "fr" | "en") => buildPlacementSummaryPdf(draft(), { reference: "3M-PL-0001", generatedAt: new Date("2026-12-09T10:00:00Z"), locale }).toString("latin1");

describe("fiche synthèse candidat : version anglaise", () => {
  it("le français reste la langue par défaut, à l'identique", () => {
    const stable = (text: string) => text.replace(/\/CreationDate \(D:[^)]*\)/g, "").replace(/\/ID \[[^\]]*\]/g, "");
    expect(stable(pdfText())).toBe(stable(pdfText("fr")));
    expect(summaryLocaleOrDefault(undefined)).toBe("fr");
    expect(summaryLocaleOrDefault("de")).toBe("fr");
    expect(pdfText()).toContain("CARTE CANDIDAT  |  EMPLOYEUR");
  });

  it("libellés, rubriques, statuts des pièces et mentions fixes sont en anglais", () => {
    const text = pdfText("en");
    for (const label of ["CANDIDATE SUMMARY SHEET - EMPLOYER", "CANDIDATE CARD  |  EMPLOYER", "RECIPIENT", "PROCEDURE", "TARGET POSITION", "PROFILE", "PROFESSIONAL EXPERIENCE", "EDUCATION", "SKILLS", "AVAILABILITY", "EXPERIENCE AND LANGUAGES", "APPLICATION DOCUMENTS", "Passport", "Diploma", "Verified", "Under review", "File in progress: 2 of 3 document\\(s\\) verified", "Contact: 3M TRAVEL AGENCY only", "Ref.: 3M-PL-0001", "9 December 2026"]) {
      expect(text, label).toContain(label);
    }
    for (const french of ["CARTE CANDIDAT", "DESTINATAIRE", "PIÈCES DU DOSSIER", "Validé", "En vérification", "uniquement", "Réf. :", "Yaoundé, le"]) {
      expect(text, french).not.toContain(french);
    }
  });

  it("le texte libre garde la formulation saisie ; seuls les fragments générés par le site et le pays sont traduits", () => {
    const text = pdfText("en");
    expect(text).toContain("Gestionnaire logistique");
    expect(text).toContain("Responsable logistique - Transports Kamer");
    expect(text).toContain("Germany");
    expect(text).toContain("Work \\(Visa travail\\)");
    expect(text).toContain("Experience: 5 years");
    expect(text).toContain("Languages: French C1 · English B2");
    expect(englishGeneratedText("À préciser")).toBe("To be confirmed");
    expect(englishGeneratedText("1 an")).toBe("1 year");
    expect(englishGeneratedText("Profil préparé et suivi par 3M.")).toBe("Profile prepared and monitored by 3M.");
    expect(englishCountryName("Luxembourg")).toBe("Luxembourg");
    expect(englishCountryName("Côte d'Ivoire")).not.toBe("");
    expect(englishCountryName("Pays imaginaire")).toBe("Pays imaginaire");
    expect(englishProcedure("Autre")).toBe("Autre");
  });

  it("mêmes exclusions qu'en français : identité prénom + initiale, jamais de téléphone ni d'e-mail, contact via 3M", () => {
    const text = pdfText("en");
    expect(text).toContain("Aïcha N.");
    expect(text).not.toMatch(/699 00 00 00|aicha@mail\.test|Ndiaye/);
    expect(text).toContain("[contact hidden]");
    for (const forbidden of [/paiement|payment/i, /score/i, /vigilance/i, /note interne|internal note/i]) expect(text).not.toMatch(forbidden);
  });

  it("le choix de langue est proposé à l'export (admin, candidat, partenaire) sans toucher au PDF français validé", () => {
    const router = readFileSync(new URL("./routers/placementPortal.ts", import.meta.url), "utf8");
    expect(router).toContain("adminDownloadCandidateSummary");
    expect(router).toMatch(/downloadMyPlacementSummary: publicProcedure\.input\(z\.object\(\{ candidateToken: z\.string\(\)\.min\(20\), locale: summaryLocaleInput/);
    expect(router).toMatch(/employerDownloadProfileSummary: publicProcedure\.input\(z\.object\(\{[^}]*locale: summaryLocaleInput/);
    expect(router).toContain('if (locale !== "en") return { url: await storageGetSignedUrl(profile.summaryPdfKey)');
    const card = readFileSync(new URL("../client/src/components/AdminCandidateSummaryCard.tsx", import.meta.url), "utf8");
    expect(card).toContain('useState<"fr" | "en">("fr")');
    expect(card).toContain("Langue du PDF");
    const candidate = readFileSync(new URL("../client/src/components/CandidatePlacementSummaryCard.tsx", import.meta.url), "utf8");
    expect(candidate).toContain("Version anglaise (PDF)");
  });
});
