import { timingSafeEqual } from "node:crypto";
import type { Express, Request, Response } from "express";
import { MIN_TEST_TOKEN_LENGTH, testInstanceEnabled } from "../services/testInstanceBootstrap";

/**
 * Porte d'entrée de l'instance de TEST : /api/test-instance/enter?key=<jeton> ouvre la session de l'administrateur de test
 * (le jeton est stocké par le navigateur, puis redirection vers /admin). Active seulement avec RUN_MIGRATIONS=1 et un jeton configuré ;
 * sur la production la route répond 404. Le jeton ne donne accès qu'à la base de test.
 */
const sameSecret = (a: string, b: string) => {
  const left = Buffer.from(a); const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
};

export function testInstanceEntryHandler(env: NodeJS.ProcessEnv = process.env) {
  return (req: Request, res: Response) => {
    const token = env.TEST_ADMIN_SESSION_TOKEN ?? "";
    const key = typeof req.query.key === "string" ? req.query.key : "";
    if (!testInstanceEnabled(env.RUN_MIGRATIONS) || token.length < MIN_TEST_TOKEN_LENGTH || !key || !sameSecret(key, token)) {
      res.status(404).type("text/plain").send("Not found");
      return;
    }
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.type("html").send(`<!doctype html><meta charset="utf-8"><title>Instance de test</title><p>Ouverture de l'administration de test…</p><script>
try { localStorage.setItem("adminSessionToken", ${JSON.stringify(token)}); localStorage.setItem("adminEmail", "admin-test@instance-de-test.invalid"); } catch (e) {}
location.replace("/admin");
</script>`);
  };
}

export function registerTestInstanceEntry(app: Express): void {
  app.get("/api/test-instance/enter", testInstanceEntryHandler());
}
