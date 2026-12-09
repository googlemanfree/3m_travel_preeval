import { jsxLocPlugin } from "@builder.io/vite-plugin-jsx-loc";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { defineConfig, type Plugin, type ViteDevServer } from "vite";
import { vitePluginManusRuntime } from "vite-plugin-manus-runtime";
import { manusRuntimeFileName, manusRuntimeLoaderScript } from "./server/manusRuntimeLoader";
import { commitFromEnv, injectBuildMarker, readCommitFromBuildMetadata, readCommitFromGitFiles, resolveBuildMarker } from "./server/publicBuildMarker";

// =============================================================================
// Manus Debug Collector - Vite Plugin
// Writes browser logs directly to files, trimmed when exceeding size limit
// =============================================================================

const PROJECT_ROOT = import.meta.dirname;
const LOG_DIR = path.join(PROJECT_ROOT, ".manus-logs");
const MAX_LOG_SIZE_BYTES = 1 * 1024 * 1024; // 1MB per log file
const TRIM_TARGET_BYTES = Math.floor(MAX_LOG_SIZE_BYTES * 0.6); // Trim to 60% to avoid constant re-trimming

type LogSource = "browserConsole" | "networkRequests" | "sessionReplay";

function ensureLogDir() {
  if (!fs.existsSync(LOG_DIR)) {
    fs.mkdirSync(LOG_DIR, { recursive: true });
  }
}

function trimLogFile(logPath: string, maxSize: number) {
  try {
    if (!fs.existsSync(logPath) || fs.statSync(logPath).size <= maxSize) {
      return;
    }

    const lines = fs.readFileSync(logPath, "utf-8").split("\n");
    const keptLines: string[] = [];
    let keptBytes = 0;

    // Keep newest lines (from end) that fit within 60% of maxSize
    const targetSize = TRIM_TARGET_BYTES;
    for (let i = lines.length - 1; i >= 0; i--) {
      const lineBytes = Buffer.byteLength(`${lines[i]}\n`, "utf-8");
      if (keptBytes + lineBytes > targetSize) break;
      keptLines.unshift(lines[i]);
      keptBytes += lineBytes;
    }

    fs.writeFileSync(logPath, keptLines.join("\n"), "utf-8");
  } catch {
    /* ignore trim errors */
  }
}

function writeToLogFile(source: LogSource, entries: unknown[]) {
  if (entries.length === 0) return;

  ensureLogDir();
  const logPath = path.join(LOG_DIR, `${source}.log`);

  // Format entries with timestamps
  const lines = entries.map((entry) => {
    const ts = new Date().toISOString();
    return `[${ts}] ${JSON.stringify(entry)}`;
  });

  // Append to log file
  fs.appendFileSync(logPath, `${lines.join("\n")}\n`, "utf-8");

  // Trim if exceeds max size
  trimLogFile(logPath, MAX_LOG_SIZE_BYTES);
}

/**
 * Vite plugin to collect browser debug logs
 * - POST /__manus__/logs: Browser sends logs, written directly to files
 * - Files: browserConsole.log, networkRequests.log, sessionReplay.log
 * - Auto-trimmed when exceeding 1MB (keeps newest entries)
 */
function vitePluginManusDebugCollector(): Plugin {
  return {
    name: "manus-debug-collector",

    transformIndexHtml(html) {
      if (process.env.NODE_ENV === "production") {
        return html;
      }
      return {
        html,
        tags: [
          {
            tag: "script",
            attrs: {
              src: "/__manus__/debug-collector.js",
              defer: true,
            },
            injectTo: "head",
          },
        ],
      };
    },

    configureServer(server: ViteDevServer) {
      // POST /__manus__/logs: Browser sends logs (written directly to files)
      server.middlewares.use("/__manus__/logs", (req, res, next) => {
        if (req.method !== "POST") {
          return next();
        }

        const handlePayload = (payload: any) => {
          // Write logs directly to files
          if (payload.consoleLogs?.length > 0) {
            writeToLogFile("browserConsole", payload.consoleLogs);
          }
          if (payload.networkRequests?.length > 0) {
            writeToLogFile("networkRequests", payload.networkRequests);
          }
          if (payload.sessionEvents?.length > 0) {
            writeToLogFile("sessionReplay", payload.sessionEvents);
          }

          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ success: true }));
        };

        const reqBody = (req as { body?: unknown }).body;
        if (reqBody && typeof reqBody === "object") {
          try {
            handlePayload(reqBody);
          } catch (e) {
            res.writeHead(400, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ success: false, error: String(e) }));
          }
          return;
        }

        let body = "";
        req.on("data", (chunk) => {
          body += chunk.toString();
        });

        req.on("end", () => {
          try {
            const payload = JSON.parse(body);
            handlePayload(payload);
          } catch (e) {
            res.writeHead(400, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ success: false, error: String(e) }));
          }
        });
      });
    },
  };
}

