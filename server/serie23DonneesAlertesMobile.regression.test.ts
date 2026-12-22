import { generateKeyPairSync, createVerify, verify as cryptoVerify } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { PUSH_MAX_DEVICES_PER_CANDIDATE, parsePushDevices, pushDevicesKey, removePushDevice, sanitizePushPayload, upsertPushDevice } from "../shared/pushNotifications";
import { buildApnsBody, buildApnsJwt, buildFcmAssertion, buildFcmMessage, parseServiceAccount, pushConfigured, sendPushToCandidate } from "./services/pushSender";
import { privacyDeletionEmailKey, publicDeletionGuard } from "./routers/candidatePrivacy";
import { safeNotificationPath } from "../client/src/lib/nativePush";
import { MOBILE_APP_STORE_URLS, mobileAppStoreUrl, storesForDevice } from "../shared/mobileApp";

const root = path.resolve(import.meta.dirname, "..");
const read = (p: string) => readFileSync(path.join(root, p), "utf8");
const token = (n: number) => `tok-${String(n).padStart(24, "0")}`;

describe("Série 23 : appareils et alertes de l'application mobile", () => {
  it("enregistre un appareil une seule fois, le plus récent d'abord, et plafonne la liste", () => {
    let devices = upsertPushDevice([], { token: token(1), platform: "android" }, new Date("2026-12-16T10:00:00Z"));
    devices = upsertPushDevice(devices, { token: token(2), platform: "ios", appVersion: "1.0" }, new Date("2026-12-16T11:00:00Z"));
    devices = upsertPushDevice(devices, { token: token(1), platform: "android" }, new Date("2026-12-16T12:00:00Z"));
    expect(devices.map((d) => d.token)).toEqual([token(1), token(2)]);
    expect(devices[0].registeredAt).toBe("2026-12-16T10:00:00.000Z");
    expect(devices[0].lastSeenAt).toBe("2026-12-16T12:00:00.000Z");
    for (let i = 10; i < 20; i += 1) devices = upsertPushDevice(devices, { token: token(i), platform: "ios" });
    expect(devices).toHaveLength(PUSH_MAX_DEVICES_PER_CANDIDATE);
    expect(removePushDevice(devices, devices[0].token)).toHaveLength(PUSH_MAX_DEVICES_PER_CANDIDATE - 1);
    expect(pushDevicesKey(42)).toBe("push_devices:42");
  });

  it("ignore les données illisibles ou incomplètes", () => {
    expect(parsePushDevices("pas du json")).toEqual([]);
    expect(parsePushDevices('{"a":1}')).toEqual([]);
    expect(parsePushDevices(JSON.stringify([{ token: "court", platform: "ios" }, { token: token(1), platform: "windows" }, { token: token(2), platform: "ios", registeredAt: "x", lastSeenAt: "y" }]))).toHaveLength(1);
    expect(parsePushDevices(null)).toEqual([]);
  });

  it("n'ouvre jamais une adresse externe au toucher d'une alerte", () => {
    expect(sanitizePushPayload({ title: "T", body: "B", path: "https://evil.example" }).path).toBe("/mon-espace");
    expect(sanitizePushPayload({ title: "T", body: "B", path: "//evil.example" }).path).toBe("/mon-espace");
    expect(sanitizePushPayload({ title: "T", body: "B", path: "/mon-espace?tab=documents" }).path).toBe("/mon-espace?tab=documents");
    expect(sanitizePushPayload({ title: "x".repeat(200), body: "y".repeat(500), path: "/" })).toMatchObject({ title: "x".repeat(60), body: "y".repeat(240) });
    expect(safeNotificationPath("/mon-espace")).toBe("/mon-espace");
    expect(safeNotificationPath("//evil.example")).toBeNull();
    expect(safeNotificationPath("javascript:alert(1)")).toBeNull();
    expect(safeNotificationPath(undefined)).toBeNull();
  });

  it("signe correctement les jetons FCM (RS256) et APNs (ES256)", () => {
    const rsa = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const account = { project_id: "p", client_email: "svc@p.iam.gserviceaccount.com", private_key: rsa.privateKey.export({ type: "pkcs8", format: "pem" }).toString() };
    const assertion = buildFcmAssertion(account, 1_800_000_000);
    const [h, c, s] = assertion.split(".");
    expect(JSON.parse(Buffer.from(c, "base64url").toString())).toMatchObject({ iss: account.client_email, aud: "https://oauth2.googleapis.com/token", exp: 1_800_003_600 });
    expect(createVerify("RSA-SHA256").update(`${h}.${c}`).verify(rsa.publicKey, Buffer.from(s, "base64url"))).toBe(true);

    const ec = generateKeyPairSync("ec", { namedCurve: "P-256" });
    const env = { APNS_KEY_P8: ec.privateKey.export({ type: "pkcs8", format: "pem" }).toString().replace(/\n/g, "\\n"), APNS_KEY_ID: "ABC123DEFG", APNS_TEAM_ID: "TEAM123456" };
    const jwt = buildApnsJwt(env, 1_800_000_000);
    const [ah, ac, as] = jwt.split(".");
    expect(JSON.parse(Buffer.from(ah, "base64url").toString())).toEqual({ alg: "ES256", kid: "ABC123DEFG" });
    expect(JSON.parse(Buffer.from(ac, "base64url").toString())).toEqual({ iss: "TEAM123456", iat: 1_800_000_000 });
    expect(Buffer.from(as, "base64url")).toHaveLength(64);
    expect(cryptoVerify("sha256", Buffer.from(`${ah}.${ac}`), { key: ec.publicKey, dsaEncoding: "ieee-p1363" }, Buffer.from(as, "base64url"))).toBe(true);
  });

  it("construit les messages Android et iOS avec le chemin à ouvrir", () => {
    const payload = { title: "Votre dossier avance", body: "Étape : Dépôt des pièces", path: "/mon-espace" };
    expect(buildFcmMessage("device-token-000000000000", payload).message).toMatchObject({ token: "device-token-000000000000", notification: { title: payload.title, body: payload.body }, data: { path: "/mon-espace" } });
    expect(buildApnsBody(payload)).toEqual({ aps: { alert: { title: payload.title, body: payload.body }, sound: "default" }, path: "/mon-espace" });
    expect(parseServiceAccount('{"project_id":"p"}')).toBeNull();
    expect(parseServiceAccount(undefined)).toBeNull();
  });

  it("ne fait rien, sans toucher à la base, tant que les clés ne sont pas configurées", async () => {
    expect(pushConfigured({})).toEqual({ android: false, ios: false });
    expect(pushConfigured({ FCM_SERVICE_ACCOUNT_JSON: "{}", APNS_KEY_P8: "k", APNS_KEY_ID: "i", APNS_TEAM_ID: "t" })).toEqual({ android: true, ios: true });
    const db = new Proxy({}, { get() { throw new Error("la base ne doit pas être lue"); } });
    await expect(sendPushToCandidate(db as never, 1, { title: "T", body: "B", path: "/" }, {})).resolves.toEqual({ sent: 0, removed: 0 });
  });
});

