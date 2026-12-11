/**
 * Liste les chaînes du formulaire d'évaluation dynamique (questions par pays, visa, domaine) encore absentes du dictionnaire anglais.
 *
 *   npx tsx scripts/i18n/dynamic-form-missing.mts            → affiche le nombre et les chaînes manquantes
 *   npx tsx scripts/i18n/dynamic-form-missing.mts out.json   → écrit aussi la liste (prête à devenir un lot NNN.fr.json)
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { translateString } from "../../client/src/i18n/domTranslator";
import { collectDynamicFormStrings } from "../../shared/dynamicForm/displayedStrings";

const dictionary = new Map(Object.entries(JSON.parse(readFileSync(resolve(import.meta.dirname, "../../client/src/i18n/frToEn.json"), "utf8")) as Record<string, string>));
const all = collectDynamicFormStrings();
const missing = all.filter((text) => !dictionary.has(text) && translateString(text, dictionary) === null);
console.log(`${all.length} chaînes affichables, ${missing.length} sans traduction.`);
if (process.argv[2]) writeFileSync(process.argv[2], `${JSON.stringify(missing, null, 2)}\n`);
else for (const text of missing) console.log(`- ${text}`);
