import { S3Client } from "@aws-sdk/client-s3";
import { afterEach, describe, expect, it, vi } from "vitest";
import { __setS3ClientForTests, s3Config, s3Exists, s3SignedGetUrl, storageConfigured, storageDriver } from "./storageS3";
import { storageGetSignedUrl, storagePut } from "./storage";

const S3_ENV = { STORAGE_DRIVER: "s3", S3_BUCKET: "documents-test", S3_ACCESS_KEY_ID: "AKIATESTKEY", S3_SECRET_ACCESS_KEY: "secret-test-value", S3_ENDPOINT: "http://localhost:9000", S3_REGION: "auto", S3_FORCE_PATH_STYLE: "1" };
const useEnv = (env: Record<string, string>) => { for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value); };
const clientWith = (send: (command: unknown) => unknown) => {
  const client = new S3Client({ region: "auto", endpoint: "http://localhost:9000", forcePathStyle: true, credentials: { accessKeyId: "AKIATESTKEY", secretAccessKey: "secret-test-value" } });
  (client as { send: unknown }).send = vi.fn(async (command: unknown) => send(command));
  return client;
};

afterEach(() => { vi.unstubAllEnvs(); __setS3ClientForTests(null); });

describe("stockage S3 (alternative à Forge, hors Manus)", () => {
  it("par défaut (Manus) rien ne change : pilote « forge »", () => {
    expect(storageDriver({})).toBe("forge");
    expect(storageDriver({ STORAGE_DRIVER: "autre" })).toBe("forge");
    expect(storageDriver({ STORAGE_DRIVER: "s3" })).toBe("s3");
  });

  it("n'est « configuré » que si les réglages du pilote choisi sont complets", () => {
    expect(storageConfigured({}, { url: "https://forge", key: "k" })).toBe(true);
    expect(storageConfigured({}, {})).toBe(false);
    expect(storageConfigured({ STORAGE_DRIVER: "s3" }, { url: "https://forge", key: "k" })).toBe(false);
    expect(storageConfigured(S3_ENV as never)).toBe(true);
    expect(s3Config({ ...S3_ENV, S3_SECRET_ACCESS_KEY: "" } as never)).toBeNull();
  });

  it("dépose le fichier dans le bucket avec la même adresse « /manus-storage/<clé> »", async () => {
    useEnv(S3_ENV);
    const sent: Array<{ input: Record<string, unknown> }> = [];
    __setS3ClientForTests(clientWith((command) => { sent.push(command as never); return {}; }));
    const result = await storagePut("cv/awa.pdf", Buffer.from("PDF"), "application/pdf");
    expect(result.key).toMatch(/^cv\/awa_[0-9a-f]{8}\.pdf$/);
    expect(result.url).toBe(`/manus-storage/${result.key}`);
    expect(sent).toHaveLength(1);
    expect(sent[0].input).toMatchObject({ Bucket: "documents-test", Key: result.key, ContentType: "application/pdf" });
  });

  it("fournit un lien de lecture signé et temporaire", async () => {
    useEnv(S3_ENV);
    __setS3ClientForTests(clientWith(() => ({})));
    const url = await storageGetSignedUrl("cv/awa.pdf");
    expect(url).toContain("localhost:9000");
    expect(url).toContain("documents-test/cv/awa.pdf");
    expect(url).toMatch(/X-Amz-Signature=/);
    expect(url).toMatch(/X-Amz-Expires=300/);
    expect(await s3SignedGetUrl("a.pdf", 60)).toMatch(/X-Amz-Expires=60/);
  });

  it("distingue un fichier absent (404) d'une panne (inconnu)", async () => {
    useEnv(S3_ENV);
    __setS3ClientForTests(clientWith(() => ({})));
    expect(await s3Exists("ok.pdf")).toBe(true);
    __setS3ClientForTests(clientWith(() => { throw Object.assign(new Error("NotFound"), { name: "NotFound", $metadata: { httpStatusCode: 404 } }); }));
    expect(await s3Exists("absent.pdf")).toBe(false);
    __setS3ClientForTests(clientWith(() => { throw Object.assign(new Error("Forbidden"), { name: "Forbidden", $metadata: { httpStatusCode: 403 } }); }));
    expect(await s3Exists("interdit.pdf")).toBeNull();
  });

  it("réglages incomplets : message d'erreur clair, rien n'est envoyé", async () => {
    useEnv({ STORAGE_DRIVER: "s3" });
    await expect(storagePut("a.pdf", "x")).rejects.toThrow(/S3_BUCKET/);
  });
});
