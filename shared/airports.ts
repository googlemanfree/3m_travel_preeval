/**
 * Aéroports de la page des vols : lecture du référentiel (shared/airportData) et recherche tolérante, partagées par le navigateur
 * (suggestions instantanées, sans appel réseau) et le serveur (noms de villes, codes envoyés au fournisseur).
 */
import { AIRPORT_ROWS, CITY_CODES, COUNTRY_ALIASES, EXTRA_COUNTRY_NAMES, NEARBY_PLACES, POPULAR_AIRPORT_CODES } from "./airportData";
import { WORLD_COUNTRY_ROWS } from "./worldCountries";

export type Airport = {
  /** Code IATA de l'aéroport, ou code de ville (PAR, LON…) pour « tous les aéroports ». */
  iata: string;
  name: string;
  city: string;
  country: string;
  /** Code pays à deux lettres (ISO 3166-1, repris par l'IATA). */
  countryCode: string;
};

export type AirportSuggestion = Airport & {
  /** Entrée « tous les aéroports » d'une ville : les codes réellement cherchés. */
  airports?: readonly string[];
  /** Lieu demandé sans vol régulier : l'aéroport proposé est le plus pratique pour s'y rendre. */
  nearbyFor?: string;
};

const COUNTRY_NAMES: Record<string, string> = {
  ...Object.fromEntries(WORLD_COUNTRY_ROWS.map(([code, name]) => [code, name])),
  ...EXTRA_COUNTRY_NAMES,
};

// Lettres qui ne se décomposent pas en lettre + accent.
const PLAIN_LETTERS: Record<string, string> = { ø: "o", ł: "l", đ: "d", ı: "i", ß: "ss", æ: "ae", œ: "oe" };

