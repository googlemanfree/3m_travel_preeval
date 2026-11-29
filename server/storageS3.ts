/**
 * Stockage de fichiers compatible S3 (Cloudflare R2, AWS S3, bucket Railway…), en alternative à l'API « Forge » de Manus.
 * Actif seulement avec STORAGE_DRIVER=s3 : par défaut (Manus), rien ne change. Les adresses enregistrées en base (« /manus-storage/<clé> »)
 * restent valables : on change l'endroit où vivent les fichiers, pas la façon de les nommer.
 *
 * Variables : STORAGE_DRIVER=s3, S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY, S3_REGION (défaut « auto »),
 *             S3_ENDPOINT (pour tout fournisseur autre qu'AWS), S3_FORCE_PATH_STYLE=1 (selon le fournisseur).
 */

import { GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

export type StorageDriver = "forge" | "s3";
export const storageDriver = (env: NodeJS.ProcessEnv = process.env): StorageDriver => (env.STORAGE_DRIVER === "s3" ? "s3" : "forge");

export type S3Config = { bucket: string; region: string; endpoint?: string; accessKeyId: string; secretAccessKey: string; forcePathStyle: boolean };

export function s3Config(env: NodeJS.ProcessEnv = process.env): S3Config | null {
  const bucket = env.S3_BUCKET?.trim(); const accessKeyId = env.S3_ACCESS_KEY_ID?.trim(); const secretAccessKey = env.S3_SECRET_ACCESS_KEY?.trim();
  if (!bucket || !accessKeyId || !secretAccessKey) return null;
  return { bucket, region: env.S3_REGION?.trim() || "auto", endpoint: env.S3_ENDPOINT?.trim() || undefined, accessKeyId, secretAccessKey, forcePathStyle: env.S3_FORCE_PATH_STYLE === "1" };
}

/** Le stockage choisi est-il utilisable (clés Forge ou réglages S3 complets) ? */
export function storageConfigured(env: NodeJS.ProcessEnv = process.env, forge: { url?: string; key?: string } = { url: env.BUILT_IN_FORGE_API_URL, key: env.BUILT_IN_FORGE_API_KEY }): boolean {
  return storageDriver(env) === "s3" ? s3Config(env) !== null : Boolean(forge.url && forge.key);
}

let client: S3Client | null = null;
let clientOverride: Pick<S3Client, "send"> | null = null;
/** Pour les tests : remplace le client S3. */
export const __setS3ClientForTests = (fake: Pick<S3Client, "send"> | null) => { clientOverride = fake; client = null; };

function getClient(config: S3Config): S3Client {
  if (clientOverride) return clientOverride as S3Client;
  client ??= new S3Client({ region: config.region, endpoint: config.endpoint, forcePathStyle: config.forcePathStyle, credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey } });
  return client;
}

function requireConfig(): S3Config {
  const config = s3Config();
  if (!config) throw new Error("Storage config missing: STORAGE_DRIVER=s3 demande S3_BUCKET, S3_ACCESS_KEY_ID et S3_SECRET_ACCESS_KEY");
  return config;
}

export async function s3Put(key: string, data: Buffer | Uint8Array | string, contentType: string): Promise<void> {
  const config = requireConfig();
  await getClient(config).send(new PutObjectCommand({ Bucket: config.bucket, Key: key, Body: typeof data === "string" ? Buffer.from(data) : data, ContentType: contentType }));
}

/** Lien de lecture signé, valable 5 minutes. */
export async function s3SignedGetUrl(key: string, expiresIn = 300): Promise<string> {
  const config = requireConfig();
  return getSignedUrl(getClient(config), new GetObjectCommand({ Bucket: config.bucket, Key: key }), { expiresIn });
}

/** Le fichier existe-t-il ? (null : impossible de le savoir, ex. droits insuffisants) */
export async function s3Exists(key: string): Promise<boolean | null> {
  const config = requireConfig();
  try {
    await getClient(config).send(new HeadObjectCommand({ Bucket: config.bucket, Key: key }));
    return true;
  } catch (error) {
    const status = (error as { $metadata?: { httpStatusCode?: number } })?.$metadata?.httpStatusCode;
    const name = (error as { name?: string })?.name;
    if (status === 404 || name === "NotFound" || name === "NoSuchKey") return false;
    return null;
  }
}
