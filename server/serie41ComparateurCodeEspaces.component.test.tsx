// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

(globalThis as any).React = React;

const state = vi.hoisted(() => ({ verify: vi.fn(), resend: vi.fn(), navigate: vi.fn() }));
vi.mock("@/lib/trpc", () => ({
  trpc: { application: {
    verifyApplicationOtp: { useMutation: () => ({ mutateAsync: state.verify, isPending: false }) },
    resendApplicationOtp: { useMutation: () => ({ mutateAsync: state.resend, isPending: false }) },
  } },
}));
vi.mock("wouter", () => ({ useLocation: () => ["/", state.navigate], Link: ({ href, children, ...rest }: any) => <a href={href} {...rest}>{children}</a> }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));

import CountryComparisonPage from "../client/src/pages/CountryComparisonPage";
import DossierConfirmation from "../client/src/pages/DossierConfirmation";
import VerifyApplicationEmail from "../client/src/pages/VerifyApplicationEmail";
import { parseSharedIds, profileNotes, readComparisonProfile, readFavoriteIds } from "../client/src/data/destinationComparison";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");
const FAVORITES = "3m_favorite_countries";

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  state.verify.mockReset();
  state.resend.mockReset();
  state.navigate.mockReset();
  window.history.pushState({}, "", "/procedures/comparaison");
});
afterEach(cleanup);

describe("comparateur de destinations", () => {
  it("compare les fiches sans note ni pourcentage", () => {
    localStorage.setItem(FAVORITES, JSON.stringify(["canada-travail", "france-etudes"]));
    render(<CountryComparisonPage />);
    const text = screen.getByTestId("comparison-table").textContent ?? "";
    expect(text).toContain("Canada");
    expect(text).toContain("France");
    expect(text).toContain("155 CAD");
    expect(text).not.toContain("%");
    expect(document.body.textContent).not.toMatch(/compatibilit|score/i);
  });

  it("n'attribue rien au visiteur tant qu'il n'a rien déclaré", () => {
    const profile = readComparisonProfile(null);
    for (const visaType of ["travail", "etudes", "visiteur"] as const) {
      expect(profileNotes(profile, { visaType }).map((note) => note.text).join(" ")).not.toMatch(/déclaré/);
    }
    expect(profileNotes({ ...profile, targetVisa: "etudes" }, { visaType: "travail" })[0]?.tone).toBe("check");
  });

  it("un lien partagé affiche sa sélection sans toucher aux favoris", () => {
    localStorage.setItem(FAVORITES, JSON.stringify(["canada-travail"]));
    window.history.pushState({}, "", "/procedures/comparaison?pays=allemagne-travail,inconnu,qatar-travail");
    render(<CountryComparisonPage />);
    expect(within(screen.getByTestId("comparison-table")).getByText("Allemagne")).toBeTruthy();
    expect(within(screen.getByTestId("comparison-table")).queryByText("Canada")).toBeNull();
    expect(localStorage.getItem(FAVORITES)).toBe(JSON.stringify(["canada-travail"]));
  });

  it("supporte un stockage abîmé ou un lien vide", () => {
    expect(readFavoriteIds("{oops")).toEqual([]);
    expect(readFavoriteIds('{"a":1}')).toEqual([]);
    expect(readComparisonProfile('{"education":"<x>"}').education).toBe("");
    expect(parseSharedIds("?pays=a,a,b", new Set(["a"]))).toEqual(["a"]);
  });
});

describe("code de vérification du dossier", () => {
  const open = () => {
    window.history.pushState({}, "", "/verify-application-email?dossier=3M-2026-0148");
    render(<VerifyApplicationEmail />);
    return screen.getByLabelText("Code à 6 chiffres") as HTMLInputElement;
  };

  it("un code collé est nettoyé puis vérifié une seule fois", async () => {
    state.verify.mockResolvedValue({ paymentUrl: null });
    fireEvent.change(open(), { target: { value: "123 456" } });
    await waitFor(() => expect(state.navigate).toHaveBeenCalled());
    expect(state.verify).toHaveBeenCalledTimes(1);
    expect(state.verify).toHaveBeenCalledWith({ dossierNumber: "3M-2026-0148", otp: "123456" });
  });

  it("un code refusé vide le champ et affiche le motif", async () => {
    state.verify.mockRejectedValue(new Error("Code OTP invalide"));
    const input = open();
    fireEvent.change(input, { target: { value: "000000" } });
    await screen.findByText("Code OTP invalide");
    expect(input.value).toBe("");
  });

  it("n'annonce pas un e-mail « envoyé » : le serveur confirme seulement la demande", async () => {
    state.resend.mockResolvedValue({});
    open();
    fireEvent.click(screen.getByText("Demander un nouveau code"));
    await screen.findByText("Nouveau code demandé à");
  });
});

describe("confirmation de dossier", () => {
  const saved = { dossierNumber: "3M-2026-0148", candidateName: "Candidat Exemple", email: "exemple@mail.com", destination: "canada", formula: "garanti" };

  it("reste affichée après actualisation et ne laisse rien dans le stockage durable", () => {
    localStorage.setItem("dossierConfirmation", JSON.stringify(saved));
    render(<DossierConfirmation />);
    expect(screen.getByTestId("dossier-confirmation-number").textContent).toBe("3M-2026-0148");
    expect(localStorage.getItem("dossierConfirmation")).toBeNull();
    cleanup();
    render(<DossierConfirmation />);
    expect(screen.getByTestId("dossier-confirmation-number").textContent).toBe("3M-2026-0148");
  });

  it("n'affiche jamais « garanti » comme formule", () => {
    localStorage.setItem("dossierConfirmation", JSON.stringify(saved));
    render(<DossierConfirmation />);
    expect(document.body.textContent).not.toMatch(/garanti/i);
  });

  it("sans confirmation, propose l'espace client au lieu de renvoyer à l'accueil", () => {
    render(<DossierConfirmation />);
    expect(screen.getByTestId("dossier-confirmation-missing")).toBeTruthy();
    expect(state.navigate).not.toHaveBeenCalled();
  });
});

describe("profil, ambassadeur et feuille de style", () => {
  it("la profession n'est plus enregistrée comme niveau d'études", () => {
    const page = read("client/src/pages/CompleteProfile.tsx");
    expect(page).toContain("employmentStatus: formData.occupation");
    expect(page).not.toContain("educationLevel: formData.occupation");
  });

  it("l'ambassadeur peut saisir son code, comme l'annonce la FAQ", () => {
    expect(read("client/src/pages/AmbassadorProgram.tsx")).toContain('data-testid="ambassador-code-form"');
  });

  it("aucune animation ni image ajoutée", () => {
    expect(read("client/src/styles/carnetSerie41.css")).not.toMatch(/@keyframes|animation:|url\(/);
  });
});