// Pose le commit compilé dans la balise 3m-build-marker de index.html : c'est le témoin qui
// permet de vérifier, sur n'importe quelle page en ligne, quel commit a réellement été publié.
// Sans git ni PUBLIC_BUILD_MARKER, la balise garde sa valeur d'origine.
function buildMarkerPlugin(): Plugin {
  let marker: string | undefined | null = null;
  // 1) l'exécutable git, 2) le dossier .git lu à la main, 3) une variable de la plateforme de déploiement.
  const readGitCommit = () => {
    try {
      return execFileSync("git", ["rev-parse", "--short=8", "HEAD"], { cwd: PROJECT_ROOT, stdio: ["ignore", "pipe", "ignore"], timeout: 5000 }).toString();
    } catch {
      return (
        commitFromEnv(process.env) ??
        readCommitFromGitFiles(PROJECT_ROOT, fs, path.join) ??
        readCommitFromBuildMetadata(PROJECT_ROOT, fs, path.join) ??
        ""
      );
    }
  };
  return {
    name: "3m-build-marker",
    transformIndexHtml(html) {
      if (marker === null) marker = resolveBuildMarker(process.env, readGitCommit);
      return marker ? injectBuildMarker(html, marker) : html;
    },
  };
}

function manusRuntimeOnDemandPlugin(): Plugin {
  const runtimePath = path.resolve(PROJECT_ROOT, "node_modules", "vite-plugin-manus-runtime", "runtime_dist", "manus-runtime.js");
  // Le serveur de production importe aussi cette configuration pour initialiser Vite.
  // Ne lis donc pas le runtime au chargement du module : le bundle serveur s'exécute
  // depuis dist/ et ne contient pas node_modules/vite-plugin-manus-runtime.
  let source: string | undefined;
  let fileName: string | undefined;
  const readRuntime = () => {
    if (!source) {
      source = fs.readFileSync(runtimePath, "utf8");
      fileName = manusRuntimeFileName(source);
    }
    return { source, fileName };
  };
  return {
    name: "3m-manus-runtime-on-demand",
    enforce: "post",
    apply: "build",
    generateBundle() {
      const runtime = readRuntime();
      this.emitFile({ type: "asset", fileName: runtime.fileName!, source: runtime.source! });
    },
    transformIndexHtml: () => [{ tag: "script", attrs: { id: "manus-runtime-loader" }, children: manusRuntimeLoaderScript(readRuntime().fileName!), injectTo: "body" }],
  };
}

// Les métadonnées de localisation JSX et le collecteur navigateur sont utiles au
// développement, mais augmentent fortement la mémoire de Rollup sans rien
// apporter au bundle publié. Les exclure en production évite de réutiliser un
// ancien artefact lorsque le build ne peut pas aboutir.
const isProductionBuild = process.env.NODE_ENV === "production";
const plugins = [
  react(),
  tailwindcss(),
  // Le runtime Manus (~370 Ko) ne sert que dans l'aperçu de la plateforme (page ouverte dans un cadre) : en production il est émis
  // comme fichier statique et chargé seulement dans un cadre ; en développement, le plugin d'origine reste en place.
  isProductionBuild ? manusRuntimeOnDemandPlugin() : vitePluginManusRuntime({ injectTo: "body" }),
  buildMarkerPlugin(),
  ...(!isProductionBuild ? [jsxLocPlugin(), vitePluginManusDebugCollector()] : []),
];

