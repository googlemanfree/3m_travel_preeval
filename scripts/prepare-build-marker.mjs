import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { BuildMarkerError, commitFromPlatform, normalizeSha, resolveBuildCommit } from "./build-marker-resolve.mjs";
import { computeSourceHash } from "./source-hash.mjs";

const root = resolve(import.meta.dirname, "..");
const output = resolve(root, "client/public/build-commit.json");

function commitFromGit() {
  try {
    return execFileSync("git", ["rev-parse", "--short=8", "HEAD"], {
      cwd: root,
      stdio: ["ignore", "pipe", "ignore"],
      timeout: 5000,
    })
      .toString()
      .trim();
  } catch {
    return undefined;
  }
}

// WebDev construit parfois une copie sans .git et sans variable de commit.
// Le checkpoint peut alors fournir explicitement le SHA de la source dans ce
// petit manifeste, sans utiliser une variable persistante ou un identifiant de
// checkpoint comme faux commit. Git et les variables de plateforme restent
// prioritaires lorsqu'ils sont disponibles.
function commitFromManifest() {
  const manifest = resolve(root, "deployment-commit.txt");
  try {
    return existsSync(manifest) ? readFileSync(manifest, "utf8").trim() : undefined;
  } catch {
    return undefined;
  }
}

const strict = process.env.BUILD_STRICT_MARKER === "1";

let resolved;
try {
  const gitCommit = commitFromGit();
  const platformCommit = commitFromPlatform(process.env);
  // Le manifeste n'est consulté qu'en dernier recours : une variable de
  // plateforme fiable doit pouvoir primer sur lui sans être comparée à une
  // valeur de secours qui n'est pas utilisée.
  resolved = resolveBuildCommit({ env: process.env, gitCommit: gitCommit ?? (platformCommit ? undefined : commitFromManifest()), strict });
} catch (error) {
  if (error instanceof BuildMarkerError) {
    console.error(`[build-marker] ${error.message}`);
    process.exit(1);
  }
  throw error;
}

mkdirSync(dirname(output), { recursive: true });
writeFileSync(
  output,
  `${JSON.stringify({ commit: resolved.commit, generatedAt: new Date().toISOString(), sourceHash: computeSourceHash(root) }, null, 2)}\n`
);

// Relecture : le fichier écrit doit contenir exactement le commit résolu (ou « nogit » hors mode strict).
const written = JSON.parse(readFileSync(output, "utf8")).commit;
const matches = resolved.commit === "nogit" ? written === "nogit" : normalizeSha(written) === resolved.commit;
if (!matches) {
  console.error(`[build-marker] Le marqueur écrit (${written}) ne correspond pas au commit résolu (${resolved.commit}). Publication bloquée.`);
  process.exit(1);
}

if (resolved.ignored) {
  console.warn(`[build-marker] ${resolved.ignored.key}=${resolved.ignored.sha} ignorée : variable posée à la main, non vérifiable. Commit retenu : ${resolved.commit}. Supprimer cette variable n'est pas nécessaire.`);
}
console.log(`[build-marker] Commit préparé : ${resolved.commit} (source : ${resolved.source})`);
