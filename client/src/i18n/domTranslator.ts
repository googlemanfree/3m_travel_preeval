/**
 * Traduction du texte visible français → anglais par dictionnaire, appliquée au document quand l'utilisateur choisit l'anglais.
 *
 * Pourquoi ce mécanisme : la plupart des pages du site sont rédigées en français sans appel à `t(fr, en)`. Plutôt que de réécrire des centaines
 * de composants, le texte réellement affiché est remplacé, nœud par nœud, par sa traduction quand elle existe dans le dictionnaire
 * (client/src/i18n/frToEn.json, généré par scripts/i18n). Une chaîne absente du dictionnaire reste telle quelle : le mécanisme ne
 * devine jamais une traduction. Les contenus saisis par des utilisateurs ne sont touchés que s'ils sont strictement identiques à une chaîne du site.
 *
 *  - fonctionne aussi sur le contenu qui arrive plus tard (routes chargées à la demande, données reçues) grâce à un MutationObserver ;
 *  - garde le texte d'origine de chaque nœud : repasser en français restitue le français ;
 *  - ne touche ni aux zones marquées `data-no-translate`, ni aux champs de saisie, scripts, styles, code.
 */
import { flightPhrase } from "./flightPhrases";

export type Dictionary = ReadonlyMap<string, string>;

const SKIP_TAGS = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEXTAREA", "INPUT", "CODE", "PRE", "SVG", "IFRAME"]);
const FORM_TAGS = new Set(["TEXTAREA", "INPUT"]);
const ATTRIBUTES = ["placeholder", "aria-label", "title", "alt", "aria-description", "data-tooltip"] as const;

const MONTHS_FR: Record<string, string> = { janvier: "January", février: "February", mars: "March", avril: "April", mai: "May", juin: "June", juillet: "July", août: "August", septembre: "September", octobre: "October", novembre: "November", décembre: "December" };
const DATE_FR = new RegExp(`\\b(\\d{1,2})(?:er)? (${Object.keys(MONTHS_FR).join("|")}) (\\d{4})\\b`, "gi");
/** Dates numériques « 14/10/2026 » (jour/mois/année) : mises en forme anglaise, comme les dates en toutes lettres. */
const DATE_NUM = /\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/g;
const MONTH_NAMES_EN = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** Espaces normalisés : même clé que celle produite à l'extraction du dictionnaire. */
export const normalizeKey = (text: string): string => text.replace(/\s+/g, " ").trim();

/** Dates en toutes lettres (« 27 octobre 2026 » → « October 27, 2026 »), y compris dans une phrase traduite. */
export function translateDates(text: string): string {
  return text.replace(DATE_FR, (_match, day: string, month: string, year: string) => `${MONTHS_FR[month.toLowerCase()]} ${Number(day)}, ${year}`);
}

