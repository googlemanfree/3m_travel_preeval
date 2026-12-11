/**
 * Toutes les chaînes françaises que le formulaire d'évaluation dynamique peut afficher au candidat, pour TOUS les pays
 * (196), types de projet, visas ou programmes et domaines : titres et présentations de sections, étiquettes « Ajouté pour : »,
 * questions, aides, exemples de saisie, choix des listes, programmes, domaines et pièces à préparer.
 *
 * Sert à la traduction anglaise (dictionnaire client/src/i18n/frToEn.json) : un test vérifie que chaque chaîne a sa traduction,
 * et `npx tsx scripts/i18n/dynamic-form-missing.mts` liste celles qui manquent quand une question est ajoutée.
 * Les règles de l'administration (questions renommées ou ajoutées) ne sont pas incluses : elles sont saisies librement.
 * Aucun fichier client ne l'importe : il n'alourdit pas le site.
 */
import { WORLD_COUNTRY_ROWS } from "../worldCountries";
import { DOMAINS } from "./domains";
import { ALL_PROGRAMS, FAMILY_RULES, programsFor } from "./programs";
import { documentsHintIntro, resolveDynamicForm } from "./resolve";
import { PROJECT_KINDS, type DynamicSection } from "./types";

/**
 * Textes fixes des composants du formulaire (DynamicProjectChoice, DynamicFormSections), tels qu'ils arrivent à l'écran
 * (un nœud de texte chacun). Les autres textes fixes de ces composants étaient déjà au dictionnaire.
 */
export const DYNAMIC_FORM_UI_STRINGS = ["Travailler", "S’installer", "Visa ou programme", "Dans quel domaine ?", "Je choisirai plus tard", "Formulaire adapté à :", "Ajouté pour :"] as const;

/** Même découpe que l'affichage (DynamicFormSections) : « Pays : Canada » s'affiche « Ajouté pour : Canada ». */
export const displayedChip = (chip: string): string => chip.replace(/^[^:]+ : /, "");

const normalize = (text: string): string => text.replace(/\s+/g, " ").trim();

function addSection(section: DynamicSection, add: (text: string | undefined) => void): void {
  add(section.title);
  add(section.intro);
  if (section.chip) add(displayedChip(section.chip));
  for (const field of section.fields) {
    add(field.label);
    add(field.placeholder);
    add(field.help);
    for (const option of field.options ?? []) add(option.label);
  }
}

export function collectDynamicFormStrings(): string[] {
  const found = new Set<string>();
  const add = (text: string | undefined) => {
    const key = text ? normalize(text) : "";
    // Les valeurs sans lettre (« 2022 », « B1 ») ou déjà neutres n'ont pas besoin de traduction : le test les écarte s'ils sont identiques.
    if (key && /[A-Za-zÀ-ÿ]/.test(key)) found.add(key);
  };
  const countries: Array<string | null> = [null, ...WORLD_COUNTRY_ROWS.map(([, name]) => name)];

  for (const text of DYNAMIC_FORM_UI_STRINGS) add(text);
  add(documentsHintIntro(null));
  for (const program of ALL_PROGRAMS) { add(program.label); add(program.who); }
  for (const rules of Object.values(FAMILY_RULES)) add(rules.blurb);
  for (const domain of DOMAINS) { add(domain.label); add(domain.hint); for (const line of domain.documents) add(line); add(documentsHintIntro(domain.label)); }

  for (const kind of PROJECT_KINDS) {
    for (const program of programsFor(kind)) {
      const domainIds: Array<string | null> = FAMILY_RULES[program.family].domain ? [null, ...DOMAINS.map((domain) => domain.id)] : [null];
      for (const domainId of domainIds) {
        for (const country of countries) {
          const form = resolveDynamicForm({ country, projectType: kind, programId: program.id, domainId });
          if (form.countryName) add(form.countryName);
          for (const section of form.sections) addSection(section, add);
          for (const line of form.documents) add(line);
        }
      }
    }
  }
  return Array.from(found).sort((a, b) => a.localeCompare(b, "fr"));
}
