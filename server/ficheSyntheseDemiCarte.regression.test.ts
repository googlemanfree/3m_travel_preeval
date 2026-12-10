import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildPlacementSummaryPdf, normalizePlacementSummaryDraft, buildPlacementSummaryDraft } from "./services/placementProfileSummary";
import { imageCount } from "./testUtils/pdfImages";
import { recipientFromProcedure, summaryMissingForRecipient } from "../shared/placementSummaryRecipients";

const base = { firstName: "Aïcha", identity: "Aïcha N.", documents: [{ type: "CV", status: "Validé" }, { type: "Passeport", status: "Validé" }, { type: "Diplôme", status: "En vérification" }] };
const common = {
  destination: "Canada", procedure: "Permis d'études", sector: "Logistique", experience: "5 ans", languages: "Français (C1)",
  profileSummary: "Gestionnaire logistique souhaitant poursuivre un master en chaîne d'approvisionnement.", headline: "Gestionnaire logistique",
  experiences: ["Responsable logistique — Transports Kamer (2020 – 2025)"], education: ["Licence en logistique (2019)"], skills: ["Planification"],
  availability: "Disponible sous 4 semaines", objective: "Master en chaîne d'approvisionnement",
};
const png = () => Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const pdfText = (recipient: string, options: Parameters<typeof buildPlacementSummaryPdf>[1] = {}) =>
  buildPlacementSummaryPdf(normalizePlacementSummaryDraft({ ...common, recipient }, base), options).toString("latin1");

describe("fiche de synthèse : demi-carte photo et rubriques par destinataire", () => {
  it("le destinataire est proposé d'après la procédure (études → admission, travail → employeur, le reste → autre)", () => {
    expect(recipientFromProcedure("Permis d'études")).toBe("admission");
    expect(recipientFromProcedure("Permis de travail (EIMT)")).toBe("employeur");
    expect(recipientFromProcedure("Résidence permanente")).toBe("autre");
    expect(buildPlacementSummaryDraft({ fullName: "Aïcha Ndiaye", destination: "Canada", procedure: "Permis d'études" }).recipient).toBe("admission");
    expect(normalizePlacementSummaryDraft({ ...common }, base).recipient).toBe("admission");
  });

  it("chaque destinataire a sa carte, ses intitulés et son ordre de rubriques", () => {
    const admission = pdfText("admission");
    expect(admission).toContain("CARTE CANDIDAT  |  ADMISSION");
    expect(admission).toContain("PROJET D");
    expect(admission).toContain("PARCOURS SCOLAIRE ET DIPL");
    expect(admission).toContain("ACAD");
    expect(admission.indexOf("PARCOURS SCOLAIRE")).toBeLessThan(admission.indexOf("PROFESSIONNELLE \\(COMPL"));

    const employeur = pdfText("employeur");
    expect(employeur).toContain("CARTE CANDIDAT  |  EMPLOYEUR");
    expect(employeur).toContain("POSTE VIS");
    expect(employeur.indexOf("PARCOURS PROFESSIONNEL")).toBeLessThan(employeur.indexOf("FORMATION"));

    const placement = pdfText("placement");
    expect(placement).toContain("CARTE CANDIDAT  |  PLACEMENT");
    expect(placement).toContain("OBJECTIF DE PLACEMENT");
    expect(placement).toContain("DISPONIBILITÉ ET MOBILITÉ");

    const autre = pdfText("autre");
    expect(autre).toContain("CARTE CANDIDAT  |  SYNTHESE");
    expect(autre).toContain("OBJET DE LA FICHE");
  });

  it("la photo d'identité 35 x 45 mm est recadrée sans déformation ; sans photo, un cadre en pointillés l'annonce", () => {
    const source = readFileSync("server/services/placementProfileSummary.ts", "utf8");
    expect(source).toContain("const PHOTO_WIDTH = 35;");
    expect(source).toContain("const PHOTO_HEIGHT = 45;");
    expect(source).toContain("Math.max(PHOTO_WIDTH / properties.width, PHOTO_HEIGHT / properties.height)");
    expect(source).toContain("pdf.clip();");
    const without = pdfText("employeur");
    expect(without).toContain("non jointe");
    const withPhoto = pdfText("employeur", { portrait: { data: png(), mime: "image/png" } });
    expect(withPhoto).not.toContain("non jointe");
    expect(imageCount(withPhoto)).toBeGreaterThan(imageCount(without));
  });

  it("une fiche très courte reste valide et n'imprime aucune rubrique vide", () => {
    const minimal = buildPlacementSummaryPdf(normalizePlacementSummaryDraft({ destination: "Canada", procedure: "Autre", sector: "", experience: "", languages: "", profileSummary: "Profil préparé et suivi par 3M." }, { ...base, documents: [] })).toString("latin1");
    expect(minimal).toContain("CARTE CANDIDAT");
    expect(minimal).not.toContain("OBJET DE LA FICHE");
    expect(minimal).not.toContain("PARCOURS");
    expect(minimal).toContain("Contact : 3M TRAVEL AGENCY uniquement");
  });

  it("l'identité externe et le nettoyage des coordonnées restent imposés, y compris dans le projet visé", () => {
    const draft = normalizePlacementSummaryDraft({ ...common, recipient: "employeur", objective: "Écrire à aicha@exemple.com ou au +237 677 12 34 56" }, base);
    expect(draft.objective).not.toMatch(/@|677/);
    const text = buildPlacementSummaryPdf(draft).toString("latin1");
    expect(text).not.toContain("aicha@exemple.com");
    expect(text).toContain("Aïcha N.");
  });

  it("le contrôle de complétude liste ce que le destinataire attend (rubriques et pièces validées)", () => {
    const admission = summaryMissingForRecipient({ recipient: "admission", procedure: "Études", documents: [{ type: "Diplôme", status: "En vérification" }] });
    expect(admission.fields).toEqual(["Projet d'études (formation visée)", "Parcours scolaire et diplômes", "Rentrée souhaitée"]);
    expect(admission.documents).toEqual(["Diplôme", "Relevé de notes"]);
    const complete = summaryMissingForRecipient({ recipient: "employeur", procedure: "Travail", objective: "Chef de projet", experiences: ["x"], skills: ["y"], availability: "z", documents: [{ type: "CV", status: "Validé" }] });
    expect(complete).toEqual({ fields: [], documents: [] });
    expect(summaryMissingForRecipient({ recipient: "autre", procedure: "", documents: [] }).fields).toEqual(["Objet de la fiche"]);
  });

  it("l'écran administrateur propose le destinataire, le projet visé et l'avertissement de complétude sans bloquer la validation", () => {
    const card = readFileSync("client/src/components/AdminCandidateSummaryCard.tsx", "utf8");
    for (const id of ["summary-recipient", "summary-objective", "summary-recipient-missing"]) expect(card).toContain(`data-testid="${id}"`);
    expect(card).toContain("recipient: fields.recipient,");
    expect(card).toContain("summaryMissingForRecipient({");
    // La complétude par destinataire ne bloque jamais ; seul le contrôle des justificatifs (incohérence bloquante sans motif) peut bloquer.
    expect(card).toContain("disabled={busy || !summaryOk || !data.pdfShareConsent || coherenceBlocked}");
    expect(card).not.toMatch(/disabled=\{[^}]*missingForRecipient/);
  });
});