describe("Série 23 : suppression de compte sans connexion", () => {
  it("dérive une clé stable, insensible à la casse, sans adresse en clair et dans la limite de 100 caractères", () => {
    const a = privacyDeletionEmailKey("Marie.Dupont@Example.com");
    expect(a).toBe(privacyDeletionEmailKey(" marie.dupont@example.com "));
    expect(a.length).toBeLessThanOrEqual(100);
    expect(a).not.toContain("marie");
    expect(a.startsWith("privacy_deletion_request:email:")).toBe(true);
    expect(a).not.toBe(privacyDeletionEmailKey("autre@example.com"));
  });

  it("limite les demandes répétées pour une même adresse", () => {
    publicDeletionGuard.reset();
    const request = { headers: { "x-forwarded-for": "203.0.113.7" }, socket: { remoteAddress: "10.0.0.1" } };
    for (let i = 0; i < 3; i += 1) expect(() => publicDeletionGuard.assertAllowed(request, "a@example.com")).not.toThrow();
    expect(() => publicDeletionGuard.assertAllowed(request, "a@example.com")).toThrow(/Plusieurs demandes/);
    publicDeletionGuard.reset();
  });

  it("répond de la même façon que l'adresse corresponde ou non à un compte", () => {
    const router = read("server/routers/candidatePrivacy.ts");
    const procedure = router.slice(router.indexOf("requestDeletionPublic"), router.indexOf("// ─── Côté administration"));
    expect(procedure).toContain("publicDeletionGuard.assertAllowed(ctx.req, input.email)");
    expect(procedure.match(/return generic;/g)).toHaveLength(2);
    expect(procedure).not.toMatch(/NOT_FOUND|introuvable|aucun compte trouvé"\s*\}/);
    expect(procedure).toContain("notifyAdmins");
    expect(procedure).not.toMatch(/delete\(|\.delete\b/);
  });

  it("publie la page, son pré-rendu non indexé et les liens vers elle", () => {
    expect(read("client/src/App.tsx")).toContain('<Route path={"/supprimer-mon-compte"} component={SupprimerMonCompte} />');
    const prerender = read("server/publicPrerender.ts");
    expect(prerender).toMatch(/"\/supprimer-mon-compte": \{[^\n]*noindex: true/);
    expect(read("client/src/pages/PolitiqueConfidentialite.tsx")).toContain('href="/supprimer-mon-compte"');
    expect(read("client/src/pages/SupprimerMonCompte.tsx")).toContain("requestDeletionPublic");
  });

  it("garde la liste d'administration compatible avec les demandes sans compte", () => {
    const ui = read("client/src/components/AdminPrivacyRequests.tsx");
    expect(ui).toContain("email: request.email");
    expect(ui).toContain("Page publique");
  });
});

describe("Série 23 : branchement de l'alerte dans le suivi de dossier", () => {
  it("envoie la notification poussée après les heures de silence, sans bloquer le reste", () => {
    const step = read("server/services/stepNotification.ts");
    const quiet = step.indexOf("if (inQuiet(");
    const push = step.indexOf("await sendPushToCandidate(");
    const gap = step.indexOf("const lastRaw");
    expect(quiet).toBeGreaterThan(0);
    expect(push).toBeGreaterThan(quiet);
    expect(gap).toBeGreaterThan(push);
    expect(read("server/routers.ts")).toContain("devicePush: devicePushRouter");
  });

  it("n'affiche la carte d'alertes que dans l'application et ne demande l'autorisation qu'après un appui", () => {
    const card = read("client/src/components/NativePushCard.tsx");
    expect(card).toContain("if (!nativePushAvailable() || state === \"unavailable\") return null;");
    expect(card).toContain("activate(false)");
    expect(card).toContain("activate(true)");
    expect(read("client/src/pages/EvaluationSpace.tsx")).toContain("<NativePushCard />");
    expect(read("client/src/main.tsx")).toContain("installNativePushRouting();");
  });
});

describe("Série 23 : téléchargement de l'application sur le site", () => {
  it("n'affiche aucun lien tant que les fiches des magasins n'existent pas", () => {
    expect(MOBILE_APP_STORE_URLS).toEqual({ ios: "", android: "" });
    expect(mobileAppStoreUrl("ios")).toBeNull();
    expect(mobileAppStoreUrl("android")).toBeNull();
  });

  it("n'accepte qu'une adresse https du bon magasin (pas de lien détourné ni de faute de frappe)", () => {
    const ok = { ios: "https://apps.apple.com/fr/app/3m-travel-agency/id1234567890", android: "https://play.google.com/store/apps/details?id=com.mtravelagency.app" };
    expect(mobileAppStoreUrl("ios", ok)).toBe(ok.ios);
    expect(mobileAppStoreUrl("android", ok)).toBe(ok.android);
    expect(mobileAppStoreUrl("android", { ...ok, android: "https://evil.example/store?id=com.mtravelagency.app" })).toBeNull();
    expect(mobileAppStoreUrl("ios", { ...ok, ios: "http://apps.apple.com/app/id1" })).toBeNull();
    expect(mobileAppStoreUrl("ios", { ...ok, ios: "javascript:alert(1)" })).toBeNull();
    expect(mobileAppStoreUrl("ios", { ...ok, ios: "https://apps.apple.com.evil.example/app" })).toBeNull();
    expect(mobileAppStoreUrl("ios", { ...ok, ios: "pas une adresse" })).toBeNull();
  });

  it("propose à chaque téléphone son propre magasin", () => {
    expect(storesForDevice("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)")).toEqual(["ios"]);
    expect(storesForDevice("Mozilla/5.0 (Linux; Android 15; Pixel 9)")).toEqual(["android"]);
    expect(storesForDevice("Mozilla/5.0 (Windows NT 10.0; Win64; x64)")).toEqual(["ios", "android"]);
  });

  it("place le bloc dans le pied de page et le masque dans l'application elle-même", () => {
    expect(read("client/src/components/Footer.tsx")).toContain("<AppDownloadBlock language={language} />");
    const block = read("client/src/components/AppDownloadBlock.tsx");
    expect(block).toContain("if (isNativeApp()) return null;");
    // Sans fiche magasin : ni bouton inactif ni libellé « bientôt », et le bloc disparaît s'il est vide.
    expect(block).toContain("if (!url) return [];");
    expect(block).toContain("if (items.length === 0) return null;");
    expect(block).not.toContain("soon");
  });
});

describe("Série 23 : contraste de la ligne légale de l'accueil anglais", () => {
  it("n'utilise plus le gris trop pâle sur le fond crème (4,48 pour 4,5 requis)", () => {
    const home = read("client/src/pages/EnHome.tsx");
    const line = home.split("\n").find((l) => l.includes("COMPANY_PROFILE.legalIdentifiers.registration")) ?? "";
    expect(line).toContain("text-slate-500");
    expect(line).not.toContain("text-slate-400");
  });
});