/** Noms de pays du site (français → anglais), pour les phrases-modèles du type « Autres procédures pour {c} ». */
export const COUNTRIES_FR_EN: Record<string, string> = {
  "Afrique du Sud": "South Africa", Albanie: "Albania", Algérie: "Algeria", Allemagne: "Germany", "Arabie saoudite": "Saudi Arabia", Australie: "Australia", Autriche: "Austria",
  Bahreïn: "Bahrain", Belgique: "Belgium", Brésil: "Brazil", Bulgarie: "Bulgaria", Cambodge: "Cambodia", Cameroun: "Cameroon", Canada: "Canada", Chine: "China", Chypre: "Cyprus",
  "Corée du Sud": "South Korea", "Côte d’Ivoire": "Côte d’Ivoire", "Côte d'Ivoire": "Côte d’Ivoire", Croatie: "Croatia", Danemark: "Denmark", Djibouti: "Djibouti", Égypte: "Egypt",
  "Émirats arabes unis": "United Arab Emirates", Espagne: "Spain", Estonie: "Estonia", "États-Unis": "United States", Éthiopie: "Ethiopia", Finlande: "Finland", France: "France",
  Gabon: "Gabon", Ghana: "Ghana", Grèce: "Greece", Hongrie: "Hungary", Inde: "India", Indonésie: "Indonesia", Irlande: "Ireland", Islande: "Iceland", Israël: "Israel", Italie: "Italy",
  Japon: "Japan", Jordanie: "Jordan", Kenya: "Kenya", Koweït: "Kuwait", Lettonie: "Latvia", Liban: "Lebanon", Liechtenstein: "Liechtenstein", Lituanie: "Lithuania", Luxembourg: "Luxembourg", Madagascar: "Madagascar",
  Malaisie: "Malaysia", Malte: "Malta", Maroc: "Morocco", Maurice: "Mauritius", Mexique: "Mexico", Nigéria: "Nigeria", Norvège: "Norway", "Nouvelle-Zélande": "New Zealand", Oman: "Oman",
  Ouganda: "Uganda", "Pays-Bas": "Netherlands", Philippines: "Philippines", Pologne: "Poland", Portugal: "Portugal", Qatar: "Qatar", RDC: "DR Congo", Roumanie: "Romania",
  "Royaume-Uni": "United Kingdom", Russie: "Russia", Rwanda: "Rwanda", "Rép. Tchèque": "Czech Republic", Sénégal: "Senegal", Singapour: "Singapore", Slovaquie: "Slovakia", Slovénie: "Slovenia",
  "Émirats Arabes Unis": "United Arab Emirates", "Arabie Saoudite": "Saudi Arabia", "Tanzanie & Zanzibar": "Tanzania & Zanzibar",
  "Sri Lanka": "Sri Lanka", Suède: "Sweden", Suisse: "Switzerland", Tanzanie: "Tanzania", Tchad: "Chad", Thaïlande: "Thailand", Tunisie: "Tunisia", Turquie: "Türkiye", Ukraine: "Ukraine", "Viêt Nam": "Vietnam",
};
const COUNTRY_NAMES = Object.keys(COUNTRIES_FR_EN).sort((a, b) => b.length - a.length).map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
const COUNTRY_RE = new RegExp(`(?<![\\p{L}])(${COUNTRY_NAMES.join("|")})(?![\\p{L}])`, "gu");
const QUOTE_RE = /«\s*([^»]{1,60}?)\s*»/g;
const UNITS: Array<[RegExp, string]> = [[/\bjours?\b/gi, "days"], [/\bmois\b/gi, "months"], [/\bans?\b/gi, "years"], [/\bsemaines?\b/gi, "weeks"], [/\bheures?\b/gi, "hours"], [/\billimité(e)?s?\b/gi, "unlimited"]];
const translateQuoted = (value: string): string => UNITS.reduce((text, [pattern, english]) => text.replace(pattern, english), value);

/** Mention de source des listes de pièces (« Source officielle : <nom> (à confirmer avant dépôt). ») : le nom de la source reste tel quel. */
const SOURCE_CITATION_RE = /^Source officielle : (.+) \(à confirmer avant dépôt\)\.$/;
/** « Consulter : <titre de la page officielle> » : le titre est le nom propre d'une source officielle (laissé tel quel), seul le verbe est traduit. */
const CONSULT_RE = /^Consulter : (.+)$/;

