/**
 * Envoi WhatsApp au changement d'étape d'un dossier, après les règles de shared/stageWhatsAppPolicy.ts
 * (préférences du candidat, heures de silence, Twilio optionnel, pas de doublon sous 24 h).
 * Chaque décision (envoyé, échec, ignoré + motif) est gardée dans dossier_stage_whatsapp, table additive créée au premier usage.
 * Ne fait jamais échouer le changement d'étape.
 */
import { sql } from "drizzle-orm";
import type { getDb } from "../db";
import { toE164WhatsApp } from "../../shared/whatsappPhone";
import { decideStageWhatsApp, type StageWhatsAppSkipReason } from "../../shared/stageWhatsAppPolicy";
import { isWhatsAppConfigured, sendWhatsAppMessage } from "../whatsappService";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

export const DOSSIER_STAGE_WHATSAPP_DDL = `CREATE TABLE IF NOT EXISTS dossier_stage_whatsapp (
  id INT AUTO_INCREMENT PRIMARY KEY,
  dossierRef VARCHAR(64) NOT NULL,
  stage VARCHAR(64) NOT NULL,
  outcome VARCHAR(16) NOT NULL,
  reason VARCHAR(40) NULL,
  messageId VARCHAR(80) NULL,
  triggeredBy VARCHAR(320) NULL,
  createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_dsw_ref_stage (dossierRef, stage, createdAt)
)`;

let ensured = false;
async function ensureTable(db: Db) {
  if (ensured) return;
  await db.execute(sql.raw(DOSSIER_STAGE_WHATSAPP_DDL));
  ensured = true;
}
export const resetStageWhatsAppForTests = () => { ensured = false; };

const rowsOf = (result: unknown): Array<Record<string, unknown>> => {
  const first = Array.isArray(result) ? result[0] : result;
  return Array.isArray(first) ? (first as Array<Record<string, unknown>>) : [];
};

export type StageWhatsAppResult = { sent: boolean; reason: StageWhatsAppSkipReason | "echec_envoi" | null };

export async function sendStageChangeWhatsApp(db: Db, input: {
  dossierRef: string; stage: string; candidateEmail: string | null; phone: string | null; message: string; notifyRequested: boolean; triggeredBy?: string | null; now?: Date;
}): Promise<StageWhatsAppResult> {
  const now = input.now ?? new Date();
  try {
    await ensureTable(db);
    const email = (input.candidateEmail ?? "").trim().toLowerCase();
    const [prefs] = email ? rowsOf(await db.execute(sql`SELECT p.whatsapp_opt_in AS optIn, p.quiet_from AS quietFrom, p.quiet_to AS quietTo FROM candidate_notification_prefs p JOIN candidates c ON c.id = p.candidate_id WHERE LOWER(TRIM(c.email)) = ${email} ORDER BY c.id DESC LIMIT 1`).catch(() => [])) : [];
    const [last] = rowsOf(await db.execute(sql`SELECT createdAt FROM dossier_stage_whatsapp WHERE dossierRef = ${input.dossierRef.slice(0, 64)} AND stage = ${input.stage.slice(0, 64)} AND outcome = 'sent' ORDER BY createdAt DESC LIMIT 1`));
    const num = (value: unknown) => (value === null || value === undefined ? null : Number(value));
    const decision = decideStageWhatsApp({
      notifyRequested: input.notifyRequested,
      whatsappOptIn: num(prefs?.optIn), quietFrom: num(prefs?.quietFrom), quietTo: num(prefs?.quietTo),
      twilioConfigured: isWhatsAppConfigured(), phoneValid: Boolean(toE164WhatsApp(input.phone)),
      lastSentAt: (last?.createdAt as string | Date | undefined) ?? null, now,
    });
    let result: StageWhatsAppResult;
    let messageId: string | null = null;
    if (decision.send) {
      const sent = await sendWhatsAppMessage(input.phone as string, input.message).catch(() => ({ success: false as const, messageId: undefined }));
      messageId = sent.messageId ?? null;
      result = sent.success ? { sent: true, reason: null } : { sent: false, reason: "echec_envoi" };
    } else {
      result = { sent: false, reason: (decision as { reason: StageWhatsAppSkipReason }).reason };
    }
    if (result.reason !== "non_demande") {
      await db.execute(sql`INSERT INTO dossier_stage_whatsapp (dossierRef, stage, outcome, reason, messageId, triggeredBy) VALUES (${input.dossierRef.slice(0, 64)}, ${input.stage.slice(0, 64)}, ${result.sent ? "sent" : result.reason === "echec_envoi" ? "failed" : "skipped"}, ${result.reason}, ${messageId?.slice(0, 80) ?? null}, ${input.triggeredBy?.slice(0, 320) ?? null})`).catch(() => undefined);
    }
    return result;
  } catch (error) {
    console.warn("[stage-whatsapp] non envoyé", error instanceof Error ? error.message : error);
    return { sent: false, reason: "echec_envoi" };
  }
}

