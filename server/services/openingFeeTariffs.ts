import { eq } from "drizzle-orm";
import { agencySettings } from "../../drizzle/schema";
import { resolveOpeningFee, validateTariffs, type TariffEntry } from "../../shared/openingFeeTariff";
import type { getDb } from "../db";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

export const TARIFF_SETTING = "opening_fee_tariffs";
const CACHE_MS = 60_000;
let cache: { at: number; entries: TariffEntry[] } | null = null;

export async function readTariffs(db: Db, options: { fresh?: boolean } = {}): Promise<TariffEntry[]> {
  if (!options.fresh && cache && Date.now() - cache.at < CACHE_MS) return cache.entries;
  let entries: TariffEntry[] = [];
  try {
    const [row] = await db.select({ value: agencySettings.settingValue }).from(agencySettings).where(eq(agencySettings.settingKey, TARIFF_SETTING)).limit(1);
    const parsed = row?.value ? (JSON.parse(row.value) as TariffEntry[]) : [];
    entries = Array.isArray(parsed) ? parsed.filter((entry) => entry && typeof entry.amount === "number") : [];
  } catch {
    entries = [];
  }
  cache = { at: Date.now(), entries };
  return entries;
}

export async function saveTariffs(db: Db, entries: TariffEntry[]): Promise<void> {
  const error = validateTariffs(entries);
  if (error) throw new Error(error);
  const clean = entries.map((entry) => ({ country: entry.country?.trim() || null, kind: entry.kind ?? null, amount: Math.round(entry.amount) }));
  const value = JSON.stringify(clean);
  const [existing] = await db.select({ id: agencySettings.id }).from(agencySettings).where(eq(agencySettings.settingKey, TARIFF_SETTING)).limit(1);
  if (existing) await db.update(agencySettings).set({ settingValue: value }).where(eq(agencySettings.id, existing.id));
  else await db.insert(agencySettings).values({ settingKey: TARIFF_SETTING, settingValue: value });
  cache = { at: Date.now(), entries: clean };
}

/** Montant d'ouverture proposé pour un pays et une procédure : la grille de l'agence, sinon le montant par défaut historique. */
export async function openingFeeFor(db: Db, visaType: string | null | undefined, destination: string | null | undefined): Promise<number> {
  return resolveOpeningFee({ visaType, destination, tariffs: await readTariffs(db) }).amount;
}
