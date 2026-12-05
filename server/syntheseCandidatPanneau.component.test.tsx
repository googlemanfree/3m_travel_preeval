// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { CandidateSynthesisPanel } from "../client/src/components/CandidateSynthesisPanel";
import { buildCandidateSynthesis, candidateViewOf } from "../shared/candidateSynthesis";
import { summarizeCountryProcedureChecklist } from "../shared/countryProcedureChecklist";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
afterEach(cleanup);

const docs = [{ documentType: "Passeport valide", documentName: "passeport.pdf", verificationStatus: "verified" }];
const synthesis = buildCandidateSynthesis({
  now: new Date("2026-12-05T10:00:00Z"), candidate: { fullName: "Candidat Test" }, destination: "France", visaType: "Études", procedureLabel: "Études", projectType: "etudes",
  details: null, columns: { educationLevel: "Licence" }, checklist: summarizeCountryProcedureChecklist({ destination: "France", procedureType: "Études", documents: docs }), documents: docs,
  officialSources: [{ label: "France-Visas", url: "https://france-visas.gouv.fr/" }],
});

describe("panneau de synthèse du dossier (conseiller)", () => {
  it("affiche niveau de préparation, profil, pièces, actions et source officielle", () => {
    render(<CandidateSynthesisPanel synthesis={synthesis} candidatePreview={candidateViewOf(synthesis)} />);
    expect(screen.getByTestId("synthesis-readiness").getAttribute("data-level")).toBe("a_completer");
    expect(screen.getByTestId("synthesis-profile").textContent).toContain("Dernier diplôme");
    expect(screen.getByTestId("synthesis-documents").textContent).toContain("Passeport valide");
    expect(screen.getByTestId("synthesis-actions").textContent).toContain("Vérifier les exigences à jour pour France");
    expect(screen.getByRole("link", { name: /France-Visas/ }).getAttribute("rel")).toContain("noopener");
  });

  it("l'aperçu candidat est replié par défaut et ne montre pas les points de vigilance", () => {
    render(<CandidateSynthesisPanel synthesis={synthesis} candidatePreview={candidateViewOf(synthesis)} />);
    const preview = screen.getByTestId("synthesis-candidate-preview");
    expect(preview.textContent).not.toContain("Prochaine étape");
    fireEvent.click(screen.getByRole("button", { name: /Aperçu de la version candidat/ }));
    expect(preview.textContent).toContain("Prochaine étape");
    expect(preview.textContent).not.toMatch(/incohérence|niveau de préparation/i);
  });
});
