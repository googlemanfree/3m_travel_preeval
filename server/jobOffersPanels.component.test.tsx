// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";

(globalThis as any).React = React;

const state = vi.hoisted(() => ({
  offers: { data: [] as any[], isLoading: false },
  mine: { data: [] as any[] },
  adminOffers: { data: [] as any[], error: null as null | { message: string } },
  adminApplications: { data: [] as any[], error: null as null | { message: string } },
  adminReports: { data: [] as any[], error: null as null | { message: string } },
  apply: vi.fn(),
  withdraw: vi.fn(),
  report: vi.fn(),
  setOfferStatus: vi.fn(),
  setApplicationStatus: vi.fn(),
  handleReport: vi.fn(),
}));

vi.mock("@/lib/trpc", () => {
  const mutation = (fn: ReturnType<typeof vi.fn>) => ({ useMutation: () => ({ mutate: fn, isPending: false }) });
  return {
  trpc: {
    useUtils: () => ({ jobOffers: { myApplications: { invalidate: vi.fn() }, list: { invalidate: vi.fn() }, adminOffers: { invalidate: vi.fn() }, adminApplications: { invalidate: vi.fn() }, adminReports: { invalidate: vi.fn() }, adminDirectApplications: { invalidate: vi.fn() } } }),
    jobOffers: {
      list: { useQuery: () => state.offers },
      myApplications: { useQuery: () => state.mine },
      applyToOffer: mutation(state.apply),
      withdrawApplication: mutation(state.withdraw),
      reportOffer: mutation(state.report),
      adminOffers: { useQuery: () => state.adminOffers },
      adminApplications: { useQuery: () => state.adminApplications },
      adminReports: { useQuery: () => state.adminReports },
      adminDirectApplications: { useQuery: () => ({ data: [], isLoading: false, error: null }) },
      adminSaveOffer: mutation(vi.fn()),
      adminSetOfferStatus: mutation(state.setOfferStatus),
      adminSetApplicationStatus: mutation(state.setApplicationStatus),
      adminHandleReport: mutation(state.handleReport),
    },
  },
  };
});
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/analytics", () => ({ trackEvent: vi.fn() }));

import { JobOpportunities } from "@/components/JobOpportunities";
import { AdminJobOffers } from "@/components/AdminJobOffers";

const offer = {
  id: 1, reference: "OFF-2026-0001", title: "Soudeur industriel", employer: "Employeur vérifié par l'agence", countryCode: "CA", city: "Ville exemple", contractType: "cdi", contractMonths: null,
  visaSponsorship: "employer_sponsors", salary: { min: "25.00", max: "32.00", currency: "CAD", period: "hour" }, benefits: "Logement la première année", languages: [], diplomas: [], experienceMinYears: 3,
  startDate: "2027-03-01", startFlexible: true, positionsCount: 2, applicationDeadline: "2027-01-15", description: "Poste de soudeur dans un atelier de fabrication métallique.", requirements: "Lecture de plans",
  precheck: [{ key: "experience", label: "Expérience : 3 an(s)", state: "partial", detail: "2 an(s) déclaré(s)" }, { key: "diploma", label: "Diplôme : BTS", state: "unknown", detail: "Non renseigné" }], applied: false,
};
const application = (id: number, status = "submitted") => ({ id, status, statusLabel: "Reçue par l'agence", next: "Votre conseiller examine votre candidature.", reference: `OFF-${id}`, title: `Offre ${id}`, employer: "Employeur vérifié par l'agence", canWithdraw: true });

afterEach(() => {
  cleanup();
  state.offers = { data: [], isLoading: false }; state.mine = { data: [] };
  state.adminOffers = { data: [], error: null }; state.adminApplications = { data: [], error: null }; state.adminReports = { data: [], error: null };
  for (const fn of [state.apply, state.withdraw, state.report, state.setOfferStatus, state.setApplicationStatus, state.handleReport]) fn.mockReset();
});

