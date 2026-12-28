import { afterEach, describe, expect, it, vi } from "vitest";
import { AIRPORT_ROWS, CITY_CODES, COUNTRY_ALIASES, EXTRA_COUNTRY_NAMES, NEARBY_PLACES, POPULAR_AIRPORT_CODES } from "../shared/airportData";
import { AIRPORTS, airportCodeFromParam, airportLabel, findAirport, providerAirportCodes, resolveAirportText, sameDeparture, searchAirports } from "../shared/airports";
import { WORLD_COUNTRY_ROWS } from "../shared/worldCountries";
import { ALL_FLIGHT_ROUTES } from "../client/src/data/flightDiscovery";
import { OFFER_ROUTES } from "./services/flightOffers";
import { flightsRouter } from "./routers/flights";

const codes = (query: string) => searchAirports(query).map((airport) => airport.iata);

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("référentiel des aéroports", () => {
  const entries = AIRPORT_ROWS.flatMap(([, airports]) => airports.split("|"));

  it("codes uniques et bien formés, chaque pays nommé une seule fois", () => {
    expect(entries.filter((entry) => !/^[A-Z]{3} \S/.test(entry))).toEqual([]);
    expect(Object.keys(AIRPORTS)).toHaveLength(entries.length);
    const countries = AIRPORT_ROWS.map(([code]) => code);
    expect(new Set(countries).size).toBe(countries.length);
    const named = new Set([...WORLD_COUNTRY_ROWS.map(([code]) => code), ...Object.keys(EXTRA_COUNTRY_NAMES)]);
    expect(countries.filter((code) => !named.has(code))).toEqual([]);
    expect(Object.keys(COUNTRY_ALIASES).filter((code) => !countries.includes(code))).toEqual([]);
  });

  it("codes de ville, lieux sans aéroport, villes demandées et parcours du site renvoient à des aéroports connus", () => {
    for (const [city, airports] of Object.entries(CITY_CODES)) {
      expect(AIRPORTS[city], `${city} ne doit pas être aussi un aéroport`).toBeUndefined();
      expect(airports.length).toBeGreaterThan(1);
      expect(airports.length).toBeLessThanOrEqual(10);
      expect(airports.every((code) => AIRPORTS[code])).toBe(true);
    }
    expect(NEARBY_PLACES.flatMap(([, list]) => list).every((code) => AIRPORTS[code])).toBe(true);
    expect(POPULAR_AIRPORT_CODES.every((code) => findAirport(code))).toBe(true);
    for (const route of [...ALL_FLIGHT_ROUTES, ...OFFER_ROUTES]) {
      expect(AIRPORTS[route.from.iata]?.city).toBe(route.from.city);
      expect(AIRPORTS[route.to.iata]?.city).toBe(route.to.city);
    }
  });
});

