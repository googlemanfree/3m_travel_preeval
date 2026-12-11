import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { buildDossierClassification, compareCountryThenProcedure, countryKeyOf, isProcedureFilter, procedureKindOfVisa, visaLabelsOfKind } from "../shared/dossierClassification";
import { parseCandidateListUrl, serializeCandidateListUrl } from "../client/src/lib/adminCandidatePagination";

describe("classement des dossiers par pays et type de procédure", () => {
  it("lit le type de procédure dans le libellé libre", () => {
    expect(procedureKindOfVisa("Canada RP")).toBe("residence");
    expect(procedureKindOfVisa("Entrée Express")).toBe("residence");
    expect(procedureKindOfVisa("Permis de travail")).toBe("travail");
    expect(procedureKindOfVisa("Études")).toBe("etudes");
    expect(procedureKindOfVisa("Visa visiteur")).toBe("visiteur");
    expect(procedureKindOfVisa("Non spécifié")).toBe("autre");
    expect(procedureKindOfVisa("")).toBe("autre");
  });

  it("regroupe par pays (casse et accents ignorés) puis par procédure, pays les plus fournis d'abord", () => {
    const result = buildDossierClassification([
      { destination: "Canada", visa: "Canada RP", count: 3 },
      { destination: "canada", visa: "Permis de travail", count: 2 },
      { destination: "Québec", visa: "Études", count: 1 },
      { destination: "quebec", visa: "PEQ", count: 1 },
      { destination: "Non spécifiée", visa: "Non spécifié", count: 9 },
      { destination: "France", visa: "Visa visiteur", count: 0 },
    ]);
    expect(result.total).toBe(16);
    expect(result.countries.map((c) => c.label)).toEqual(["Canada", "Québec", "Non spécifiée"]);
    expect(result.countries[0]).toMatchObject({ total: 5, procedures: [{ kind: "residence", count: 3 }, { kind: "travail", count: 2 }] });
    expect(result.countries[1].procedures.map((p) => p.kind)).toEqual(["residence", "etudes"]);
    expect(result.procedureTotals.map((p) => [p.kind, p.count])).toEqual([["residence", 4], ["travail", 2], ["etudes", 1], ["autre", 9]]);
    expect(countryKeyOf("QUÉBEC")).toBe(result.countries[1].key);
  });

  it("traduit un type de procédure en liste de libellés pour le filtre en base", () => {
    expect(visaLabelsOfKind(["Canada RP", "Permis de travail", "entrée express", null, "Études"], "residence")).toEqual(["canada rp", "entrée express"]);
    expect(visaLabelsOfKind(["Études"], "visiteur")).toEqual([]);
  });

  it("trie par pays puis libellé sans tenir compte de la casse", () => {
    const rows = [{ destination: "france", visa: "b" }, { destination: "Canada", visa: "z" }, { destination: "canada", visa: "a" }];
    expect(rows.sort(compareCountryThenProcedure).map((r) => `${r.destination}/${r.visa}`)).toEqual(["canada/a", "Canada/z", "france/b"]);
  });

  it("garde le type de procédure et le tri par pays dans l'adresse (lien copié, vues favorites)", () => {
    const state = parseCandidateListUrl("?procedure=residence&sort=pays&destination=Canada");
    expect(state.procedureFilter).toBe("residence");
    expect(state.sortBy).toBe("pays");
    expect(serializeCandidateListUrl(state)).toContain("procedure=residence");
    expect(parseCandidateListUrl("?procedure=nimporte").procedureFilter).toBe("all");
    expect(isProcedureFilter("famille")).toBe(true);
  });

  it("branche le filtre, le panneau et les vues favorites", () => {
    const page = readFileSync("client/src/pages/CandidatesManager.tsx", "utf8");
    expect(page).toContain("Classer par pays et procédure");
    expect(page).toContain('data-testid="procedure-filter"');
    expect(page).toContain("withClassification: sortBy === \"pays\"");
    const views = readFileSync("server/routers/adminSavedViews.ts", "utf8");
    expect(views).toContain("procedureFilter: z.enum([\"all\", ...PROCEDURE_KINDS]).default(\"all\")");
    const query = readFileSync("server/services/candidateListQuery.ts", "utf8");
    expect(query).toContain("LOWER(${def.visa}) IN (${inList(filter.procedureVisas)})");
  });
});