describe("emploi côté candidat", () => {
  it("dit honnêtement qu'aucune offre n'est ouverte", () => {
    render(<JobOpportunities countryCode="CA" countryName="Canada" />);
    expect(screen.getByTestId("job-opportunities-empty").textContent).toMatch(/Aucune offre vérifiée/);
  });

  it("montre l'offre, le salaire seulement s'il est publié, le pré-contrôle qui informe et aucun lien sortant", () => {
    state.offers = { data: [offer, { ...offer, id: 2, title: "Offre sans salaire", salary: null, precheck: [] }], isLoading: false };
    render(<JobOpportunities countryCode="CA" countryName="Canada" />);
    const card = screen.getByTestId("job-offer-1");
    expect(card.textContent).toMatch(/Salaire : 25 – 32 CAD par heure/);
    expect(card.textContent).toMatch(/Partiel/);
    expect(card.textContent).toMatch(/À préciser/);
    expect(card.textContent).toMatch(/n'empêche jamais de postuler/);
    expect(card.querySelectorAll('a[href^="http"]').length).toBe(0);
    expect(screen.getByTestId("job-offer-2").textContent).toMatch(/Salaire communiqué par votre conseiller/);
  });

  it("n'envoie la candidature qu'avec l'accord du candidat", () => {
    state.offers = { data: [offer], isLoading: false };
    render(<JobOpportunities countryCode="CA" countryName="Canada" />);
    fireEvent.click(screen.getByTestId("job-apply-1"));
    const confirm = screen.getByTestId("job-apply-confirm") as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    fireEvent.click(screen.getByLabelText(/J'autorise 3M TRAVEL AGENCY à présenter un profil minimal/));
    fireEvent.click(confirm);
    expect(state.apply).toHaveBeenCalledWith({ offerId: 1, consent: true, note: null });
  });

  it("permet de signaler une offre et bloque au-delà de cinq candidatures en cours", () => {
    state.offers = { data: [offer], isLoading: false };
    state.mine = { data: [1, 2, 3, 4, 5].map((id) => application(id)) };
    render(<JobOpportunities countryCode="CA" countryName="Canada" />);
    expect((screen.getByTestId("job-apply-1") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByTestId("job-my-applications").textContent).toMatch(/5\/5 en cours/);
    fireEvent.click(screen.getByTestId("job-report-1"));
    fireEvent.click(screen.getByTestId("job-report-confirm"));
    expect(state.report).toHaveBeenCalledWith({ offerId: 1, reason: "fees_requested", details: null });
    fireEvent.click(within(screen.getByTestId("job-my-applications")).getAllByText("Retirer cette candidature")[0]);
    expect(state.withdraw).toHaveBeenCalledWith({ applicationId: 1 });
  });
});

describe("emploi côté administration", () => {
  const adminOffer = (over: Record<string, unknown> = {}) => ({ id: 9, reference: "OFF-2026-0009", organizationId: null, employerName: "Entreprise exemple", hideEmployerName: false, title: "Soudeur industriel", countryCode: "CA", city: "Ville exemple", contractType: "cdi", visaSponsorship: "employer_sponsors", description: "Atelier de fabrication métallique, travail en équipe, lecture de plans, consignes de sécurité, formation interne à l'arrivée.", requirements: null, languagesJson: [], diplomasJson: [], status: "in_moderation", moderationNote: null, applicationsCount: 2, ...over });

  it("analyse le texte d'une offre : coordonnées et demande d'argent sont signalées avant toute publication", () => {
    state.adminOffers = { data: [adminOffer({ description: "Écrivez à rh@exemple.org. Versez des frais de dossier avant le départ du candidat pour confirmer." })], error: null };
    render(<AdminJobOffers sessionToken={"t".repeat(30)} />);
    fireEvent.click(screen.getByRole("tab", { name: /Offres/ }));
    const flags = screen.getByTestId("offer-flags");
    expect(flags.textContent).toMatch(/rh@exemple\.org/);
    expect(flags.textContent).toMatch(/Demande d'argent possible/);
  });

  it("envoie les quatre contrôles avec la demande de publication", () => {
    state.adminOffers = { data: [adminOffer()], error: null };
    render(<AdminJobOffers sessionToken={"t".repeat(30)} />);
    fireEvent.click(screen.getByRole("tab", { name: /Offres/ }));
    const row = screen.getByTestId("admin-job-offer-9");
    for (const checkbox of within(row).getAllByRole("checkbox")) fireEvent.click(checkbox);
    fireEvent.click(within(row).getByRole("button", { name: "Publier" }));
    expect(state.setOfferStatus).toHaveBeenCalledWith(expect.objectContaining({ id: 9, status: "published", checks: { noFees: true, noDiscrimination: true, noContact: true, visaCoherent: true } }));
  });

  it("traite une candidature : étape, motif de refus codé, prévenir le candidat", () => {
    state.adminApplications = { data: [{ id: 4, candidateId: 3, candidateName: "Awa Exemple", candidateEmail: "awa@exemple.org", candidatePhone: null, offerId: 9, offerReference: "OFF-2026-0009", offerTitle: "Soudeur industriel", status: "submitted", disclosureLevel: 1, precheck: [{ label: "Expérience : 3 an(s)", state: "partial" }], profile: { jobTitle: "Soudeur", yearsOfExperience: "2 ans", educationLevel: null }, coverNote: "Disponible dès mars", rejectionCode: null, adminNote: null, submittedAt: null, lastStatusAt: null }], error: null };
    render(<AdminJobOffers sessionToken={"t".repeat(30)} />);
    // Les candidatures directes (sans compte) s'ouvrent en premier ; celles de l'espace candidat sont dans l'onglet voisin.
    expect(screen.getByTestId("admin-job-direct-applications")).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "Candidatures depuis l'espace candidat" }));
    const queue = screen.getByTestId("admin-job-applications");
    expect(queue.textContent).toMatch(/Profil minimal présenté : jobTitle : Soudeur/);
    expect(queue.textContent).not.toMatch(/educationLevel/);
    fireEvent.change(within(queue).getAllByRole("combobox")[1], { target: { value: "rejected" } });
    fireEvent.change(within(queue).getAllByRole("combobox")[2], { target: { value: "position_filled" } });
    fireEvent.click(within(queue).getByRole("button", { name: /Enregistrer et prévenir le candidat/ }));
    expect(state.setApplicationStatus).toHaveBeenCalledWith(expect.objectContaining({ applicationId: 4, status: "rejected", rejectionCode: "position_filled", notifyCandidate: true }));
  });

  it("instruit un signalement : décision obligatoire, retrait de l'offre si fondé", () => {
    state.adminReports = { data: [{ id: 2, offerId: 9, offerReference: "OFF-2026-0009", offerTitle: "Soudeur industriel", offerStatus: "in_moderation", reason: "fees_requested", details: "On m'a demandé de payer", status: "open", decisionNote: null, createdAt: null }], error: null };
    render(<AdminJobOffers sessionToken={"t".repeat(30)} />);
    fireEvent.click(screen.getByRole("tab", { name: /Signalements/ }));
    const list = screen.getByTestId("admin-job-reports");
    expect(list.textContent).toMatch(/On me demande de l'argent/);
    fireEvent.change(within(list).getByLabelText("Décision prise"), { target: { value: "Offre retirée" } });
    fireEvent.click(within(list).getByRole("button", { name: /Fondé : retirer l'offre/ }));
    expect(state.handleReport).toHaveBeenCalledWith({ sessionToken: "t".repeat(30), id: 2, status: "upheld", decisionNote: "Offre retirée" });
  });

  it("relaie le message du serveur quand la migration 0089 n'est pas appliquée", () => {
    state.adminOffers = { data: [], error: { message: "Les offres d'emploi ne sont pas encore activées : la migration 0089 doit être appliquée." } };
    render(<AdminJobOffers sessionToken={"t".repeat(30)} />);
    expect(screen.getByRole("alert").textContent).toMatch(/migration 0089/);
  });
});

describe("questions propres à l'offre", () => {
  const questions = [
    { id: "q1", label: "Avez-vous un permis de conduire B valide ?", type: "yes_no", required: true, help: null, options: [] },
    { id: "q2", label: "Disponibilité pour le travail de nuit", type: "single_choice", required: false, help: "Équipes en rotation", options: ["Oui, toutes les semaines", "Parfois", "Non"] },
  ];

  it("candidat : les questions obligatoires bloquent l'envoi, puis les réponses partent avec la candidature", () => {
    state.offers = { data: [{ ...offer, questions }], isLoading: false };
    render(<JobOpportunities countryCode="CA" countryName="Canada" />);
    fireEvent.click(screen.getByTestId("job-apply-1"));
    expect(screen.getByTestId("job-offer-question-fields").textContent).toMatch(/Questions de l'employeur/);
    expect(screen.getByTestId("job-offer-question-fields").textContent).toMatch(/Équipes en rotation/);
    fireEvent.click(screen.getByLabelText(/J'autorise 3M TRAVEL AGENCY à présenter un profil minimal/));
    const confirm = screen.getByTestId("job-apply-confirm") as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    fireEvent.click(screen.getByLabelText("Oui"));
    fireEvent.click(screen.getByLabelText("Parfois"));
    expect(confirm.disabled).toBe(false);
    fireEvent.click(confirm);
    expect(state.apply).toHaveBeenCalledWith({ offerId: 1, consent: true, note: null, answers: { q1: "Oui", q2: "Parfois" } });
  });

  it("administration : l'éditeur signale une question discriminatoire et la liste montre les réponses", () => {
    state.adminOffers = { data: [{ id: 9, reference: "OFF-2026-0009", organizationId: null, employerName: "Entreprise exemple", hideEmployerName: false, title: "Soudeur industriel", countryCode: "CA", city: null, contractType: "cdi", visaSponsorship: "employer_sponsors", description: "Atelier de fabrication métallique, travail en équipe, lecture de plans, consignes de sécurité, formation interne à l'arrivée.", requirements: null, languagesJson: [], diplomasJson: [], status: "draft", moderationNote: null, applicationsCount: 0, directApplicationsCount: 0, questions: [{ ...questions[0], expected: "Oui" }, { id: "q2", label: "Quel âge avez-vous ?", type: "number", required: false, help: null, options: [], expected: null }] }], error: null };
    render(<AdminJobOffers sessionToken="token" />);
    fireEvent.click(screen.getByRole("tab", { name: /^Offres/ }));
    expect(screen.getByTestId("admin-job-offer-9").textContent).toMatch(/2 question\(s\) aux candidats/);
    fireEvent.click(screen.getByRole("button", { name: "Modifier" }));
    expect(screen.getByTestId("job-offer-question-issues").textContent).toMatch(/Question 2 : une question ne peut pas porter sur l'âge/);
    expect(screen.getByTestId("job-offer-questions-editor").textContent).toMatch(/jamais montrée au candidat/);

    state.adminApplications = { data: [{ id: 3, candidateId: 4, candidateName: "Candidat exemple", candidateEmail: null, candidatePhone: null, offerId: 9, offerReference: "OFF-2026-0009", offerTitle: "Soudeur industriel", status: "submitted", disclosureLevel: 1, precheck: [], profile: {}, coverNote: null, rejectionCode: null, adminNote: null, answers: [{ questionId: "q1", label: "Avez-vous un permis de conduire B valide ?", type: "yes_no", value: "Non", matchesExpected: false }] }], error: null };
    fireEvent.click(screen.getByRole("tab", { name: /espace candidat/ }));
    expect(screen.getByTestId("job-offer-answers").textContent).toMatch(/permis de conduire B valide \?Non/);
    expect(screen.getByTestId("job-offer-answers").textContent).toMatch(/Différente de la réponse attendue/);
  });
});
