import express, { type Express } from "express";
import fs from "fs";
import { type Server } from "http";
import { nanoid } from "nanoid";
import path from "path";
import { createServer as createViteServer } from "vite";
import viteConfig from "../../vite.config";
import { composePublicPrerender } from "../publicPrerender";
import { canonicalRedirectFromHosts } from "../canonicalDomain";
import { STATIC_IMAGE_CACHE_CONTROL } from "./staticCache";
import { renderOgImageSvg } from "../seoAssets";
import { renderRobotsTxt, renderSitemapXml } from "../seoRoutes";
import { renderSecurityTxt } from "../securityTxt";
import { getPublicBuildMarker } from "../publicBuildMarker";
import { registerLegacyAliasRedirects } from "../legacyPublicRedirects";

function registerSeoAssetRoutes(app: Express) {
  app.get("/api/og", (req, res) => {
    const title = typeof req.query.title === "string" ? req.query.title : "3M TRAVEL AGENCY";
    const pagePath = typeof req.query.path === "string" ? req.query.path : "/";
    res.status(200).set({ "Content-Type": "image/svg+xml; charset=utf-8", "Cache-Control": "public, max-age=3600" }).send(renderOgImageSvg(title, pagePath));
  });
  app.get("/sitemap.xml", (_req, res) => {
    res.status(200).set({ "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=3600" }).send(renderSitemapXml());
  });
  app.get("/.well-known/security.txt", (_req, res) => {
    res.status(200).set({ "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=86400" }).send(renderSecurityTxt());
  });
  app.get("/robots.txt", (_req, res) => {
    res.status(200).set({ "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" }).send(renderRobotsTxt());
  });
}

function applyCanonicalDomainRedirect(app: Express) {
  app.use((req, res, next) => {
    // Selon le maillon proxy, l'hôte externe peut être fourni sous l'un de ces
    // en-têtes alors que req.hostname contient un nom interne de plateforme.
    const target = canonicalRedirectFromHosts([
      req.get("x-forwarded-host"),
      req.get("x-original-host"),
      req.get("x-host"),
      req.get("host"),
      req.hostname,
    ], req.originalUrl);
    if (!target) return next();
    // Le domaine .click est conservé uniquement comme filet de redirection
    // historique. Les robots doivent consolider leurs signaux sur le .com,
    // sans indexer une copie concurrente de chaque page.
    res.set({
      "Cache-Control": "public, max-age=3600",
      "Link": `<${target}>; rel=\"canonical\"`,
      "Vary": "Host, X-Forwarded-Host",
      "X-Robots-Tag": "noindex, nofollow, noarchive",
    });
    return res.redirect(301, target);
  });
}

