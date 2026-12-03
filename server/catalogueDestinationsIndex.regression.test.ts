import { describe, expect, it } from "vitest";
import { ADMIN_CONSULAR_CATALOG } from "../client/src/lib/adminConsularCatalog";
import { evisasDatabaseComplete } from "../client/src/data/evisasDatabaseComplete";
import { PUBLIC_DESTINATION_DETAILS, normalizePublicDestinationSearchTerm as norm } from "../client/src/lib/publicDestinationCatalog";

/**
 * Le catalogue public est calculé au chargement de la page (accueil comprise). Il utilise des index au lieu de
 * parcourir les listes pour chaque fiche. Ce test refait le calcul à l'ancienne (premier élément qui correspond)
 * et exige exactement le même résultat pour chacune des fiches publiques.
 */
describe("catalogue public : les index donnent le même résultat que la recherche d'origine", () => {
  it("couvre toutes les fiches publiques", () => {
    expect(PUBLIC_DESTINATION_DETAILS.length).toBeGreaterThanOrEqual(107);
  });

  it("même entrée consulaire et même e-Visa que la recherche « premier qui correspond », pour chaque fiche", () => {
    for (const detail of PUBLIC_DESTINATION_DETAILS) {
      const procedure = detail.procedure;
      const key = norm(procedure.name);
      const consular = ADMIN_CONSULAR_CATALOG.find((entry) => norm(entry.countryName) === key || norm(entry.countryCode) === key);
      const evisa = evisasDatabaseComplete.find(
        (destination) => procedure.id === `${destination.id}-evisa` || norm(destination.country) === norm(procedure.name),
      );
      const expectedVerifiedAt = consular?.officialVerifiedAt ?? evisa?.officialVerifiedAt ?? "14 octobre 2026";
      expect(detail.consular.countryCode, procedure.id).toBe(consular?.countryCode ?? key);
      expect(detail.consular.officialPortalUrl, procedure.id).toBe(consular?.officialPortalUrl ?? evisa?.officialPortalUrl);
      expect(detail.consular.officialPortalLabel, procedure.id).toBe(consular?.officialPortalLabel ?? evisa?.officialPortalLabel);
      expect(detail.consular.officialVerifiedAt, procedure.id).toBe(expectedVerifiedAt);
      expect(detail.consular.verificationStatus, procedure.id).toBe(consular?.verificationStatus ?? (evisa?.officialPortalUrl ? "verifie" : "a_completer"));
    }
  });

  it("la normalisation mémorisée reste identique et stable", () => {
    expect(norm("Dubaï / EAU")).toBe("emirats-arabes-unis");
    expect(norm("  Côte d’Ivoire ")).toBe(norm("côte d’ivoire"));
    expect(norm("%C3%89gypte")).toBe("egypte");
    expect(norm("Égypte")).toBe(norm("Égypte"));
  });
});