const REVIEWED_CITATION_RE = /^Source officielle : (.+) \(relu par l['’]agence le (\d{2})\/(\d{2})\/(\d{4})\)\.$/;
const sourceCitation = (key: string): string | null => {
  const match = SOURCE_CITATION_RE.exec(key);
  if (match) return `Official source: ${match[1]} (to be confirmed before filing).`;
  const consult = CONSULT_RE.exec(key);
  if (consult) return `See: ${consult[1]}`;
  const reviewed = REVIEWED_CITATION_RE.exec(key);
  const month = reviewed ? MONTH_NAMES_EN[Number(reviewed[3]) - 1] : null;
  return reviewed && month ? `Official source: ${reviewed[1]} (reviewed by the agency on ${month} ${Number(reviewed[2])}, ${reviewed[4]}).` : null;
};

/**
 * Titres de guides générés (« Visa de travail pour la France - Accès au marché du travail européen ») : type de visa et pays traduits par règle,
 * accroche cherchée dans le dictionnaire. Null si le pays ou l'accroche est inconnu (jamais de traduction partielle).
 */
const GUIDE_TITLE_RE = /^Visa (de travail|d['’]études|visiteur) pour (?:le |la |l['’]|les )?(.+?) - (.+)$/;
const GUIDE_KIND_EN: Record<string, string> = { "de travail": "Work visa", "d'études": "Student visa", "d’études": "Student visa", visiteur: "Visitor visa" };
function guideTitle(title: string, dictionary: Dictionary): string | null {
  const direct = dictionary.get(normalizeKey(title));
  if (direct !== undefined) return direct;
  const match = GUIDE_TITLE_RE.exec(normalizeKey(title));
  if (!match) return null;
  const country = COUNTRIES_FR_EN[match[2]];
  const tagline = dictionary.get(normalizeKey(match[3]));
  if (!country || tagline === undefined) return null;
  return `${GUIDE_KIND_EN[match[1]]} for ${country} - ${tagline}`;
}

const GUIDE_SUMMARY_RE = /^Résumé opérationnel du guide « (.+?) » pour (.+?) \((travail|études|visiteur|famille|résidence|e-visa)\) : (\d+|plusieurs) étape\(s\) pays\/visa et (\d+|plusieurs) pièce\(s\) de référence\. Chaque étape doit être confirmée sur le portail institutionnel avant dépôt\.(?: (.+))?$/;
const GUIDE_SUMMARY_KIND_EN: Record<string, string> = { travail: "work", études: "study", visiteur: "visitor", famille: "family", résidence: "residence", "e-visa": "e-visa" };
function guideSummary(key: string, dictionary: Dictionary): string | null {
  const match = GUIDE_SUMMARY_RE.exec(key);
  if (!match) return null;
  const title = guideTitle(match[1], dictionary);
  const country = COUNTRIES_FR_EN[match[2]];
  if (title === null || !country) return null;
  const trailing = match[6] ? guideTitle(match[6], dictionary) : "";
  if (trailing === null) return null;
  const count = (value: string) => (value === "plusieurs" ? "several" : value);
  return `Operational summary of the guide “${title}” for ${country} (${GUIDE_SUMMARY_KIND_EN[match[3]]}): ${count(match[4])} country/visa step(s) and ${count(match[5])} reference document(s). Each step must be confirmed on the institutional portal before filing.${trailing ? ` ${trailing}` : ""}`;
}

/**
 * Prochaine action d'une étape officielle (shared/procedureMilestones, buildProcedureTrack) : « <étape> : à fournir dès que vous l’avez
 * (<jalon>, <jalon>…). ». Étape et jalons sont cherchés au dictionnaire ; un seul inconnu laisse toute la phrase en français.
 */
const PROCEDURE_NEXT_RE = /^(.+?) : (pièce à corriger|à fournir dès que vous l['’]avez|vérification en cours par votre conseiller) \((.+)\)\.$/;
const PROCEDURE_NEXT_ADVISOR_RE = /^(.+?) : votre conseiller vous indique les pièces à préparer\.$/;
const PROCEDURE_NEXT_EN: Record<string, string> = {
  "pièce à corriger": "document to correct",
  "à fournir dès que vous l’avez": "to provide as soon as you have it",
  "à fournir dès que vous l'avez": "to provide as soon as you have it",
  "vérification en cours par votre conseiller": "being checked by your adviser",
};
function procedureNextAction(key: string, dictionary: Dictionary): string | null {
  const advisor = PROCEDURE_NEXT_ADVISOR_RE.exec(key);
  if (advisor) {
    const step = dictionary.get(normalizeKey(advisor[1]));
    return step === undefined ? null : `${step}: your adviser tells you which documents to prepare.`;
  }
  const match = PROCEDURE_NEXT_RE.exec(key);
  if (!match) return null;
  const step = dictionary.get(normalizeKey(match[1]));
  if (step === undefined) return null;
  const ellipsis = match[3].endsWith("…");
  const labels: string[] = [];
  for (const label of (ellipsis ? match[3].slice(0, -1) : match[3]).split(", ")) {
    const english = dictionary.get(normalizeKey(label));
    if (english === undefined) return null;
    labels.push(english);
  }
  return `${step}: ${PROCEDURE_NEXT_EN[match[2]]} (${labels.join(", ")}${ellipsis ? "…" : ""}).`;
}

/**
 * Phrase composée de plusieurs phrases connues (explication + mention de source, par exemple) : traduite seulement si CHAQUE phrase l'est.
 * Jamais de traduction partielle : une phrase inconnue laisse toute la chaîne en français.
 */
const SENTENCE_SPLIT = new RegExp("(?<=[.!?])\\s+(?=[A-ZÀ-ÖØ-Ý«\"“])");
function bySentence(key: string, dictionary: Dictionary): string | null {
  const sentences = key.split(SENTENCE_SPLIT);
  if (sentences.length < 2) return null;
  const translated: string[] = [];
  for (const sentence of sentences) {
    const result = translateString(sentence, dictionary);
    if (result === null) return null;
    translated.push(result);
  }
  return translated.join(" ");
}

/**
 * Traduction d'une chaîne : dictionnaire d'abord ; sinon la chaîne est ramenée à un modèle (dates → {date}, valeurs entre « » → «{q}»,
 * noms de pays → {c}) cherché dans le dictionnaire, puis les valeurs sont remises en anglais. Null si rien ne change.
 */
export function translateString(text: string, dictionary: Dictionary): string | null {
  const key = normalizeKey(text);
  if (!key) return null;
  const direct = dictionary.get(key);
  if (direct !== undefined) return direct === key ? null : translateDates(direct);
  const flight = flightPhrase(key);
  if (flight !== null) return flight;
  const dates: string[] = []; const quotes: string[] = []; const countries: string[] = [];
  const template = key
    .replace(DATE_FR, (match) => { dates.push(translateDates(match)); return "{date}"; })
    .replace(DATE_NUM, (match, day: string, month: string, year: string) => { const name = MONTH_NAMES_EN[Number(month) - 1]; if (!name) return match; dates.push(`${name} ${Number(day)}, ${year}`); return "{date}"; })
    // Une valeur entre « » qui est elle-même une chaîne du dictionnaire (libellé d'étape, de pièce) est traduite par son entrée ; sinon, seules les unités le sont.
    .replace(QUOTE_RE, (_match, value: string) => { quotes.push(dictionary.get(normalizeKey(value)) ?? translateQuoted(value)); return "«{q}»"; })
    .replace(COUNTRY_RE, (match) => { countries.push(COUNTRIES_FR_EN[match] ?? match); return "{c}"; });
  if (template === key) return sourceCitation(key) ?? procedureNextAction(key, dictionary) ?? guideSummary(key, dictionary) ?? guideTitle(key, dictionary) ?? bySentence(key, dictionary);
  const hit = dictionary.get(template);
  if (hit === undefined) return sourceCitation(key) ?? procedureNextAction(key, dictionary) ?? guideSummary(key, dictionary) ?? guideTitle(key, dictionary) ?? bySentence(key, dictionary);
  const take = (list: string[]) => { let index = 0; return () => list[index++] ?? list[list.length - 1] ?? ""; };
  const nextDate = take(dates), nextQuote = take(quotes), nextCountry = take(countries);
  return hit.replace(/\{date\}/g, nextDate).replace(/\{q\}/g, nextQuote).replace(/\{c\}/g, nextCountry);
}

type TranslatorOptions = { dictionary: Dictionary; root?: Node; shouldSkip?: (element: Element) => boolean };

export function startDomTranslator(options: TranslatorOptions): () => void {
  const { dictionary } = options;
  const root: Node = options.root ?? document.body;
  /** Texte d'origine et texte traduit de chaque nœud : si React réécrit le nœud, la valeur courante devient la nouvelle source. */
  const textState = new WeakMap<Node, { original: string; translated: string }>();
  const attributeState = new WeakMap<Element, Map<string, { original: string; translated: string }>>();
  const touchedTexts = new Set<WeakRef<Text>>();
  const touchedElements = new Set<WeakRef<Element>>();
  let stopped = false;
  let pending = new Set<Node>();
  let scheduled = false;

  const skipped = (element: Element | null, forAttributes = false): boolean => {
    for (let node: Element | null = element; node; node = node.parentElement) {
      // les champs de saisie ne sont jamais touchés dans leur contenu, mais leur placeholder et leur étiquette le sont
      if (SKIP_TAGS.has(node.tagName.toUpperCase()) && !(forAttributes && FORM_TAGS.has(node.tagName.toUpperCase()))) return true;
      if (node.hasAttribute("data-no-translate") || node.getAttribute("contenteditable") === "true") return true;
      if (options.shouldSkip?.(node)) return true;
    }
    return false;
  };

  const translateTextNode = (node: Text) => {
    if (skipped(node.parentElement)) return;
    const current = node.nodeValue ?? "";
    const state = textState.get(node);
    const source = state && current === state.translated ? state.original : current;
    const result = translateString(source, dictionary);
    if (result === null) return;
    const leading = source.match(/^\s*/)?.[0] ?? "";
    const trailing = source.match(/\s*$/)?.[0] ?? "";
    const next = `${leading}${result}${trailing}`;
    if (next === current) return;
    textState.set(node, { original: source, translated: next });
    touchedTexts.add(new WeakRef(node));
    node.nodeValue = next;
  };

  const translateAttributes = (element: Element) => {
    if (skipped(element, true)) return;
    for (const name of ATTRIBUTES) {
      const value = element.getAttribute(name);
      if (!value) continue;
      const saved = attributeState.get(element)?.get(name);
      const source = saved && value === saved.translated ? saved.original : value;
      const result = translateString(source, dictionary);
      if (result === null || result === value) continue;
      if (!attributeState.has(element)) attributeState.set(element, new Map());
      attributeState.get(element)!.set(name, { original: source, translated: result });
      touchedElements.add(new WeakRef(element));
      element.setAttribute(name, result);
    }
  };

  const walk = (start: Node) => {
    if (start.nodeType === Node.TEXT_NODE) { translateTextNode(start as Text); return; }
    if (start.nodeType !== Node.ELEMENT_NODE && start.nodeType !== Node.DOCUMENT_FRAGMENT_NODE) return;
    if (start.nodeType === Node.ELEMENT_NODE) translateAttributes(start as Element);
    const walker = document.createTreeWalker(start, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    for (let node: Node | null = walker.nextNode(); node; node = walker.nextNode()) {
      if (node.nodeType === Node.TEXT_NODE) translateTextNode(node as Text);
      else translateAttributes(node as Element);
    }
  };

  const observerConfig: MutationObserverInit = { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: [...ATTRIBUTES] };
  const flush = () => {
    scheduled = false;
    if (stopped) return;
    const batch = pending;
    pending = new Set();
    // nos propres écritures ne doivent pas relancer l'observateur
    observer.disconnect();
    try { batch.forEach((node) => { if (node.isConnected) walk(node); }); } finally { if (!stopped) observer.observe(root, observerConfig); }
  };
  const schedule = () => {
    if (scheduled || stopped) return;
    scheduled = true;
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(flush); else setTimeout(flush, 16);
  };
  const observer = new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      if (mutation.type === "childList") mutation.addedNodes.forEach((node) => pending.add(node));
      else pending.add(mutation.target);
    }
    if (pending.size) schedule();
  });

  walk(root);
  observer.observe(root, observerConfig);

  return () => {
    stopped = true;
    observer.disconnect();
    touchedTexts.forEach((ref) => {
      const node = ref.deref();
      const state = node && textState.get(node);
      if (node && state && node.nodeValue === state.translated) node.nodeValue = state.original;
    });
    touchedElements.forEach((ref) => {
      const element = ref.deref();
      attributeState.get(element as Element)?.forEach((state, name) => { if (element && element.getAttribute(name) === state.translated) element.setAttribute(name, state.original); });
    });
  };
}
