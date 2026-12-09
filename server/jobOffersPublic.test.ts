import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { jobOfferPath, jobOfferSlug, jobPostingStructuredData, referenceFromJobOfferSlug, toPublicJobOffer } from "../shared/publicJobOffers";
import { buildPublicJobOffers, setPublicJobOffersForTest } from "./services/jobOffersSnapshot";
import { composePublicPrerender, getIndexablePublicPaths } from "./publicPrerender";

const read = (file: string) => readFileSync(resolve(process.cwd(), file), "utf8").replace(/\r\n/g, "\n");
const shell = '<!doctype html><html><head><title>t</title></head><body><div id="root"><!--prerender-app--></div></body></html>';
const render = (path: string) => composePublicPrerender(shell, path);
const now = new Date("2026-12-09T10:00:00Z");

const row = (overrides: Record<string, unknown> = {}) => ({
  id: 7,
  reference: "OFF-2026-0007",
  organizationId: 12,
  employerName: "Clinique du Lac",
  hideEmployerName: false,
  title: "Aide-soignant(e) H/F",
  countryCode: "LU",
  city: "Esch-sur-Alzette",
  domainId: null,
  programRef: null,
  visaSponsorship: "employer_sponsors",
  contractType: "cdi",
  contractMonths: null,
  salaryMin: "2800.00",
  salaryMax: "3200.00",
  salaryCurrency: "EUR",
  salaryPeriod: "month",
  salaryVisible: true,
  benefits: "Logement les trois premiers mois",
  languagesJson: [{ lang: "Français", level: "B2", required: true }],
  diplomasJson: [{ level: "Diplôme d'aide-soignant", required: true }],
  experienceMinYears: 2,
  startDate: null,
  startFlexible: true,
  positionsCount: 3,
  applicationDeadline: "2027-01-31",
  description: "Accompagnement des résidents dans les gestes du quotidien, en équipe, dans une maison de soins moderne. Formation à l'arrivée.",
  requirements: "Expérience en soins aux personnes âgées.",
  status: "published",
  moderationNote: "note interne à ne jamais publier",
  moderatedByAdminId: 3,
  moderatedAt: now,
  publishedAt: now,
  closedAt: null,
  closeReason: null,
  version: 1,
  createdByAdminId: 3,
  createdAt: now,
  updatedAt: now,
  ...overrides,
}) as any;

afterEach(() => setPublicJobOffersForTest([]));

describe("offres d'emploi publiques : adresse et vue publique", () => {
  it("donne une adresse lisible qui commence par la référence, et la relit", () => {
    expect(jobOfferSlug(row())).toBe("off-2026-0007-aide-soignant-e-h-f-esch-sur-alzette-luxembourg");
    expect(jobOfferPath(row())).toBe("/offres-emploi/off-2026-0007-aide-soignant-e-h-f-esch-sur-alzette-luxembourg");
    expect(referenceFromJobOfferSlug("off-2026-0007-aide-soignant-e-h-f-esch-sur-alzette-luxembourg")).toBe("OFF-2026-0007");
    expect(referenceFromJobOfferSlug("OFF-2026-0007")).toBe("OFF-2026-0007");
    expect(referenceFromJobOfferSlug("aide-soignant")).toBeNull();
  });

  it("ne publie ni note interne, ni identifiant d'employeur, ni employeur masqué, ni salaire non publié", () => {
    const visible = toPublicJobOffer(row());
    const text = JSON.stringify(visible);
    for (const hidden of ["note interne", "organizationId", "moderatedByAdminId", "createdByAdminId"]) expect(text).not.toContain(hidden);
    expect(visible.employer).toBe("Clinique du Lac");
    expect(visible.salaryLabel).toMatch(/2\s?800 à 3\s?200 EUR par mois/);
    const hidden = toPublicJobOffer(row({ hideEmployerName: true, salaryVisible: false }));
    expect(JSON.stringify(hidden)).not.toContain("Clinique du Lac");
    expect(hidden.employer).toBe("Employeur vérifié par l'agence");
    expect(hidden.salary).toBeNull();
    expect(JSON.stringify(jobPostingStructuredData(hidden, "https://www.3mtravelagency.com"))).not.toContain("Clinique du Lac");
  });

  it("l'instantané ne garde que les offres publiées et encore ouvertes", () => {
    const offers = buildPublicJobOffers([row(), row({ id: 8, reference: "OFF-2026-0008", status: "closed" }), row({ id: 9, reference: "OFF-2026-0009", applicationDeadline: "2026-11-30" }), row({ id: 10, reference: "OFF-2026-0010", status: "draft" })], now);
    expect(offers.map((offer) => offer.reference)).toEqual(["OFF-2026-0007"]);
  });

  it("les données JobPosting décrivent le poste (type de contrat, lieu, salaire, date limite)", () => {
    const data = jobPostingStructuredData(toPublicJobOffer(row()), "https://www.3mtravelagency.com");
    expect(data["@type"]).toBe("JobPosting");
    expect(data.employmentType).toBe("FULL_TIME");
    expect(data.validThrough).toBe("2027-01-31T23:59:59Z");
    expect(data.jobLocation.address.addressCountry).toBe("LU");
    expect(data.baseSalary?.value).toMatchObject({ minValue: 2800, maxValue: 3200, unitText: "MONTH" });
    expect(data.directApply).toBe(true);
  });
});

