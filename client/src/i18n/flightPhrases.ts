/**
 * Phrases à valeurs variables des pages de vols (horaires, escales, bagages, écarts de prix), que le dictionnaire ne peut pas contenir.
 * Chaque règle couvre la phrase ENTIÈRE : une valeur inconnue laisse la phrase en français, jamais de traduction partielle.
 */
const DAYS: Record<string, string> = { lun: "Mon", mar: "Tue", mer: "Wed", jeu: "Thu", ven: "Fri", sam: "Sat", dim: "Sun" };
const MONTHS: Record<string, string> = { "janv.": "Jan", "févr.": "Feb", mars: "Mar", "avr.": "Apr", avril: "Apr", mai: "May", juin: "Jun", "juil.": "Jul", août: "Aug", "sept.": "Sep", "oct.": "Oct", "nov.": "Nov", "déc.": "Dec" };
const DATE = `(?:${Object.keys(DAYS).join("|")})\\. \\d{1,2}(?:er)? (?:${Object.keys(MONTHS).map((month) => month.replace(".", "\\.")).join("|")})(?: \\d{4})?`;
const DATE_PARTS = new RegExp(`^(\\p{L}+)\\. (\\d{1,2})(?:er)? (\\S+)(?: (\\d{4}))?$`, "u");
const PRICE = "\\d[\\d\\s]* FCFA";
const TIME = "\\d{1,2}:\\d{2}";
const BAGS: Record<string, string> = { compris: "included", "en supplément": "at extra cost", "à confirmer": "to be confirmed" };

const shortDate = (value: string): string => value.replace(DATE_PARTS, (_all, day: string, number: string, month: string, year?: string) => `${DAYS[day]} ${number} ${MONTHS[month]}${year ? ` ${year}` : ""}`);
const bag = (value: string): string => BAGS[value] ?? value.replace("compris", "included");
const BAG = "(\\d+ compris|compris|en supplément|à confirmer)";
const stops = (count: string) => `${count} stop${Number(count) > 1 ? "s" : ""}`;
const passengers = (count: string) => `${count} passenger${Number(count) > 1 ? "s" : ""}`;

const RULES: Array<[RegExp, (...groups: string[]) => string]> = [
  [new RegExp(`^(${DATE})$`), (date) => shortDate(date)],
  [new RegExp(`^(${DATE}) · (${DATE})$`), (from, to) => `${shortDate(from)} · ${shortDate(to)}`],
  [new RegExp(`^(${DATE}) · (${TIME} → ${TIME})( \\(\\+1 jour\\))?$`), (date, times, next) => `${shortDate(date)} · ${times}${next ? " (+1 day)" : ""}`],
  [new RegExp(`^(${DATE}), vol (.+)$`), (date, flight) => `${shortDate(date)}, flight ${flight}`],
  [/^\+(\d+) jours?$/, (count) => `+${count} day${Number(count) > 1 ? "s" : ""}`],
  [/^(\d+) escales?( max)?$/, (count, max) => `${stops(count)}${max ?? ""}`],
  [/^(\d+) escales? · durée (\S+)$/, (count, duration) => `${stops(count)} · duration ${duration}`],
  [/^Vol direct · durée (\S+)$/, (duration) => `Direct flight · duration ${duration}`],
  [/^(\d+h\d{2}) d’attente à (.+?)(?: · (\d+h\d{2}) d’attente à (.+))?$/, (first, city, second, other) => `${first} layover in ${city}${second ? ` · ${second} layover in ${other}` : ""}`],
  [/^(\d+) compris$/, (count) => `${count} included`],
  [new RegExp(`^Bagage cabine : ${BAG} · Bagage en soute : ${BAG}$`), (cabin, hold) => `Cabin baggage: ${bag(cabin)} · Checked baggage: ${bag(hold)}`],
  [new RegExp(`^\\+ (${PRICE}) par rapport au total le plus bas$`), (price) => `+ ${price} compared with the lowest total`],
  [/^total( aller-retour)? pour (\d+) passagers?(, selon le retour choisi)?$/, (round, count, choice) => `${round ? "round-trip total" : "total"} for ${passengers(count)}${choice ? ", depending on the return chosen" : ""}`],
  [new RegExp(`^soit (${PRICE}) en moyenne par passager$`), (price) => `${price} per passenger on average`],
  [/^Voir (\d+) vols?$/, (count) => `Show ${count} flight${Number(count) > 1 ? "s" : ""}`],
  [/^Voir plus de vols \((\d+) autres?\)$/, (count) => `Show more flights (${count} more)`],
  [/^Tarifs relevés à (\S+) auprès de Google Flights$/, (time) => `Fares found at ${time} on Google Flights`],
  [new RegExp(`^Tarif relevé à votre demande : (${PRICE}) \\(([+-]) (${PRICE})\\)\\.$`), (price, sign, gap) => `Fare found when you asked: ${price} (${sign} ${gap}).`],
  [/^(\d+) adultes?(?:, (\d+) enfants?)?(?:, (\d+) bébés?)?$/, (adults, children, infants) => [`${adults} adult${Number(adults) > 1 ? "s" : ""}`, children && `${children} child${Number(children) > 1 ? "ren" : ""}`, infants && `${infants} infant${Number(infants) > 1 ? "s" : ""}`].filter(Boolean).join(", ")],
  [/^· Montant : (.+)$/, (amount) => `· Amount: ${amount}`],
  [/^(Retirer|Ajouter) : (Adultes|Enfants|Bébés)$/, (verb, who) => `${verb === "Retirer" ? "Remove" : "Add"}: ${{ Adultes: "adults", Enfants: "children", Bébés: "infants" }[who]}`],
];

/** Null quand aucune règle ne couvre toute la phrase. */
export function flightPhrase(key: string): string | null {
  for (const [pattern, write] of RULES) {
    const match = pattern.exec(key);
    if (match) return write(...match.slice(1));
  }
  return null;
}
