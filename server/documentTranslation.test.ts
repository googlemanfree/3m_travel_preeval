import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  documentTypeKey,
  statusAfterSave,
  translationMention,
  validationBlocker,
  withTranslationMentions,
} from "../shared/documentTranslation";
import { buildPlacementSummaryPdf, fingerprintPlacementSources, type PlacementSummaryDraft } from "./services/placementProfileSummary";

const source = (path: string) => readFileSync(resolve(import.meta.dirname, "..", path), "utf8").replace(/\r\n/g, "\n");

describe("traduction des pièces du dossier : règles", () => {
  it("« Vérifié » demande un texte ou un fichier traduit", () => {
    expect(validationBlocker({ status: "traduit", translatedText: "", translatedFileKey: null })).toMatch(/texte traduit ou le fichier/);
    expect(validationBlocker({ status: "traduit", translatedText: "Diplom", translatedFileKey: null })).toBeNull();
    expect(validationBlocker({ status: "en_cours", translatedText: null, translatedFileKey: "case-translations/1/x.pdf" })).toBeNull();
    expect(validationBlocker({ status: "verifie", translatedText: "x", translatedFileKey: null })).toMatch(/déjà vérifiée/);
  });

  it("une traduction vérifiée le reste tant que rien ne change ; sinon elle repasse à revalider", () => {
    expect(statusAfterSave("verifie", "traduit", false)).toBe("verifie");
    expect(statusAfterSave("verifie", "traduit", true)).toBe("traduit");
    expect(statusAfterSave("verifie", "en_cours", false)).toBe("en_cours");
    expect(statusAfterSave("a_traduire", "verifie", false)).toBe("a_traduire");
  });

  it("la mention n'existe que pour « traduit » ou « vérifié », et ne contient jamais le texte", () => {
    expect(translationMention([{ documentType: "Diplôme", targetLanguage: "de", status: "a_traduire" }])).toBeNull();
    expect(translationMention([{ documentType: "Diplôme", targetLanguage: "de", status: "en_cours" }])).toBeNull();
    expect(translationMention([{ documentType: "Diplôme", targetLanguage: "de", status: "traduit", translatedText: "SECRET" }])).toBe("Traduite (allemand)");
    expect(translationMention([
      { documentType: "Diplôme", targetLanguage: "de", status: "verifie", certified: true, translatedText: "SECRET" },
      { documentType: "Diplôme", targetLanguage: "en", status: "traduit" },
    ])).toBe("Traduction assermentée vérifiée par 3M (allemand)");
  });

  it("rapproche les pièces sans tenir compte des accents ni de la casse, et ne touche pas aux pièces sans traduction", () => {
    expect(documentTypeKey("DIPLÔME")).toBe(documentTypeKey("diplome"));
    const documents = [{ type: "Diplôme", status: "Validé" }, { type: "Passeport", status: "Validé" }];
    const result = withTranslationMentions(documents, [{ documentType: "diplome", targetLanguage: "de", status: "verifie" }]);
    expect(result[0]).toEqual({ type: "Diplôme", status: "Validé", translation: "Traduction vérifiée par 3M (allemand)" });
    expect(result[1]).toEqual({ type: "Passeport", status: "Validé" });
    expect("translation" in result[1]).toBe(false);
    expect(withTranslationMentions(documents, [])).toBe(documents);
  });
});

describe("traduction des pièces : fiche synthèse", () => {
  const draft: PlacementSummaryDraft = {
    firstName: "Awa", identity: "Awa K.", destination: "Luxembourg", procedure: "Emploi", sector: "Logistique", experience: "5 ans", languages: "Français",
    profileSummary: "Profil suivi par 3M.", documents: [{ type: "Diplôme", status: "Validé", translation: "Traduction vérifiée par 3M (allemand)" }, { type: "Passeport", status: "Validé" }],
  };

  it("le PDF se construit avec la mention de traduction", () => {
    const pdf = buildPlacementSummaryPdf(draft);
    expect(pdf.length).toBeGreaterThan(1000);
  });

  it("une fiche sans traduction garde la même empreinte qu'avant (pas de revalidation inutile)", () => {
    const plain = { ...draft, documents: [{ type: "Passeport", status: "Validé" }] };
    const enriched = { ...plain, documents: withTranslationMentions(plain.documents, []) };
    const args = { fullName: "Awa Kamga", photoConsent: false, photoId: null };
    expect(fingerprintPlacementSources({ draft: enriched, ...args })).toBe(fingerprintPlacementSources({ draft: plain, ...args }));
  });

  it("la fiche lit seulement statut, langue et mention assermentée, jamais le texte ni le fichier traduit", () => {
    const store = source("server/services/documentTranslationStore.ts");
    const summarySelect = store.slice(store.indexOf("listCandidateTranslationsForSummary"));
    expect(summarySelect).not.toMatch(/translatedText|translatedFileKey|translatedFileName/);
    const portal = source("server/routers/placementPortal.ts");
    expect(portal).toContain("withTranslationMentions(enriched.documents, translations)");
  });
});

describe("traduction des pièces : câblage", () => {
  it("le routeur est enregistré et réservé aux administrateurs", () => {
    expect(source("server/routers.ts")).toContain("documentTranslations: documentTranslationsRouter");
    const router = source("server/routers/documentTranslations.ts");
    expect(router).toContain("requireValidAdminSession(input.sessionToken)");
    expect((router.match(/await loadContext\(input\)/g) ?? []).length).toBe(6);
    // « Vérifié » ne peut pas être choisi dans le formulaire : seule la validation y mène.
    expect(router).toContain("status: z.enum(EDITABLE_TRANSLATION_STATUSES)");
  });

  it("aucun service de traduction externe n'est appelé", () => {
    const router = source("server/routers/documentTranslations.ts");
    expect(router).not.toMatch(/fetch\(|deepl|openai|translate\.googleapis|invokeLLM/i);
  });

  it("la table est créée au premier usage, sans modifier de table existante", () => {
    const store = source("server/services/documentTranslationStore.ts");
    expect(store).toContain("CREATE TABLE IF NOT EXISTS document_translations");
    expect(store).not.toMatch(/ALTER TABLE|DROP |TRUNCATE/i);
    const schema = source("drizzle/documentTranslationSchema.ts");
    const columns = Array.from(schema.matchAll(/(?:varchar|int|text|boolean|timestamp)\("([A-Za-z]+)"/g)).map((match) => match[1]);
    for (const column of new Set(columns)) expect(store, `colonne ${column}`).toMatch(new RegExp(`\\b${column}\\b`));
  });

  it("le panneau apparaît dans l'onglet Documents, juste après les pièces du dossier", () => {
    const workspace = source("client/src/components/Candidate360Workspace.tsx");
    const crm = workspace.indexOf("<CandidateDocumentsCrm");
    const panel = workspace.indexOf("<DocumentTranslationsPanel");
    const tools = workspace.indexOf('data-testid="dossier-tools"');
    expect(panel).toBeGreaterThan(crm);
    expect(tools).toBeGreaterThan(panel);
  });
});
