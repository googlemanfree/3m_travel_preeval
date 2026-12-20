// Inspecte la page affichée dans la WebView de l'application (Chrome DevTools Protocol via adb) :
// feuilles de style appliquées, contenu monté, erreurs JavaScript au rechargement.
// Usage : node cdp-inspect.mjs <pid> <dossier-sortie>
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";

const [pid, out = "smoke-out"] = process.argv.slice(2);
const sh = (...a) => execFileSync(a[0], a.slice(1), { encoding: "utf8" });
sh("adb", "forward", "tcp:9222", `localabstract:webview_devtools_remote_${pid}`);
const targets = await (await fetch("http://127.0.0.1:9222/json")).json();
const page = targets.find((t) => t.type === "page") ?? targets[0];
if (!page) throw new Error("Aucune page WebView trouvée");
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });

let id = 0;
const pending = new Map();
const events = [];
ws.onmessage = (m) => {
  const d = JSON.parse(m.data);
  if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); }
  else if (d.method) events.push(d);
};
const send = (method, params = {}) => new Promise((res) => { const n = ++id; pending.set(n, res); ws.send(JSON.stringify({ id: n, method, params })); });
const evaluate = async (expression) => {
  const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  return r.result?.result?.value ?? r.result;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

await send("Runtime.enable"); await send("Log.enable"); await send("Page.enable"); await send("Network.enable");
await send("Network.setCacheDisabled", { cacheDisabled: true });
await send("Page.reload", { ignoreCache: true });
await sleep(20000);

const etat = await evaluate(`(() => {
  const sheets = [...document.styleSheets].map((s) => { let n = -1; try { n = s.cssRules.length; } catch {} return { href: s.href, rules: n }; });
  const root = document.getElementById("root");
  const cs = getComputedStyle(document.body);
  return JSON.stringify({
    userAgent: navigator.userAgent, readyState: document.readyState, url: location.href, title: document.title,
    feuillesDeStyle: sheets, racineEnfants: root ? root.children.length : null, racineTailleHtml: root ? root.innerHTML.length : null,
    corps: { fond: cs.backgroundColor, police: cs.fontFamily.slice(0, 60), marge: cs.margin, largeurFenetre: innerWidth },
    supports: { couches: CSS.supports("selector(:is(a))"), nullishAssign: (() => { try { new Function("let a; a ??= 1"); return true; } catch { return false; } })(),
      colorMix: CSS.supports("color", "color-mix(in oklab, red, blue)"), oklch: CSS.supports("color", "oklch(0.5 0.1 200)") },
  });
})()`);
const erreurs = events.filter((e) =>
  e.method === "Runtime.exceptionThrown" || (e.method === "Runtime.consoleAPICalled" && ["error", "warning"].includes(e.params.type)) ||
  (e.method === "Log.entryAdded" && ["error", "warning"].includes(e.params.entry.level)) || e.method === "Network.loadingFailed")
  .map((e) => JSON.stringify(e.params).slice(0, 400));
const shot = await send("Page.captureScreenshot", { format: "png" });
writeFileSync(`${out}/ecran-cdp.png`, Buffer.from(shot.result.data, "base64"));
writeFileSync(`${out}/cdp.json`, JSON.stringify({ etat: JSON.parse(etat), erreurs }, null, 2));
console.log("=== État de la page ===\n" + etat + "\n=== Erreurs au rechargement (" + erreurs.length + ") ===\n" + erreurs.slice(0, 25).join("\n"));
ws.close();
