// @vitest-environment jsdom
import React from "react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

(globalThis as any).React = React;

const state = vi.hoisted(() => ({
  mine: [] as any[],
  requests: { emailVerified: true, requests: [] as any[] } as any,
}));

vi.mock("@/lib/trpc", () => ({
  trpc: {
    useUtils: () => ({ studyCatalog: { myApplications: { invalidate: vi.fn() } } }),
    studyCatalog: {
      myApplications: { useQuery: () => ({ data: state.mine }) },
      myAdmissionRequests: { useQuery: () => ({ data: state.requests }) },
      withdraw: { useMutation: () => ({ mutate: vi.fn(), isPending: false }) },
    },
  },
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/analytics", () => ({ trackEvent: vi.fn() }));

import { CandidateStudyApplications } from "@/components/CandidateStudyApplications";
import { frenchEquivalentOfEnglishPath } from "../client/src/contexts/LanguageContext";
import { composePublicPrerender, getIndexablePublicPaths } from "./publicPrerender";
import { UNIVERSITY_PAGE_PATHS, UNIVERSITY_PAGE_SEO } from "../shared/universityPartnership";

const root = resolve(import.meta.dirname, "..");
const read = (path: string) => readFileSync(resolve(root, path), "utf8").replace(/\r\n/g, "\n");
const router = read("server/routers/studyCatalog.ts");
const between = (start: string, end: string) => router.slice(router.indexOf(start), router.indexOf(end, router.indexOf(start)));

afterEach(() => {
  cleanup();
  state.mine = [];
  state.requests = { emailVerified: true, requests: [] };
});

const application = { id: 5, rank: 1, status: "documents_requested", statusLabel: "Pièces demandées", next: "Déposez les pièces demandées dans votre espace.", institutionName: "Université exemple", programName: "Master exemple", intakeLabel: "Rentrée exemple", documents: [], canWithdraw: true };

describe("corridor d'admission : suivi côté candidat", () => {
  it("la carte « Mes candidatures études » de l'espace montre l'étape de chaque candidature, quel que soit le projet du candidat", () => {
    state.mine = [application];
    render(<CandidateStudyApplications enabled />);
    const card = screen.getByTestId("candidate-study-applications");
    expect(card.textContent).toMatch(/Pièces demandées/);
    expect(card.textContent).toMatch(/Déposez les pièces demandées/);
    expect(read("client/src/pages/EvaluationSpace.tsx")).toContain("<CandidateStudyApplications enabled={isAuthenticated} />");
    // Le panneau « Opportunités » ne répète plus la liste dans l'espace.
    expect(read("client/src/components/ClientOpportunities.tsx")).toContain("showMyApplications={false}");
  });

  it("une demande envoyée sans compte apparaît dans l'espace une fois l'adresse e-mail confirmée", () => {
    state.requests = { emailVerified: true, requests: [{ evaluationId: 1, dossierCode: "3M-REF", target: "Université exemple · Master exemple · Rentrée exemple", createdAt: "2026-12-01T00:00:00.000Z" }] };
    render(<CandidateStudyApplications enabled />);
    expect(screen.getByTestId("candidate-admission-requests").textContent).toMatch(/3M-REF/);
    cleanup();
    state.requests = { emailVerified: false, requests: [], hiddenCount: 1 };
    render(<CandidateStudyApplications enabled />);
    expect(screen.getByTestId("candidate-admission-requests-verify").textContent).toMatch(/confirmez votre adresse e-mail/);
  });

  it("n'affiche rien sans candidature ni demande, ni hors connexion", () => {
    const { container } = render(<CandidateStudyApplications enabled />);
    expect(container.textContent).toBe("");
    state.mine = [application];
    cleanup();
    expect(render(<CandidateStudyApplications enabled={false} />).container.textContent).toBe("");
  });

  it("serveur : les demandes sans compte sont lues par adresse e-mail confirmée, jamais celles d'un autre compte", () => {
    const block = between("myAdmissionRequests: candidateProcedure", "applyToIntake: candidateProcedure");
    expect(block).toContain("emailVerified");
    expect(block).toContain("if (!emailVerified) return { emailVerified, requests: [], hiddenCount: owned.length }");
    expect(router).toContain("row.candidateId === null || row.candidateId === candidate.id");
  });
});

describe("corridor d'admission : conversion, notifications et e-mails", () => {
  it("une demande sans compte devient une candidature suivie seulement avec un compte de même adresse, dans la limite de trois vœux", () => {
    const block = between("adminConvertAdmissionRequest:", "adminSetApplicationStatus:");
    expect(block).toContain("requireValidAdminSession(input.sessionToken)");
    expect(block).toContain("Aucun compte candidat avec cette adresse e-mail");
    expect(block).toContain("Cette demande est déjà rattachée à un autre compte.");
    expect(block).toContain("MAX_ACTIVE_STUDY_APPLICATIONS");
    expect(block).toContain("consentTextVersion: ADMISSION_REQUEST_CONSENT_VERSION");
    expect(block).toContain('action: "converted_from_admission_request"');
    expect(block).toContain("relayStudyToCandidate(");
    expect(block).toContain('"study_catalog.admission_request_converted"');
    // Idempotent : une seconde conversion renvoie la candidature existante.
    expect(block).toContain("alreadyTracked: true as const");
  });

  it("chaque changement d'étape prévient le candidat dans son espace ET par e-mail (sauf case décochée)", () => {
    const block = between("adminSetApplicationStatus:", "\n});");
    expect(block).toContain("if (changed && input.notifyCandidate)");
    expect(block).toContain("relayStudyToCandidate(db, {");
    const relay = read("server/services/studyApplicationRelay.ts");
    expect(relay).toContain("clientNotifications");
    expect(relay).toContain("await sendEmail({");
    expect(relay).toContain("aucune admission ni aucun visa n'est garanti");
  });

  it("l'équipe reçoit un e-mail pour chaque nouvelle demande d'admission, avec ou sans compte", () => {
    expect(between("applyToIntake: candidateProcedure", "withdraw: candidateProcedure")).toContain("emailStudyTeam({");
    expect(between("requestAdmissionDirect: publicProcedure", "adminTree:")).toContain("emailStudyTeam({");
    expect(read("server/services/studyApplicationRelay.ts")).toContain("export const STUDY_TEAM_EMAIL = RECRUITMENT_TEAM_EMAIL");
  });
});

describe("corridor d'admission : page anglaise pour les établissements", () => {
  it("/en/partner-universities est routée, indexable, reliée par hreflang et renvoie vers la page française", () => {
    expect(read("client/src/App.tsx")).toContain('<Route path={"/en/partner-universities"} component={UniversityPartners} />');
    expect(frenchEquivalentOfEnglishPath(UNIVERSITY_PAGE_PATHS.en)).toBe(UNIVERSITY_PAGE_PATHS.fr);
    expect(getIndexablePublicPaths()).toEqual(expect.arrayContaining([UNIVERSITY_PAGE_PATHS.fr, UNIVERSITY_PAGE_PATHS.en]));
    const template = "<!doctype html><html lang=\"fr\"><head><title>x</title></head><body><div id=\"root\"><!--prerender-app--></div></body></html>";
    const fr = composePublicPrerender(template, UNIVERSITY_PAGE_PATHS.fr).html;
    const en = composePublicPrerender(template, UNIVERSITY_PAGE_PATHS.en).html;
    expect(fr).toContain('hreflang="en" href="https://www.3mtravelagency.com/en/partner-universities"');
    expect(en).toContain('hreflang="fr" href="https://www.3mtravelagency.com/universites-partenaires"');
    expect(en).toContain(UNIVERSITY_PAGE_SEO.en.title);
    expect(en).toContain("Higher-education institutions: recruit in Central Africa with 3M");
    expect(read("client/src/pages/EnHome.tsx")).toContain('href="/en/partner-universities"');
    expect(read("client/src/pages/UniversityPartners.tsx")).toContain("UNIVERSITY_PAGE_SEO[en ? \"en\" : \"fr\"].title");
  });

  it("aucun nom d'établissement ni chiffre de résultat n'est écrit en dur dans la page anglaise", () => {
    const html = composePublicPrerender("<!doctype html><html><head><title>x</title></head><body><div id=\"root\"><!--prerender-app--></div></body></html>", UNIVERSITY_PAGE_PATHS.en).html;
    const body = html.slice(html.indexOf('aria-label="Higher-education institutions"'));
    expect(body).not.toMatch(/\d+\s?%/);
    expect(body).not.toMatch(/University of|Université de/);
  });
});