describe("offres d'emploi publiques : prérendu et plan du site", () => {
  it("la liste est indexable et affiche les postes ouverts, ou une invitation à l'évaluation quand il n'y en a aucun", () => {
    const empty = render("/offres-emploi");
    expect(empty.status).toBe(200);
    expect(empty.html).toContain('<meta name="robots" content="index,follow" />');
    expect(empty.html).toContain("Aucun poste ouvert pour le moment");
    setPublicJobOffersForTest(buildPublicJobOffers([row()], now));
    const listed = render("/offres-emploi").html;
    expect(listed).toContain(`href="${jobOfferPath(row())}"`);
    expect(getIndexablePublicPaths()).toContain("/offres-emploi");
  });

  it("chaque poste ouvert a sa page prérendue (titre, JobPosting, adresse canonique) et entre dans le plan du site", () => {
    setPublicJobOffersForTest(buildPublicJobOffers([row()], now));
    const path = jobOfferPath(row());
    const page = render(path);
    expect(page.status).toBe(200);
    expect(page.html).toContain("<title>Aide-soignant(e) H/F");
    expect(page.html).toContain('"@type":"JobPosting"');
    expect(page.html).toContain(`<link rel="canonical" href="https://www.3mtravelagency.com${path}" />`);
    expect(page.html).toContain("Postuler sans compte");
    expect(page.html).not.toContain("note interne");
    expect(getIndexablePublicPaths()).toContain(path);
    // Ancienne adresse (titre modifié) : même référence, canonique vers l'adresse actuelle.
    expect(render("/offres-emploi/off-2026-0007-ancien-titre").html).toContain(`<link rel="canonical" href="https://www.3mtravelagency.com${path}" />`);
    // Offre inconnue ou retirée : pas de page indexable.
    expect(render("/offres-emploi/off-2026-0999-inconnu").status).toBe(404);
  });
});

describe("offres d'emploi publiques : candidature directe sans compte", () => {
  const router = read("server/routers/jobOffers.ts");
  const block = router.slice(router.indexOf("applyDirect: publicProcedure"), router.indexOf("// ─── Espace candidat"));

  it("est ouverte sans compte, exige l'accord, freine les envois en rafale et ignore les robots", () => {
    expect(block).toContain("applyDirect: publicProcedure");
    expect(block).not.toContain("candidateProcedure");
    expect(block).toContain("consent: z.boolean().refine((value) => value === true");
    expect(block).toContain("evaluationSubmissionGuard.assertAllowed(ctx?.req, input.email)");
    expect(block).toContain("isOfferOpen(offer)");
    expect(block.indexOf("if (input.website)")).toBeLessThan(block.indexOf("db.insert(evaluations)"));
  });

  it("ouvre une fiche candidat rattachée à l'offre, avec le même circuit que l'évaluation gratuite, une seule fois par adresse et par offre", () => {
    expect(block).toContain("db.insert(evaluations)");
    expect(block).toContain("acquisitionCampaign: campaign");
    expect(block).toContain("eq(evaluations.acquisitionCampaign, campaign)");
    expect(block).toContain("openStructuredEvaluation(evaluationId)");
    expect(block).toContain("sendEvaluationReceptionEmail(");
    expect(block).toContain("triggerBilanAuto(evaluationId)");
    expect(block).toContain("createEvaluationUploadToken(evaluationId, email)");
    expect(block).toContain('relatedId: `evaluation_${evaluationId}`');
  });

  it("l'administration voit les candidatures directes par offre, et chaque consultation est journalisée", () => {
    const admin = router.slice(router.indexOf("adminDirectApplications:"), router.indexOf("adminApplications:"));
    expect(admin).toContain("requireValidAdminSession(input.sessionToken)");
    expect(admin).toContain('audit(db, admin, "job_direct_applications.viewed"');
    expect(router).toContain("directApplicationsCount");
    expect(read("client/src/components/AdminJobOffers.tsx")).toContain("Candidatures directes (sans compte)");
    // Publier ou clôturer rafraîchit tout de suite la page publique.
    expect((router.match(/void refreshPublicJobOffers\(\)/g) ?? []).length).toBe(2);
  });

  it("les pages publiques sont branchées et mesurent clics, début de saisie et envois sans donnée personnelle", () => {
    const app = read("client/src/App.tsx");
    expect(app).toContain('<Route path={"/offres-emploi"} component={JobOffersPublic} />');
    expect(app).toContain('<Route path={"/offres-emploi/:slug"} component={JobOfferDetailPage} />');
    const page = read("client/src/pages/JobOffersPublic.tsx");
    for (const event of ["job_offer_click", "job_offer_view", "job_apply_start", "job_application_submitted", "form_submitted"]) expect(page).toContain(`trackEvent("${event}"`);
    for (const call of page.match(/trackEvent\([^)]*\)/g) ?? []) expect(call).not.toMatch(/fullName|email|whatsappPhone|phone/);
  });
});
