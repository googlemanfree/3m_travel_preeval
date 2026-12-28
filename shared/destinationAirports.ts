/**
 * Aéroport international principal par pays de destination, pour préremplir une recherche de vol. Ce n'est qu'un point de départ
 * (le client peut changer d'aéroport sur la page des vols) ; un pays absent de la liste ne préremplit rien.
 * L'aéroport principal d'un pays est le premier de sa ligne dans shared/airportData.
 */
import { MAIN_AIRPORT_BY_COUNTRY, airportOfPlace, normalizeAirportText } from "./airports";

// Les noms les plus longs d'abord : « Guinée équatoriale » ne doit pas donner Conakry.
const COUNTRIES = Array.from(MAIN_AIRPORT_BY_COUNTRY.keys()).sort((left, right) => right.length - left.length);

export function airportForDestination(destination: string | null | undefined): { iata: string; city: string } | null {
  const text = normalizeAirportText(destination ?? "");
  if (!text) return null;
  // « Canada (Québec) », « Paris, France » : le pays connu cité dans le texte.
  const country = COUNTRIES.find((name) => ` ${text} `.includes(` ${name} `));
  const airport = country ? MAIN_AIRPORT_BY_COUNTRY.get(country) : airportOfPlace(text);
  return airport ? { iata: airport.iata, city: airport.city } : null;
}

/** Lien vers la page des vols, départ de Yaoundé, avec l'arrivée préremplie quand le pays est connu. */
export function flightsLinkForDestination(destination: string | null | undefined): string {
  const airport = airportForDestination(destination);
  return airport ? `/flights?origin=NSI&destination=${airport.iata}` : "/flights";
}