describe("recherche d'aéroport", () => {
  it("accents, casse, apostrophes, nom anglais et ancien code", () => {
    expect(codes("yaounde")[0]).toBe("NSI");
    expect(codes("NDJAMENA")[0]).toBe("NDJ");
    expect(codes("geneva")[0]).toBe("GVA");
    expect(codes("dkr")[0]).toBe("DSS");
    expect(codes("YAO")).toEqual(["NSI"]);
    for (const text of ["Côte d’Ivoire", "cote d'ivoire", "cote d ivoire", "cote divoire"]) expect(codes(text)[0]).toBe("ABJ");
  });

  it("un pays donne tous ses aéroports, le principal d'abord", () => {
    expect(codes("cameroun")).toEqual(["NSI", "DLA", "GOU", "MVR", "NGE"]);
    expect(codes("CM").slice(0, 5)).toEqual(["NSI", "DLA", "GOU", "MVR", "NGE"]);
    expect(codes("rdc")[0]).toBe("FIH");
    expect(codes("canada").length).toBeGreaterThan(12);
    expect(codes("slovaquie")[0]).toBe("BTS");
  });

  it("ville à plusieurs aéroports : « tous les aéroports » d'abord ; un nom ou un code précis donne le bon aéroport", () => {
    expect(codes("Paris").slice(0, 4)).toEqual(["PAR", "CDG", "ORY", "BVA"]);
    expect(codes("londres").slice(0, 2)).toEqual(["LON", "LHR"]);
    expect(codes("paris orly")).toEqual(["ORY"]);
    expect(codes("cdg")[0]).toBe("CDG");
  });

  it("ville sans vol régulier et faute de frappe : une proposition, annoncée comme telle", () => {
    expect(searchAirports("Bafoussam").map((airport) => [airport.iata, airport.nearbyFor])).toEqual([["DLA", "Bafoussam"], ["NSI", "Bafoussam"]]);
    expect(codes("lisbone")).toEqual(["LIS"]);
    expect(codes("zzzz")).toEqual([]);
    expect(codes("a")).toEqual([]);
  });

  it("validation sans clic : seulement ce qui est sans ambiguïté", () => {
    expect(resolveAirportText("cdg")).toBe("CDG");
    expect(resolveAirportText("kigali")).toBe("KGL");
    expect(resolveAirportText("Paris (CDG)")).toBe("CDG");
    // « mar » : Marrakech, Marseille… et non Maracaibo (code MAR), sauf code tapé en capitales.
    expect(resolveAirportText("mar")).toBeNull();
    expect(resolveAirportText("MAR")).toBe("MAR");
    expect(resolveAirportText("congo")).toBeNull();
    expect(resolveAirportText("bafoussam")).toBeNull();
  });

  it("libellés, adresses web et départ identique à l'arrivée", () => {
    expect(airportLabel("KGL")).toBe("Kigali (KGL)");
    expect(airportLabel("QQQ")).toBe("QQQ");
    expect(airportCodeFromParam("kgl", "CDG")).toBe("KGL");
    expect(airportCodeFromParam("Kigali", "CDG")).toBe("KGL");
    expect(airportCodeFromParam("QQQ", "CDG")).toBe("QQQ");
    expect(airportCodeFromParam("n'importe quoi", "CDG")).toBe("CDG");
    expect(airportCodeFromParam("constructor", "CDG")).toBe("CDG");
    expect(sameDeparture("PAR", "ORY")).toBe(true);
    expect(sameDeparture("YAO", "NSI")).toBe(true);
    expect(sameDeparture("NSI", "DLA")).toBe(false);
  });
});

describe("codes envoyés au fournisseur", () => {
  it("un code de ville devient la liste de ses aéroports, en un seul appel ; la ville affichée est celle de l'aéroport desservi", async () => {
    expect(providerAirportCodes("PAR")).toBe("CDG,ORY,BVA");
    expect(providerAirportCodes("YAO")).toBe("NSI");
    expect(providerAirportCodes("KGL")).toBe("KGL");

    vi.stubEnv("SEARCHAPI_KEY", "test");
    const flight = { price: 500, total_duration: 400, flights: [{ flight_number: "AF 775", airline: "Air France", departure_airport: { id: "NSI", name: "Nsimalen", date: "2027-03-01", time: "22:00" }, arrival_airport: { id: "CDG", name: "Paris CDG", date: "2027-03-02", time: "06:00" } }] };
    const fetchMock = vi.fn(async (_url: string) => new Response(JSON.stringify({ best_flights: [flight] })));
    vi.stubGlobal("fetch", fetchMock);
    const departureDate = new Date(Date.now() + 40 * 86_400_000).toISOString().slice(0, 10);
    const caller = flightsRouter.createCaller({} as never);
    const result = await caller.searchFlights({ tripType: "ONE_WAY", origin: "YAO", destination: "PAR", departureDate });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const params = new URL(String(fetchMock.mock.calls[0][0])).searchParams;
    expect([params.get("departure_id"), params.get("arrival_id")]).toEqual(["NSI", "CDG,ORY,BVA"]);
    expect(result.outbound[0]).toMatchObject({ originCity: "Yaoundé", destination: "CDG", destinationCity: "Paris" });
    await expect(caller.searchFlights({ tripType: "ONE_WAY", origin: "PAR", destination: "ORY", departureDate })).rejects.toThrow(/deux villes différentes/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
