import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  ADMISSION_CAMPAIGN_PREFIX,
  UNIVERSITY_PARTNERS_PATH,
  admissionCampaign,
  agencyRelationForRequestStatus,
  intakeIdFromAdmissionCampaign,
  isShowcasedPartnerInstitution,
  normalizeInstitutionWebsite,
  universityRequestProblem,
  universityRequestReference,
  type UniversityRequestInput,
} from "../shared/universityPartnership";
import { universityAckEmail } from "./routers/universityPartnership";
import { UNIVERSITY_REQUESTS_DDL } from "./services/universityPartnershipStore";
import { composePublicPrerender, getIndexablePublicPaths } from "./publicPrerender";

const read = (file: string) => readFileSync(resolve(process.cwd(), file), "utf8").replace(/\r\n/g, "\n");
const shell = '<!doctype html><html><head><title>t</title></head><body><div id="root"><!--prerender-app--></div></body></html>';

const valid: UniversityRequestInput = {
  institutionName: "Université Exemple",
  countryCode: "CA",
  institutionKind: "university",
  contactName: "Responsable admissions",
  email: "admissions@example.edu",
  interests: ["verified_applications"],
  privacyConsent: true,
};

describe("demande de partenariat université : règles", () => {
  it("accepte une demande complète et signale le premier problème bloquant", () => {
    expect(universityRequestProblem(valid)).toBeNull();
    expect(universityRequestProblem({ ...valid, institutionName: "U" })).toMatch(/nom officiel/);
    expect(universityRequestProblem({ ...valid, countryCode: "Canada" })).toMatch(/pays/);
    expect(universityRequestProblem({ ...valid, email: "pas-un-email" })).toMatch(/e-mail/);
    expect(universityRequestProblem({ ...valid, interests: [] })).toMatch(/collaboration/);
    expect(universityRequestProblem({ ...valid, privacyConsent: false })).toMatch(/accord/);
  });

  it("référence lisible et site nettoyé (https ajouté, autres protocoles refusés)", () => {
    expect(universityRequestReference(7, "2026-12-10T10:00:00Z")).toBe("UNI-2026-0007");
    expect(normalizeInstitutionWebsite("www.example.edu")).toBe("https://www.example.edu/");
    expect(normalizeInstitutionWebsite("javascript:alert(1)")).toBeNull();
    expect(normalizeInstitutionWebsite("localhost")).toBeNull();
    expect(normalizeInstitutionWebsite("")).toBeNull();
  });

  it("la vitrine n'affiche qu'un établissement publié ET partenaire ; « actif » ne marque partenaire qu'avec l'accord de présentation", () => {
    expect(isShowcasedPartnerInstitution({ status: "published", agencyRelation: "partner" })).toBe(true);
    expect(isShowcasedPartnerInstitution({ status: "draft", agencyRelation: "partner" })).toBe(false);
    expect(isShowcasedPartnerInstitution({ status: "published", agencyRelation: "listed" })).toBe(false);
    expect(agencyRelationForRequestStatus("active", true)).toBe("partner");
    expect(agencyRelationForRequestStatus("active", false)).toBe("listed");
    expect(agencyRelationForRequestStatus("agreement_in_progress", true)).toBe("listed");
    expect(agencyRelationForRequestStatus("declined", true)).toBe("listed");
  });

  it("l'accusé de réception (FR / EN) ne présente jamais le partenariat comme acquis", () => {
    const fr = universityAckEmail({ contactName: "A <b>", institutionName: "Université X", locale: "fr" }, "UNI-2026-0001");
    expect(fr.subject).toContain("UNI-2026-0001");
    expect(fr.html).toContain("ne vaut pas accord");
    expect(fr.html).not.toContain("<b>");
    const en = universityAckEmail({ contactName: "A", institutionName: "University X", locale: "en" }, "UNI-2026-0001");
    expect(en.html).toContain("does not constitute an agreement");
  });

  it("la table est additive et créée au premier usage (aucune migration manuelle)", () => {
    expect(UNIVERSITY_REQUESTS_DDL).toMatch(/^CREATE TABLE IF NOT EXISTS university_partnership_requests/);
    const router = read("server/routers/universityPartnership.ts");
    expect(router).toContain("ensureUniversityRequestsTable");
    // La fiche catalogue créée depuis une demande reste un brouillon « référencé » : rien n'est publié automatiquement.
    expect(router).toMatch(/agencyRelation: "listed",\s*status: "draft"/);
    expect(router).toContain("submissionGuard.assertAllowed");
  });
});