function registerLegacyPublicRedirects(app: Express) {
  // Ancien point d’entrée présent dans l’index des moteurs : conserver le lien
  // mais consolider définitivement son autorité sur l’évaluation publique.
  app.get("/submit-review", (_req, res) => {
    res.set({ "Cache-Control": "public, max-age=3600" });
    return res.redirect(301, "/?source=legacy-submit-review#evaluation-multi");
  });
  app.get("/evaluation-primaire", (_req, res) => {
    res.set({ "Cache-Control": "public, max-age=3600" });
    return res.redirect(301, "/#evaluation-multi");
  });
  // Autres alias d’App.tsx (<Redirect>) : table dédiée, cibles vérifiées par test.
  registerLegacyAliasRedirects(app);
}
export async function setupVite(app: Express, server: Server) {
  applyCanonicalDomainRedirect(app);
  registerSeoAssetRoutes(app);
  registerLegacyPublicRedirects(app);
  const serverOptions = {
    middlewareMode: true,
    // Le proxy de prévisualisation ne relaie pas de WebSocket Vite fiable dans
    // ce mode middleware. Désactiver HMR évite les tentatives vers localhost:5173
    // et laisse l’actualisation de page normale sans bruit console.
    hmr: false,
    allowedHosts: true as const,
  };
  const vite = await createViteServer({
    ...viteConfig,
    configFile: false,
    server: serverOptions,
    appType: "custom",
  });
  // Les modules CSS Vite peuvent encore demander /@vite/client même si l’entrée
  // React a été nettoyée. Le proxy de prévisualisation ne transporte pas HMR :
  // fournir une API no-op compatible évite l’ouverture d’un WebSocket sans
  // désactiver la transformation des styles par Vite.
  app.use("/@vite/client", (_req, res) => {
    const shim = `
      export const createHotContext = () => ({
        data: {}, accept: () => {}, acceptExports: () => {}, dispose: () => {},
        prune: () => {}, decline: () => {}, invalidate: () => {}, on: () => {}, send: () => {}
      });
      export const injectQuery = (url) => url;
      export const updateStyle = (id, css) => {
        const selector = 'style[data-3m-vite-css="' + CSS.escape(id) + '"]';
        let style = document.querySelector(selector);
        if (!style) {
          style = document.createElement('style');
          style.dataset['3mViteCss'] = id;
          document.head.appendChild(style);
        }
        style.textContent = css;
      };
      export const removeStyle = (id) => {
        document.querySelector('style[data-3m-vite-css="' + CSS.escape(id) + '"]')?.remove();
      };
      export const waitForRequestsIdle = () => Promise.resolve();
    `;
    res.status(200).set({ "Content-Type": "application/javascript", "Cache-Control": "no-store" }).end(shim);
  });
  // En mode middleware, Vite injecte encore `import "/@vite/client"` dans
  // l’entrée React. Le proxy de prévisualisation ne relaie pas ce WebSocket :
  // servir cette unique entrée sans le client HMR évite l’erreur console tout
  // en laissant Vite transformer les autres modules normalement.
  app.use(async (req, res, next) => {
    if (req.path !== "/src/main.tsx") return next();
    try {
      const transformed = await vite.transformRequest("/src/main.tsx");
      if (!transformed?.code) return next();
      const code = transformed.code.replace(/import\s+["']\/@vite\/client(?:\?[^"']*)?["'];?\s*/g, "");
      res.status(200).set({ "Content-Type": "application/javascript" }).end(code);
    } catch (error) {
      next(error);
    }
  });
  app.use(vite.middlewares);
  app.use("*", async (req, res, next) => {
    const url = req.originalUrl;
    try {
      const clientTemplate = path.resolve(
        import.meta.dirname,
        "../..",
        "client",
        "index.html"
      );
      // always reload the index.html file from disk incase it changes
      let template = await fs.promises.readFile(clientTemplate, "utf-8");
      template = template.replace(
        `src="/src/main.tsx"`,
        `src="/src/main.tsx?v=${nanoid()}"`
      );
      // Le proxy de prévisualisation ne relaie pas le WebSocket HMR. Vite injecte
      // néanmoins son client dans index.html ; le retirer ici évite les erreurs
      // de connexion vers localhost:5173 tout en conservant l’actualisation via
      // rechargement de page.
      const transformedPage = (await vite.transformIndexHtml(url, template))
        .replace(/<script\b[^>]*\bsrc=["']\/@vite\/client(?:\?[^"']*)?["'][^>]*>\s*<\/script>/gi, "")
        .replace(/import\s+["']\/@vite\/client(?:\?[^"']*)?["'];?/gi, "");
      const rendered = composePublicPrerender(transformedPage, url);
      res.status(rendered.status).set({ "Content-Type": "text/html", "Cache-Control": "no-cache" }).end(rendered.html);
    } catch (e) {
      vite.ssrFixStacktrace(e as Error);
      next(e);
    }
  });
}
export function serveStatic(app: Express) {
  applyCanonicalDomainRedirect(app);
  registerSeoAssetRoutes(app);
  registerLegacyPublicRedirects(app);
  const distPath =
    process.env.NODE_ENV === "development"
      ? path.resolve(import.meta.dirname, "../..", "dist", "public")
      : path.resolve(import.meta.dirname, "public");
  if (!fs.existsSync(distPath)) {
    console.error(
      `Could not find the build directory: ${distPath}, make sure to build the client first`
    );
  }
  // Route explicite pour les plateformes qui appliquent leur propre fallback
  // avant le catch-all Express : la page d’état doit rester une page publique 200.
  const renderExplicitShell = async (req: express.Request, res: express.Response, next: express.NextFunction) => {
    try {
      const template = await fs.promises.readFile(path.resolve(distPath, "index.html"), "utf-8");
      const rendered = composePublicPrerender(template, req.originalUrl);
      // Les pages publiques sont déterministes pour un build donné. Le navigateur revalide à chaque visite (ETag → 304,
      // quasi gratuit) : avec l'ancien cache de 5 minutes doublé d'une revalidation différée d'un jour, un visiteur voyait
      // l'ancienne version du site jusqu'à un jour après un déploiement. Un cache partagé de 60 s suffit à absorber les rafales.
      const cacheControl = rendered.noindex ? "private, no-store" : "public, max-age=0, s-maxage=60, must-revalidate";
      res.status(200).set({
        "Content-Type": "text/html",
        "Cache-Control": cacheControl,
        "X-3M-Build": getPublicBuildMarker(),
        "X-3M-Route-Source": "express-prerender",
      }).send(rendered.html);
    } catch (error) {
      next(error);
    }
  };
  // Les plateformes peuvent appliquer leur propre fallback avant le catch-all
  // Express. Les pages protégées doivent donc être servies explicitement avec
  // un shell 200/noindex, puis laisser AuthGuard gérer la session côté client.
  app.get("/etat-du-service", renderExplicitShell);
  app.get("/tourisme", renderExplicitShell);
  app.get("/assurance", renderExplicitShell);
  app.get("/traduction/order", renderExplicitShell);
  app.get("/hotels", renderExplicitShell);
  app.get("/visa-etudes", renderExplicitShell);
  app.get("/etudes", renderExplicitShell);
  app.get("/visa-travail", renderExplicitShell);
  app.get("/travail", renderExplicitShell);
  app.get("/mon-dossier", renderExplicitShell);
  app.get("/document-upload", renderExplicitShell);
  app.get("/mes-vols-favoris", renderExplicitShell);
  app.get("/flights", renderExplicitShell);
  app.use(express.static(distPath, {
    index: false,
    redirect: false,
    setHeaders: (res, filePath) => {
      if (path.basename(filePath) === "build-commit.json") {
        res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
        res.setHeader("Pragma", "no-cache");
        res.setHeader("Expires", "0");
        return;
      }
      // Application Android à télécharger : toujours enregistrée comme fichier, jamais indexée, revalidée chaque minute (un nouvel APK remplace l'ancien sans attente).
      if (filePath.toLowerCase().endsWith(".apk")) {
        res.setHeader("Content-Type", "application/vnd.android.package-archive");
        res.setHeader("Content-Disposition", `attachment; filename="${path.basename(filePath)}"`);
        res.setHeader("Cache-Control", "public, max-age=60, must-revalidate");
        res.setHeader("X-Robots-Tag", "noindex");
        return;
      }
      // Les bundles Vite portent un hash de contenu et peuvent être conservés
      // longtemps par le navigateur et le CDN sans risque de version périmée.
      if (filePath.includes(`${path.sep}assets${path.sep}`)) {
        res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
        return;
      }
      // Photos, logos et polices sans empreinte dans le nom : conservés 7 jours, puis renouvelés discrètement en
      // arrière-plan. Avant, « max-age=0 » forçait une revalidation de chaque image à chaque page vue.
      if (/\.(jpe?g|png|webp|avif|gif|svg|ico|woff2?)$/i.test(filePath)) {
        res.setHeader("Cache-Control", STATIC_IMAGE_CACHE_CONTROL);
      }
    },
  }));
  app.use("*", async (req, res) => {
    try {
      const template = await fs.promises.readFile(path.resolve(distPath, "index.html"), "utf-8");
      const rendered = composePublicPrerender(template, req.originalUrl);
      const cacheControl = rendered.noindex ? "private, no-store" : "public, max-age=0, s-maxage=60, must-revalidate";
      res.status(rendered.status).set({ "Content-Type": "text/html", "Cache-Control": cacheControl, "X-3M-Build": getPublicBuildMarker(), "X-3M-Route-Source": "express-prerender" }).send(rendered.html);
    } catch (error) {
      console.error("[SEO prerender] Unable to render public shell", error);
      res.status(500).end("Erreur de rendu");
    }
  });
}
