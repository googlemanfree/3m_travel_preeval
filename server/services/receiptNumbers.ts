/**
 * Attribution des numéros de reçu séquentiels (REC-2026-0001…), sans migration : lignes de agency_settings.
 *  - « receipt_no_of:<reçu> » : le numéro du reçu (écrit une fois ; un réimpression reprend le même numéro) ;
 *  - « receipt_no:<année>:<n> » : revendication du numéro n (settingKey UNIQUE : deux reçus ne peuvent jamais avoir le même numéro) ;
 *  - « receipt_seq:<année> » : indice du dernier numéro attribué (aide seulement : la vérité est dans les revendications).
 * La ligne du reçu est posée AVANT la revendication d'un numéro : deux demandes simultanées pour le même reçu ne consomment qu'un numéro.
 */
import { and, eq, inArray, like, sql } from "drizzle-orm";
import { agencySettings } from "../../drizzle/schema";
import { formatReceiptNumber, receiptClaimKey, receiptHintKey, receiptMappingKey, receiptYear } from "../../shared/receiptNumber";
import type { getDb } from "../db";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

const isDuplicate = (error: unknown) => /ER_DUP_ENTRY|Duplicate entry|duplicate key/i.test(String((error as { cause?: { message?: string; code?: string }; message?: string })?.cause?.message ?? (error as { cause?: { code?: string } })?.cause?.code ?? (error as Error)?.message ?? ""));
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const MAX_ATTEMPTS = 500;

async function readValue(db: Db, key: string): Promise<string | null> {
  const [row] = await db.select({ value: agencySettings.settingValue }).from(agencySettings).where(eq(agencySettings.settingKey, key)).limit(1);
  return row ? row.value ?? "" : null;
}

/** Revendique le prochain numéro libre de l'année ; renvoie le numéro complet. */
async function claimNextNumber(db: Db, receiptKey: string, year: number): Promise<{ number: string; sequence: number }> {
  const hint = Number(await readValue(db, receiptHintKey(year))) || 0;
  for (let sequence = hint + 1; sequence <= hint + MAX_ATTEMPTS; sequence += 1) {
    try {
      await db.insert(agencySettings).values({ settingKey: receiptClaimKey(year, sequence), settingValue: receiptKey });
      return { number: formatReceiptNumber(year, sequence), sequence };
    } catch (error) {
      if (!isDuplicate(error)) throw error;
    }
  }
  throw new Error("Aucun numéro de reçu libre : réessayez dans un instant.");
}

async function bumpHint(db: Db, year: number, sequence: number): Promise<void> {
  const key = receiptHintKey(year);
  try {
    await db.insert(agencySettings).values({ settingKey: key, settingValue: String(sequence) });
  } catch (error) {
    if (!isDuplicate(error)) return;
    await db.update(agencySettings).set({ settingValue: String(sequence) }).where(and(eq(agencySettings.settingKey, key), sql`CAST(${agencySettings.settingValue} AS UNSIGNED) < ${sequence}`)).catch(() => undefined);
  }
}

/** Numéro d'un reçu déjà numéroté, sans en attribuer (lecture seule), ou null. */
export async function findReceiptNumber(db: Db, receiptKey: string): Promise<string | null> {
  const value = await readValue(db, receiptMappingKey(receiptKey));
  return value ? value : null;
}

/** Numéros de plusieurs reçus en une lecture (clé du reçu → numéro). Les reçus pas encore numérotés sont absents. */
export async function findReceiptNumbers(db: Db, receiptKeys: string[]): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  if (receiptKeys.length === 0) return result;
  const keys = receiptKeys.map(receiptMappingKey);
  for (let i = 0; i < keys.length; i += 200) {
    const rows = await db.select({ key: agencySettings.settingKey, value: agencySettings.settingValue }).from(agencySettings).where(inArray(agencySettings.settingKey, keys.slice(i, i + 200)));
    for (const row of rows) if (row.value) result.set(row.key.replace(/^receipt_no_of:/, ""), row.value);
  }
  return result;
}

/** Numéro du reçu : attribué à la première demande, identique ensuite (réimpression, renvoi). */
export async function assignReceiptNumber(db: Db, receiptKey: string, now = new Date()): Promise<string> {
  const mappingKey = receiptMappingKey(receiptKey);
  const existing = await readValue(db, mappingKey);
  if (existing) return existing;

  const year = receiptYear(now);
  let holder = existing === null;
  if (holder) {
    try {
      await db.insert(agencySettings).values({ settingKey: mappingKey, settingValue: "" });
    } catch (error) {
      if (!isDuplicate(error)) throw error;
      holder = false; // une autre demande attribue le numéro en ce moment
    }
  }
  if (!holder) {
    for (let wait = 0; wait < 12; wait += 1) {
      const value = await readValue(db, mappingKey);
      if (value) return value;
      await sleep(150);
    }
    // La demande qui devait numéroter a disparu (arrêt du serveur) : on reprend sa place.
  }

  const claimed = await claimNextNumber(db, receiptKey, year);
  const result = await db.update(agencySettings).set({ settingValue: claimed.number }).where(and(eq(agencySettings.settingKey, mappingKey), eq(agencySettings.settingValue, "")));
  const affected = Number((result as unknown as Array<{ affectedRows?: number }> | undefined)?.[0]?.affectedRows ?? 0);
  await bumpHint(db, year, claimed.sequence);
  if (affected === 1) return claimed.number;
  // Quelqu'un d'autre a écrit le numéro entre-temps : le sien fait foi (notre revendication reste, cas très rare).
  return (await readValue(db, mappingKey)) || claimed.number;
}

/** Numéros attribués dans une année (revendications) : sert aux contrôles et à la vérification « sans trou ». */
export async function listClaimedSequences(db: Db, year: number): Promise<number[]> {
  const rows = await db.select({ key: agencySettings.settingKey }).from(agencySettings).where(like(agencySettings.settingKey, `receipt_no:${year}:%`));
  return rows.map((row) => Number(row.key.split(":")[2])).filter((n) => Number.isFinite(n)).sort((a, b) => a - b);
}

/**
 * Retire le numéro d'un reçu annulé : le numéro reste attribué (jamais réutilisé) mais n'est plus lié au reçu,
 * pour qu'un nouveau paiement du même dossier reçoive un NOUVEAU numéro. Renvoie l'ancien numéro (ou null).
 */
export async function retireReceiptNumber(db: Db, receiptKey: string, now = new Date()): Promise<string | null> {
  const mappingKey = receiptMappingKey(receiptKey);
  const number = await readValue(db, mappingKey);
  if (!number) return null;
  await db.update(agencySettings).set({ settingKey: `${mappingKey}:retired:${now.getTime()}`.slice(0, 100) }).where(eq(agencySettings.settingKey, mappingKey));
  return number;
}