// Paquets du socle client, nécessaires au premier affichage de n'importe quelle page publique.
const CORE_VENDOR_PACKAGES = [
  "react",
  "react-dom",
  "scheduler",
  "wouter",
  "regexparam",
  "use-sync-external-store",
  "@radix-ui",
  "@floating-ui",
  "react-remove-scroll",
  "react-remove-scroll-bar",
  "react-style-singleton",
  "use-callback-ref",
  "use-sidecar",
  "aria-hidden",
  "get-nonce",
  "tslib",
  "sonner",
  "tailwind-merge",
  "clsx",
  "class-variance-authority",
];

export default defineConfig({
  plugins,
  // Vitest lit cette option depuis la configuration Vite ; le type Vite seul
  // ne la connaît pas, mais l’option est volontairement conservée ici.
  // @ts-expect-error -- propriété Vitest valide lors de l’exécution des tests
  test: {
    testTimeout: 10_000,
  },
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "client", "src"),
      "@shared": path.resolve(import.meta.dirname, "shared"),
      "@assets": path.resolve(import.meta.dirname, "attached_assets"),
    },
  },
  envDir: path.resolve(import.meta.dirname),
  root: path.resolve(import.meta.dirname, "client"),
  publicDir: path.resolve(import.meta.dirname, "client", "public"),
  build: {
    outDir: path.resolve(import.meta.dirname, "dist/public"),
    emptyOutDir: true,
    minify: "esbuild",
    rollupOptions: {
      maxParallelFileOps: 1,
      output: {
        manualChunks(id) {
          // Utilitaire de préchargement de Vite, requis par le point d'entrée : sans règle explicite, Rollup le rangeait
          // dans « pdf-vendor », et la page d'accueil téléchargeait alors 1,5 Mo de bibliothèque PDF au démarrage.
          if (id.includes("vite/preload-helper")) {
            return "vendor";
          }
          if (id.includes("node_modules")) {
            if (id.includes("@tensorflow") || id.includes("/tfjs/") || id.includes("blazeface")) {
              return "portrait-vendor";
            }
            // Bibliothèques PDF : laissées au découpage automatique. Un chunk manuel commun leur faisait imposer un import
            // (effet de bord) à CHAQUE page, soit ~450 Ko compressés téléchargés même sur l'accueil.
            if (id.includes("pdfjs-dist") || id.includes("react-pdf") || id.includes("jspdf") || id.includes("html2pdf") || id.includes("html2canvas")) {
              return undefined;
            }
            if (id.includes("recharts")) {
              return "recharts-vendor";
            }
            if (id.includes("framer-motion") || id.includes("/motion-dom/") || id.includes("/motion-utils/")) {
              return "motion-vendor";
            }
            if (id.includes("@tanstack") || id.includes("@trpc") || id.includes("superjson")) {
              return "data-vendor";
            }
            if (id.includes("react-hook-form") || id.includes("@hookform") || id.includes("/zod/")) {
              return "forms-vendor";
            }
            if (id.includes("lucide-react")) {
              return "icons-vendor";
            }
            // Socle React/UI utilisé dès l'accueil : un chunk stable et bien mis en cache.
            if (CORE_VENDOR_PACKAGES.some((pkg) => id.includes(`/node_modules/${pkg}/`))) {
              return "vendor";
            }
            // Tout le reste (canvg, pako, qrcode, lodash, d3, core-js, recadrage d'image…) n'est utilisé que par des
            // pages chargées à la demande : laissé au découpage automatique, il n'est plus téléchargé sur l'accueil.
            // Avant, ce « return "vendor" » général faisait télécharger ~1 Mo de bibliothèques à chaque première visite.
            return undefined;
          }
        },
      },
    },
    chunkSizeWarningLimit: 1000,
    assetsInlineLimit: 4096,
    reportCompressedSize: false,
  },
  server: {
    host: "0.0.0.0",
    allowedHosts: [
      ".manuspre.computer",
      ".manus.computer",
      ".manus-asia.computer",
      ".manuscomputer.ai",
      ".manusvm.computer",
      "localhost",
      "127.0.0.1",
      "3000-i49bdmlqi41qd5g2vwvj6-e9a4173d.us2.manus.computer",
      "3000-iw2chmo7w098mi2i1popm-cb23c630.us2.manus.computer",
    ],
    fs: {
      strict: true,
      deny: ["**/.*"],
    },
  },
});