/** Minuscules, sans accents, apostrophes ni ponctuation : « N'Djaména » et « ndjamena » se valent. */
export function normalizeAirportText(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[øłđıßæœ]/g, (letter) => PLAIN_LETTERS[letter])
    .replace(/['’‘`´]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

type IndexedAirport = {
  airport: Airport;
  city: string;
  aliases: string[];
  country: string;
  countryAliases: string[];
  words: string[];
};

const splitList = (value: string | undefined): string[] => (value ? value.split(",").map(normalizeAirportText) : []);

const INDEX: IndexedAirport[] = AIRPORT_ROWS.flatMap(([countryCode, entries]) => {
  const country = COUNTRY_NAMES[countryCode] ?? countryCode;
  const countryAliases = splitList(COUNTRY_ALIASES[countryCode]);
  return entries.split("|").map((entry) => {
    const [label, aliasList] = entry.slice(4).split("~");
    const [city, name] = label.split("=");
    const airport: Airport = { iata: entry.slice(0, 3), name: name ?? `Aéroport de ${city}`, city, country, countryCode };
    const aliases = splitList(aliasList);
    const text = [city, name ?? "", ...aliases, country, ...countryAliases].map(normalizeAirportText).join(" ");
    return {
      airport,
      city: normalizeAirportText(city),
      aliases,
      country: normalizeAirportText(country),
      countryAliases,
      words: [...text.split(" "), airport.iata.toLowerCase(), countryCode.toLowerCase()].filter(Boolean),
    };
  });
});

/** Tous les aéroports, par code IATA. */
export const AIRPORTS: Readonly<Record<string, Airport>> = Object.fromEntries(INDEX.map(({ airport }) => [airport.iata, airport]));

/** Aéroport principal de chaque pays (le premier de sa ligne), par nom de pays normalisé, autres appellations comprises. */
export const MAIN_AIRPORT_BY_COUNTRY: ReadonlyMap<string, Airport> = new Map(
  AIRPORT_ROWS.flatMap(([countryCode, entries]) =>
    [normalizeAirportText(COUNTRY_NAMES[countryCode] ?? countryCode), ...splitList(COUNTRY_ALIASES[countryCode])].map((name) => [name, AIRPORTS[entries.slice(0, 3)]] as const)),
);

const CITY_CODE_BY_AIRPORT = new Map(Object.entries(CITY_CODES).flatMap(([code, airports]) => airports.map((iata) => [iata, code] as const)));

function cityEntry(code: string): AirportSuggestion {
  const airports = CITY_CODES[code];
  return { ...AIRPORTS[airports[0]], iata: code, name: `Tous les aéroports (${airports.join(", ")})`, airports };
}

/** Aéroport ou ville pour un code IATA (YAO, code de ville de Yaoundé, désigne Nsimalen) ; null si le code est inconnu. */
export function findAirport(code: string | null | undefined): AirportSuggestion | null {
  const iata = (code ?? "").trim().toUpperCase();
  if (iata === "YAO") return AIRPORTS.NSI;
  if (Object.hasOwn(AIRPORTS, iata)) return AIRPORTS[iata];
  return Object.hasOwn(CITY_CODES, iata) ? cityEntry(iata) : null;
}

/** « Kigali (KGL) » ; le code seul quand il n'est pas répertorié. */
export function airportLabel(code: string): string {
  const airport = findAirport(code);
  return airport ? `${airport.city} (${code})` : code;
}

/** Codes à envoyer au fournisseur : « PAR » devient « CDG,ORY,BVA » (une seule recherche), « YAO » devient « NSI ». */
export function providerAirportCodes(code: string): string {
  if (code === "YAO") return "NSI";
  return Object.hasOwn(CITY_CODES, code) ? CITY_CODES[code].join(",") : code;
}

/** Vrai si le départ et l'arrivée ont un aéroport en commun (Paris → Orly) : aucune recherche n'a de sens. */
export function sameDeparture(origin: string, destination: string): boolean {
  const departure = new Set(providerAirportCodes(origin).split(","));
  return providerAirportCodes(destination).split(",").some((code) => departure.has(code));
}

/** Une faute de frappe au plus : une lettre en trop, manquante, remplacée, ou deux lettres inversées. */
function isOneTypoAway(left: string, right: string): boolean {
  if (Math.abs(left.length - right.length) > 1) return false;
  let start = 0;
  while (start < left.length && left[start] === right[start]) start += 1;
  const a = left.slice(start);
  const b = right.slice(start);
  if (a.slice(1) === b.slice(1) || a.slice(1) === b || a === b.slice(1)) return true;
  return a.length > 1 && a[0] === b[1] && a[1] === b[0] && a.slice(2) === b.slice(2);
}

const wordStarts = (text: string, query: string) => ` ${text}`.includes(` ${query}`);

/** Rang d'un aéroport pour la saisie (0 = meilleur) ; null s'il ne correspond pas. */
function rank(item: IndexedAirport, query: string, compact: string): number | null {
  const names = [item.city, ...item.aliases];
  if (item.airport.iata.toLowerCase() === compact) return 0;
  if (names.some((name) => name === query || name.replace(/ /g, "") === compact)) return 1;
  if (item.country === query || item.countryAliases.includes(query) || item.country.replace(/ /g, "") === compact || item.airport.countryCode.toLowerCase() === query) return 2;
  if (item.city.startsWith(query)) return 3;
  if (item.aliases.some((alias) => alias.startsWith(query))) return 4;
  if (item.country.startsWith(query)) return 5;
  if (names.some((name) => wordStarts(name, query))) return 6;
  // « paris orly », « douala cameroun », « Paris (CDG) » : chaque mot saisi commence un mot de la ville, du pays, du nom ou du code.
  if (query.split(" ").every((token) => item.words.some((word) => word.startsWith(token)))) return 7;
  if (compact.length >= 3 && names.some((name) => name.replace(/ /g, "").includes(compact))) return 8;
  return null;
}

const nearbySuggestions = (matches: (place: string) => boolean): AirportSuggestion[] =>
  NEARBY_PLACES.filter(([place]) => matches(normalizeAirportText(place)))
    .flatMap(([place, codes]) => codes.map((code) => ({ ...AIRPORTS[code], nearbyFor: place })));

/** Départs et arrivées proposés avant toute saisie. */
export const popularAirports = (): AirportSuggestion[] => POPULAR_AIRPORT_CODES.map((code) => findAirport(code)!);

/**
 * Recherche par ville, pays, code IATA ou nom d'aéroport, sans tenir compte des accents ni de la casse. Une ville à plusieurs
 * aéroports commence par « tous les aéroports ». Un pays saisi en entier donne tous ses aéroports, le principal en premier.
 */
export function searchAirports(text: string, limit = 12): AirportSuggestion[] {
  const query = normalizeAirportText(text);
  if (query.length < 2) return [];
  const compact = query.replace(/ /g, "");
  if (compact === "yao") return [AIRPORTS.NSI];

  let ranked = INDEX.flatMap((item) => {
    const score = rank(item, query, compact);
    return score === null ? [] : [{ item, score }];
  });
  const nearbyExact = nearbySuggestions((place) => place === query);
  const nearby = query.length >= 3 ? nearbySuggestions((place) => place.startsWith(query)) : [];
  if (ranked.length === 0 && nearby.length === 0 && query.length >= 4) {
    ranked = INDEX.filter((item) => [item.city, item.country, ...item.aliases].some((name) => isOneTypoAway(name, query))).map((item) => ({ item, score: 9 }));
  }
  // Tri stable : à rang égal, l'ordre du référentiel (Cameroun, Afrique, Europe…) est conservé.
  ranked.sort((left, right) => left.score - right.score);

  const results: AirportSuggestion[] = [];
  const seen = new Set<string>();
  const push = (entry: AirportSuggestion) => {
    if (seen.has(entry.iata)) return;
    seen.add(entry.iata);
    results.push(entry);
  };
  nearbyExact.forEach(push);
  if (Object.hasOwn(CITY_CODES, compact.toUpperCase())) push(cityEntry(compact.toUpperCase()));
  for (const { item, score } of ranked) {
    // Un code précis (CDG) ou un nom d'aéroport (« paris orly ») désigne cet aéroport, pas toute la ville.
    const cityCode = score > 0 && score !== 7 ? CITY_CODE_BY_AIRPORT.get(item.airport.iata) : undefined;
    if (cityCode) push(cityEntry(cityCode));
    push(item.airport);
  }
  nearby.forEach(push);
  return results.slice(0, ranked.some(({ score }) => score === 2) ? 60 : limit);
}

/** Ville ou pays écrits en entier : le premier résultat ; sinon null. */
function exactPlaceCode(text: string): string | null {
  const compact = normalizeAirportText(text).replace(/ /g, "");
  const [first] = searchAirports(text);
  if (!first || first.nearbyFor) return null;
  const reference = INDEX.find(({ airport }) => airport.iata === (first.airports?.[0] ?? first.iata))!;
  const exact = [reference.city, ...reference.aliases, reference.country, ...reference.countryAliases].some((name) => name.replace(/ /g, "") === compact);
  return exact ? first.iata : null;
}

/**
 * Code désigné sans ambiguïté par une saisie, pour valider le champ sans clic : code IATA, ville ou pays écrits en entier, ou
 * seul résultat possible. Null sinon : une destination n'est jamais devinée (« mar » n'est pas Maracaibo, code MAR).
 */
export function resolveAirportText(text: string): string | null {
  const typed = text.trim();
  const direct = findAirport(typed.length === 3 ? typed : /\(([A-Za-z]{3})\)$/.exec(typed)?.[1]);
  if (direct) {
    const query = normalizeAirportText(typed);
    const ambiguous = typed.length === 3 && typed !== typed.toUpperCase() && INDEX.some((item) => item.airport.city !== direct.city && item.city.startsWith(query));
    return ambiguous ? null : direct.iata;
  }
  const exact = exactPlaceCode(typed);
  if (exact) return exact;
  const results = searchAirports(typed);
  return results.length === 1 && !results[0].nearbyFor && normalizeAirportText(typed).length >= 4 ? results[0].iata : null;
}

/** Aéroport d'une ville ou d'un pays écrits en entier (« Dubaï », « Guinée ») : jamais un code de ville, jamais une supposition. */
export function airportOfPlace(place: string): Airport | null {
  const code = exactPlaceCode(place);
  return code ? AIRPORTS[providerAirportCodes(code).split(",")[0]] : null;
}

/** Code lu dans une adresse web (« ?destination=kgl » ou « ?destination=Kigali ») ; `fallback` si rien n'est reconnu. */
export function airportCodeFromParam(value: string | null, fallback: string): string {
  if (!value) return fallback;
  // Un code de trois lettres inconnu du référentiel reste accepté : le fournisseur connaît tous les aéroports.
  return resolveAirportText(value) ?? (/^[A-Za-z]{3}$/.test(value.trim()) ? value.trim().toUpperCase() : fallback);
}
