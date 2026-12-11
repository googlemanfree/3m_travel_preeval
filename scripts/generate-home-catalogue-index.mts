/**
 * Génère client/src/data/homeCatalogueIndex.generated.ts : l'index léger du catalogue lu par l'accueil
 * (compteurs, bandeau des procédures, liens de l'annuaire des pays) sans embarquer les fiches complètes
 * (~90 Ko de procédures, e-Visa, sources consulaires) dans le premier chargement.
 *
 * À relancer après toute modification du catalogue : `npx tsx scripts/generate-home-catalogue-index.mts`.
 * Le test server/homeCatalogueIndex.test.ts échoue si le fichier généré ne correspond plus au catalogue.
 */
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { buildHomeCatalogueIndex, renderHomeCatalogueIndex } from "../client/src/lib/homeCatalogueIndexSource";

const target = resolve(process.cwd(), "client/src/data/homeCatalogueIndex.generated.ts");
writeFileSync(target, renderHomeCatalogueIndex(buildHomeCatalogueIndex()));
console.log(`Écrit : ${target}`);
