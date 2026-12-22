import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = resolve(import.meta.dirname, "..");
const read = (path: string) => readFileSync(resolve(root, path), "utf8").replace(/\r\n/g, "\n");

const procedures = read("client/src/data/procedures107Complete.ts");
const institutional = read("client/src/data/institutionalProcedureSources.ts");
const form = read("client/src/components/SimpleMultiProjectForm.tsx");
const home = read("client/src/pages/Home.tsx");
const countryDetail = read("client/src/pages/CountryDetailPage.tsx");
const flightsPage = read("client/src/pages/Flights.tsx");
const flightBooking = read("server/routers/flightBooking.ts");
const flightsRouter = read("server/routers/flights.ts");
const company = read("client/src/lib/companyContacts.ts");
const aureol = read("shared/aureolSiteKnowledge.ts");

describe("QA contrôle — procédures, évaluation, vols, marque", () => {
  it("couvre les trois types : visiteur, travail et études (passeports contextualisés, sans « processus simple »)", () => {
    expect(procedures).not.toContain("Processus simple");
    expect(procedures).toContain("Passeport valide ≥ 3 mois après la fin du séjour prévu");
    expect(procedures).toContain(
      "Passeport en cours de validité (durée exacte selon pays et type de séjour — à confirmer officiellement)",
    );
    expect(procedures.match(/createCountry\(\s*'[^']+-visiteur'/g)?.length ?? 0).toBeGreaterThanOrEqual(30);
    expect(procedures.match(/createCountry\(\s*'[^']+-travail'/g)?.length ?? 0).toBeGreaterThanOrEqual(40);
    expect(procedures.match(/createCountry\(\s*'[^']+-etudes'/g)?.length ?? 0).toBeGreaterThanOrEqual(20);
    // aucune difficulté « facile » restante sur travail/études
    expect(procedures).not.toMatch(/createCountry\(\s*'[^']+-travail'[\s\S]*?'facile'/);
    expect(procedures).not.toMatch(/createCountry\(\s*'[^']+-etudes'[\s\S]*?'facile'/);
  });

  it("France (visiteur + travail + études) : sources France-Visas à jour + date de vérif", () => {
    expect(procedures).toContain("'france-visiteur'");
    expect(procedures).toContain("Aucune procédure n’est « simple » par défaut");

    const franceVisiteurBlock = institutional.slice(
      institutional.indexOf('"procedureId": "france-visiteur"'),
      institutional.indexOf('"procedureId": "gabon-travail"'),
    );
    expect(franceVisiteurBlock).toContain("https://france-visas.gouv.fr/visa-de-court-sejour");
    expect(franceVisiteurBlock).toContain('"consultedOn": "2026-10-14"');
    expect(franceVisiteurBlock).not.toContain("sejour-touristique-de-plus-de-3-mois");

    const franceTravailBlock = institutional.slice(
      institutional.indexOf('"procedureId": "france-travail"'),
      institutional.indexOf('"procedureId": "france-visiteur"'),
    );
    expect(franceTravailBlock).toContain("https://france-visas.gouv.fr/activite-salariee");
    expect(franceTravailBlock).not.toContain("R49998");
    expect(franceTravailBlock).toContain('"consultedOn": "2026-10-14"');

    const franceEtudesBlock = institutional.slice(
      institutional.indexOf('"procedureId": "france-etudes"'),
      institutional.indexOf('"procedureId": "france-travail"'),
    );
    expect(franceEtudesBlock).toContain("https://france-visas.gouv.fr/etudiant");
    expect(franceEtudesBlock).toContain('"consultedOn": "2026-10-14"');
  });

  it("Canada travail/études et Allemagne travail/études : sources officielles reconsultées", () => {
    const canadaEtudes = institutional.slice(
      institutional.indexOf('"procedureId": "canada-etudes"'),
      institutional.indexOf('"procedureId": "canada-travail"'),
    );
    expect(canadaEtudes).toContain("permis-etudes");
    expect(canadaEtudes).toContain('"consultedOn": "2026-10-14"');
    const canadaTravail = institutional.slice(
      institutional.indexOf('"procedureId": "canada-travail"'),
      institutional.indexOf('"procedureId": "chypre-travail"'),
    );
    expect(canadaTravail).toContain("travailler-canada");
    expect(canadaTravail).toContain('"consultedOn": "2026-10-14"');
    expect(institutional).toContain('"procedureId": "allemagne-etudes"');
    expect(institutional).toContain('"procedureId": "allemagne-travail"');
    expect(institutional.match(/"consultedOn": "2026-10-14"/g)?.length ?? 0).toBeGreaterThanOrEqual(6);
  });

  it("affiche le lien exact, la date de vérification et un avertissement sur les documents", () => {
    expect(countryDetail).toContain('data-testid="procedure-official-source-link"');
    expect(countryDetail).toContain('data-testid="procedure-official-source-url"');
    expect(countryDetail).toContain("Source exacte : {institutionalSource.officialUrl}");
    expect(countryDetail).toContain('data-testid="procedure-source-verified-at"');
    expect(countryDetail).toContain('data-testid="procedure-documents-context-note"');
    expect(countryDetail).toContain("Liste indicative");
    expect(institutional).toContain("type de séjour, de la nationalité et de la situation du demandeur");
  });

  it("évaluation gratuite : formulaire court, compte candidat gratuit annoncé", () => {
    expect(form).toContain('data-testid="evaluation-guest-start"');
    expect(form).toContain("Aucun compte nécessaire pour envoyer.");
    expect(form).not.toContain("evaluation-account-gate");
    expect(form).not.toContain("Créez un compte ou connectez-vous avant de soumettre");
    expect(form).toContain('data-testid="evaluation-create-account-after-submit"');
    expect(home).toContain("sans compte obligatoire");
    expect(aureol).toContain("formulaire court gratuit");
    expect(aureol).toContain("compte candidat gratuit");
  });

  it("formules tarifaires : conditions écrites (éligibilité, remboursement, arrêt, exclusivité visa)", () => {
    // Cartes de formules retirées de l'accueil (accueil raccourci) : les conditions écrites sont sur la page Tarifs.
    const tarifs = read("client/src/pages/Tarifs.tsx");
    expect(tarifs).toContain("Devis écrit avant engagement");
    expect(tarifs).toContain("Annulation et remboursement");
    expect(tarifs).toContain("Le protocole signé avant paiement précise votre cas");
    expect(tarifs).toContain('href="/conditions-utilisation#annulation"');
    expect(tarifs).not.toMatch(/permis garanti/i);
    // Mention « Permis Garanti » retirée en attendant l'avis du juriste : aucune promesse de résultat.
    expect(home).not.toMatch(/permis garanti/i);
    expect(home).toContain('href="/tarifs"');
  });

  it("moteur vols : recherche publique + demande réservation + alerte agence", () => {
    expect(flightsPage).toContain("searchFlights");
    expect(flightsRouter).toContain("searchFlights: publicProcedure");
    expect(flightBooking).toContain("createRequest: publicProcedure");
    expect(flightBooking).toContain("notifyAdmins");
    expect(existsSync(resolve(root, "server/flightFaresAreReal.test.ts"))).toBe(true);
    expect(existsSync(resolve(root, "server/flightBookingReliability.test.ts"))).toBe(true);
  });

  it("marque publique vs dénomination juridique et coordonnées canoniques", () => {
    // Source unique : shared/legalIdentity.ts (la marque y est définie une seule fois).
    expect(company).toContain("export const BRAND_PUBLIC_NAME = LEGAL_IDENTITY.brandName");
    expect(readFileSync(resolve(root, "shared/legalIdentity.ts"), "utf8")).toContain('brandName: "3M TRAVEL AGENCY"');
    expect(company).toContain("legalName: LEGAL_IDENTITY.legalName");
    expect(readFileSync(resolve(root, "shared/legalIdentity.ts"), "utf8")).toContain('legalName: "3M GROUP SARL"');
    expect(company).toContain("+237 694 292 843");
    expect(company).toContain("+1 672 897 2999");
    expect(company).toContain("hello@3mtravelagency.com");
    expect(company).toContain("Biyem-Assi, Montée Chapelle Obili");
    expect(company).toContain("Lun–sam : 08 h 00 – 18 h 00");
  });
});