describe("demande d'admission sans compte", () => {
  it("rattache la fiche candidat à la rentrée par acquisitionCampaign", () => {
    expect(admissionCampaign(42)).toBe(`${ADMISSION_CAMPAIGN_PREFIX}42`);
    expect(intakeIdFromAdmissionCampaign("admission:42")).toBe(42);
    expect(intakeIdFromAdmissionCampaign("offre:OFF-2026-0001")).toBeNull();
    expect(intakeIdFromAdmissionCampaign(null)).toBeNull();
  });

  it("le serveur n'accepte qu'une rentrée publiée, ouverte, d'un programme et d'un établissement publiés, avec accord et limites anti-abus", () => {
    const source = read("server/routers/studyCatalog.ts");
    const block = source.slice(source.indexOf("requestAdmissionDirect:"), source.indexOf("// ─── Administration"));
    expect(block).toContain("evaluationSubmissionGuard.assertAllowed");
    expect(block).toContain('eq(studyIntakes.status, "published")');
    expect(block).toContain('eq(studyPrograms.status, "published")');
    expect(block).toContain('eq(studyInstitutions.status, "published")');
    expect(block).toContain("canApplyToIntake(intake)");
    expect(block).toContain('projectType: "etudes"');
    expect(block).toContain("openStructuredEvaluation(evaluationId)");
    // Vitrine : publié ET partenaire.
    expect(source).toMatch(/partnerShowcase:[\s\S]*eq\(studyInstitutions\.status, "published"\), eq\(studyInstitutions\.agencyRelation, "partner"\)/);
  });
});

describe("page publique /universites-partenaires", () => {
  it("route déclarée, liens depuis le pied de page, la recherche et la page études", () => {
    expect(read("client/src/App.tsx")).toContain(`<Route path={"${UNIVERSITY_PARTNERS_PATH}"} component={UniversityPartners} />`);
    expect(read("client/src/components/Footer.tsx")).toContain(`href: "${UNIVERSITY_PARTNERS_PATH}"`);
    expect(read("client/src/components/NavbarSearchBar.tsx")).toContain(`path: '${UNIVERSITY_PARTNERS_PATH}'`);
    expect(read("client/src/pages/VisaEtudes.tsx")).toContain(`href={en ? "/en/partner-universities" : "${UNIVERSITY_PARTNERS_PATH}"}`);
  });

  it("aucun partenaire, logo, chiffre ou témoignage écrit en dur : la vitrine lit le catalogue", () => {
    const page = read("client/src/pages/UniversityPartners.tsx");
    expect(page).toContain("<StudyOpportunities showcase />");
    expect(page).not.toMatch(/<img\b/);
    expect(page).not.toMatch(/\d+\s?%|\d{2,}\s+(étudiants|candidats|universités|students)/);
    expect(page).toContain("L'admission reste décidée par l'établissement");
  });

  it("prérendu indexable, bilingue pour les établissements, sans promesse d'admission", () => {
    const result = composePublicPrerender(shell, UNIVERSITY_PARTNERS_PATH);
    expect(result.status).toBe(200);
    expect(result.html).toContain('<meta name="robots" content="index,follow" />');
    expect(result.html).toContain("Higher-education institutions: become a partner");
    expect(result.html).toContain("Aucune admission ni aucun visa n'est garanti");
    expect(getIndexablePublicPaths()).toContain(UNIVERSITY_PARTNERS_PATH);
  });

  it("la fiche 360 montre les candidatures études du candidat", () => {
    expect(read("client/src/components/Candidate360Workspace.tsx")).toContain("<AdminCandidateStudyApplications sessionToken={sessionToken} candidateId={summaryCandidateId} />");
  });
});
