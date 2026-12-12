/**
 * Résultat réel de l’envoi par e-mail de l’exemplaire signé du Protocole N°01.
 *
 * L’espace client affichait « vous a été envoyé par e-mail » même quand l’envoi avait échoué.
 * On garde donc la trace de l’envoi (agency_settings, sans migration) et la carte s’y fie :
 * true = parti, false = échec, null = inconnu (signatures antérieures) → aucune promesse d’e-mail.
 */

import { eq, inArray } from "drizzle-orm";
import { agencySettings } from "../../drizzle/schema";
import type { getDb } from "../db";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

export type AgreementSource = "online" | "agency";

export const AGREEMENT_SIGNED_EMAIL_KEY_PREFIX = "agreement_signed_email:";

export function agreementSignedEmailKey(source: AgreementSource, id: number): string {
  return `${AGREEMENT_SIGNED_EMAIL_KEY_PREFIX}${source}:${id}`;
}

export function parseAgreementSignedEmailStatus(raw: string | null | undefined): boolean | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { sent?: unknown };
    return typeof parsed?.sent === "boolean" ? parsed.sent : null;
  } catch {
    return null;
  }
}

export async function saveAgreementSignedEmailStatus(
  db: Db,
  source: AgreementSource,
  id: number,
  sent: boolean,
): Promise<void> {
  const key = agreementSignedEmailKey(source, id);
  const settingValue = JSON.stringify({ sent, at: new Date().toISOString() });
  const [existing] = await db.select({ id: agencySettings.id }).from(agencySettings).where(eq(agencySettings.settingKey, key)).limit(1);
  if (existing) {
    await db.update(agencySettings).set({ settingValue, updatedAt: new Date() }).where(eq(agencySettings.id, existing.id));
  } else {
    await db.insert(agencySettings).values({ settingKey: key, settingValue });
  }
}

/** Lit le statut d’envoi pour le dossier affiché (en ligne prioritaire, sinon agence). */
export async function loadAgreementSignedEmailStatus(
  db: Db,
  refs: Array<{ source: AgreementSource; id: number | null | undefined }>,
): Promise<boolean | null> {
  const keys = refs.filter((ref) => typeof ref.id === "number" && ref.id > 0).map((ref) => agreementSignedEmailKey(ref.source, ref.id as number));
  if (!keys.length) return null;
  const rows = await db
    .select({ settingKey: agencySettings.settingKey, settingValue: agencySettings.settingValue })
    .from(agencySettings)
    .where(inArray(agencySettings.settingKey, keys));
  for (const key of keys) {
    const row = rows.find((candidate) => candidate.settingKey === key);
    const status = parseAgreementSignedEmailStatus(row?.settingValue);
    if (status !== null) return status;
  }
  return null;
}
