/**
 * Rendez-vous de consultation : configuration, créneaux libres, réservation atomique et rappels.
 * Stockage dans agency_settings, sans migration. La réservation d'un créneau est une ligne « consult_slot:<minute UTC>:<n> » :
 * la colonne settingKey est UNIQUE, donc deux visiteurs ne peuvent jamais prendre le même emplacement (la base refuse le second).
 */
import { and, eq, like } from "drizzle-orm";
import { agencySettings, candidates, consultationRequests } from "../../drizzle/schema";
import { DEFAULT_SLOTS_CONFIG, buildAppointmentReminderMessage, buildIcs, formatSlotLabel, generateSlots, isUpcomingAppointment, reminderDue, slotKey, validateSlotsConfig, type Slot, type SlotsConfig } from "../../shared/consultationSlots";
import type { getDb } from "../db";
import { readDraftSetting, writeDraftSetting } from "./documentDrafts";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;
const CONFIG_KEY = "consultation_slots_config";
const PREFIX = "consult_slot:";

export async function readSlotsConfig(db: Db): Promise<SlotsConfig> {
  try {
    const parsed = JSON.parse((await readDraftSetting(db, CONFIG_KEY)) ?? "null") as Partial<SlotsConfig> | null;
    return parsed ? { ...DEFAULT_SLOTS_CONFIG, ...parsed, weekly: { ...(parsed.weekly ?? {}) } } : { ...DEFAULT_SLOTS_CONFIG };
  } catch { return { ...DEFAULT_SLOTS_CONFIG }; }
}

export async function saveSlotsConfig(db: Db, config: SlotsConfig): Promise<SlotsConfig> {
  const problem = validateSlotsConfig(config);
  if (problem) throw new Error(problem);
  const clean: SlotsConfig = { ...config, weekly: Object.fromEntries(Object.entries(config.weekly).filter(([, times]) => times.length > 0)) };
  await writeDraftSetting(db, CONFIG_KEY, JSON.stringify(clean));
  return clean;
}

type Claim = { requestId: number | null; bookedAt: string; remindedAt?: string; /** Rappel WhatsApp déjà fait par un agent. */ whatsappRemindedAt?: string };
const startsAtOfKey = (key: string) => {
  const match = /^consult_slot:(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2}):\d+$/.exec(key);
  return match ? `${match[1]}-${match[2]}-${match[3]}T${match[4]}:${match[5]}:00.000Z` : null;
};

/** Nombre de réservations par créneau (clé sans le numéro d'emplacement). */
export async function loadBookedCounts(db: Db): Promise<Map<string, number>> {
  const rows = await db.select({ settingKey: agencySettings.settingKey, settingValue: agencySettings.settingValue }).from(agencySettings).where(like(agencySettings.settingKey, `${PREFIX}%`)).limit(3000);
  const counts = new Map<string, number>();
  for (const row of rows) {
    if (!row.settingValue) continue; // réservation libérée
    const base = row.settingKey.replace(/:\d+$/, "");
    counts.set(base, (counts.get(base) ?? 0) + 1);
  }
  return counts;
}

export async function listAvailableSlots(db: Db, now = new Date()): Promise<{ config: SlotsConfig; slots: Slot[] }> {
  const config = await readSlotsConfig(db);
  if (!config.enabled) return { config, slots: [] };
  return { config, slots: generateSlots(config, now, await loadBookedCounts(db)) };
}

const isDuplicate = (error: unknown) => /ER_DUP_ENTRY|Duplicate entry|duplicate key/i.test(String((error as { cause?: { message?: string; code?: string }; message?: string })?.cause?.message ?? (error as { cause?: { code?: string } })?.cause?.code ?? (error as Error)?.message ?? ""));

/** Réserve un emplacement du créneau ; renvoie son numéro, ou null si le créneau est complet. */
export async function claimSlot(db: Db, startsAt: string, maxPerSlot: number, requestId: number | null, now = new Date()): Promise<number | null> {
  const base = slotKey(startsAt);
  for (let n = 1; n <= maxPerSlot; n += 1) {
    try {
      await db.insert(agencySettings).values({ settingKey: `${base}:${n}`, settingValue: JSON.stringify({ requestId, bookedAt: now.toISOString() } satisfies Claim) });
      return n;
    } catch (error) {
      if (isDuplicate(error)) {
        // emplacement « libéré » (valeur vide) : repris par UNE mise à jour conditionnelle (« seulement s'il est encore vide »),
        // donc un seul visiteur l'obtient même à plusieurs au même instant
        const result = await db.update(agencySettings).set({ settingValue: JSON.stringify({ requestId, bookedAt: now.toISOString() } satisfies Claim) }).where(and(eq(agencySettings.settingKey, `${base}:${n}`), eq(agencySettings.settingValue, "")));
        const affected = Number((result as unknown as Array<{ affectedRows?: number }> | undefined)?.[0]?.affectedRows ?? 0);
        if (affected === 1) return n;
        continue;
      }
      throw error;
    }
  }
  return null;
}

/** Libère l'emplacement réservé par cette demande (annulation) : le créneau redevient libre. */
export async function releaseSlot(db: Db, startsAt: string, requestId: number): Promise<void> {
  const base = slotKey(startsAt);
  const rows = await db.select({ key: agencySettings.settingKey, value: agencySettings.settingValue }).from(agencySettings).where(like(agencySettings.settingKey, `${base}:%`));
  for (const row of rows) {
    try { if ((JSON.parse(row.value) as Claim).requestId === requestId) await db.update(agencySettings).set({ settingValue: "" }).where(eq(agencySettings.settingKey, row.key)); } catch { /* ligne illisible : ignorée */ }
  }
}

export function consultationIcs(input: { requestId: number; startsAt: string; durationMinutes: number; fullName: string; utcOffsetMinutes: number }): string {
  return buildIcs({
    uid: `consultation-${input.requestId}-${new Date(input.startsAt).getTime()}@3mtravelagency.com`,
    startsAt: input.startsAt, durationMinutes: input.durationMinutes,
    summary: "Consultation 3M TRAVEL AGENCY",
    description: `Rendez-vous de consultation pour ${input.fullName} (${formatSlotLabel(input.startsAt, input.utcOffsetMinutes)}, heure du Cameroun). Un conseiller vous contactera. Pour déplacer ce rendez-vous, répondez à l'e-mail de confirmation.`,
  });
}

const esc = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * Rappels à envoyer (rendez-vous dans 20 à 28 h, une seule fois). Appelé chaque heure.
 * Réglages communs des relances (shared/autoRelance) : type « rendez-vous » coupé = aucun rappel ; e-mail et WhatsApp selon les
 * canaux ouverts et les préférences du candidat (refus WhatsApp, heures de silence). Le WhatsApp automatique ne part que si
 * Twilio est configuré et qu'aucun agent ne l'a déjà fait (whatsappRemindedAt) ; sinon le rappel manuel de l'agenda reste là.
 */
export async function runConsultationReminders(db: Db, now = new Date(), send?: (to: string, subject: string, html: string) => Promise<void>, sendWhatsApp?: (phoneE164: string, message: string) => Promise<boolean>): Promise<number> {
  const relance = await import("./autoRelanceStore");
  const { decideRelanceChannels } = await import("../../shared/autoRelance");
  const settings = await relance.readRelanceSettings(db);
  if (!settings.enabled || !settings.kinds.rendez_vous) return 0;
  const config = await readSlotsConfig(db);
  const rows = await db.select({ key: agencySettings.settingKey, value: agencySettings.settingValue }).from(agencySettings).where(like(agencySettings.settingKey, `${PREFIX}%`)).limit(3000);
  const sender = send ?? (async (to, subject, html) => { const { sendEmail } = await import("../_core/email"); await sendEmail({ to, subject, html }); });
  const { toE164WhatsApp } = await import("../../shared/whatsappPhone");
  const whatsappSender = sendWhatsApp ?? (async (phone: string, message: string) => { const { sendWhatsAppMessage } = await import("../whatsappService"); return Boolean((await sendWhatsAppMessage(phone, message)).success); });
  const whatsappConfigured = sendWhatsApp ? true : await import("../whatsappService").then((module) => module.isWhatsAppConfigured()).catch(() => false);
  let sent = 0;
  for (const row of rows) {
    const startsAt = startsAtOfKey(row.key);
    if (!startsAt || !row.value || !reminderDue(startsAt, now)) continue;
    let claim: Claim;
    try { claim = JSON.parse(row.value) as Claim; } catch { continue; }
    if (claim.remindedAt || !claim.requestId) continue;
    const [request] = await db.select({ email: consultationRequests.email, fullName: consultationRequests.fullName, phone: consultationRequests.phone }).from(consultationRequests).where(eq(consultationRequests.id, claim.requestId)).limit(1);
    if (!request) continue;
    const email = String(request.email ?? "").trim().toLowerCase();
    const candidateId = await db.select({ id: candidates.id }).from(candidates).where(eq(candidates.email, email)).limit(1).then((found) => found[0]?.id ?? null).catch(() => null);
    const prefs = await relance.readRelancePrefs(db, candidateId);
    const phoneE164 = toE164WhatsApp(request.phone);
    const channels = decideRelanceChannels({ settings, kind: "rendez_vous", prefs, sentLast7Days: 0, phoneValid: Boolean(phoneE164), whatsappConfigured: whatsappConfigured && !claim.whatsappRemindedAt, now });
    const eventRef = `rendez_vous:${claim.requestId}:${startsAt}`;
    const label = formatSlotLabel(startsAt, config.utcOffsetMinutes);
    const detail = `Consultation du ${label}`;
    try {
      // marqué AVANT l'envoi : en cas d'échec d'envoi on ne répète pas indéfiniment, et un redémarrage ne double jamais le rappel
      await db.update(agencySettings).set({ settingValue: JSON.stringify({ ...claim, remindedAt: now.toISOString() }) }).where(eq(agencySettings.settingKey, row.key));
      let delivered = false;
      if (channels.email.send && email) {
        try {
          await sender(request.email, "Rappel : votre consultation 3M TRAVEL AGENCY demain", `<p>Bonjour <strong>${esc(request.fullName)}</strong>,</p><p>Nous vous rappelons votre rendez-vous de consultation : <strong>${esc(label)}</strong> (heure du Cameroun).</p><p>Un conseiller 3M TRAVEL AGENCY vous contactera à ce moment. Préparez votre projet en quelques phrases, vos diplômes et expériences, et vos questions. Si ce créneau ne vous convient plus, répondez simplement à cet e-mail.</p><p>À très bientôt,<br/>L’équipe 3M TRAVEL AGENCY</p>`);
          delivered = true;
          await relance.logRelance(db, { email, candidateId, kind: "rendez_vous", channel: "email", status: "sent", eventRef, detail });
        } catch (error) {
          console.warn("[consultation-rappel] envoi impossible :", error instanceof Error ? error.message : error);
          await relance.logRelance(db, { email, candidateId, kind: "rendez_vous", channel: "email", status: "failed", eventRef, detail: "échec d'envoi" });
        }
      } else if (!channels.email.send) {
        await relance.logRelance(db, { email, candidateId, kind: "rendez_vous", channel: "email", status: "skipped", reason: channels.email.reason, eventRef, detail });
      }
      if (channels.whatsapp.send && phoneE164) {
        const ok = await whatsappSender(phoneE164, buildAppointmentReminderMessage({ fullName: request.fullName, label })).catch(() => false);
        if (ok) {
          delivered = true;
          await db.update(agencySettings).set({ settingValue: JSON.stringify({ ...claim, remindedAt: now.toISOString(), whatsappRemindedAt: now.toISOString() }) }).where(eq(agencySettings.settingKey, row.key));
        }
        await relance.logRelance(db, { email, candidateId, kind: "rendez_vous", channel: "whatsapp", status: ok ? "sent" : "failed", eventRef, detail: ok ? detail : "échec d'envoi" });
      } else if (!claim.whatsappRemindedAt) {
        await relance.logRelance(db, { email, candidateId, kind: "rendez_vous", channel: "whatsapp", status: "skipped", reason: channels.whatsapp.send ? "numero_invalide" : channels.whatsapp.reason, eventRef });
      }
      if (delivered) sent += 1;
    } catch (error) {
      console.warn("[consultation-rappel] envoi impossible :", error instanceof Error ? error.message : error);
    }
  }
  return sent;
}

export type UpcomingAppointment = { requestId: number; startsAt: string; label: string; fullName: string; phone: string | null; targetCountry: string | null; emailRemindedAt: string | null; whatsappRemindedAt: string | null };

/** Rendez-vous des prochaines heures (réservations en cours, avec la personne). Lecture seule. */
export async function listUpcomingAppointments(db: Db, now = new Date(), hours = 72): Promise<UpcomingAppointment[]> {
  const config = await readSlotsConfig(db);
  const rows = await db.select({ key: agencySettings.settingKey, value: agencySettings.settingValue }).from(agencySettings).where(like(agencySettings.settingKey, `${PREFIX}%`)).limit(3000);
  const result: UpcomingAppointment[] = [];
  for (const row of rows) {
    const startsAt = startsAtOfKey(row.key);
    if (!startsAt || !row.value || !isUpcomingAppointment(startsAt, now, hours)) continue;
    let claim: Claim;
    try { claim = JSON.parse(row.value) as Claim; } catch { continue; }
    if (!claim.requestId) continue;
    const [request] = await db.select({ fullName: consultationRequests.fullName, phone: consultationRequests.phone, targetCountry: consultationRequests.targetCountry }).from(consultationRequests).where(eq(consultationRequests.id, claim.requestId)).limit(1);
    if (!request) continue;
    result.push({ requestId: claim.requestId, startsAt, label: formatSlotLabel(startsAt, config.utcOffsetMinutes), fullName: request.fullName, phone: request.phone ?? null, targetCountry: request.targetCountry ?? null, emailRemindedAt: claim.remindedAt ?? null, whatsappRemindedAt: claim.whatsappRemindedAt ?? null });
  }
  return result.sort((a, b) => (a.startsAt < b.startsAt ? -1 : 1));
}

/** Note qu'un agent a rappelé ce rendez-vous par WhatsApp (une trace, pour ne pas relancer deux fois). */
export async function markWhatsappReminder(db: Db, requestId: number, now = new Date()): Promise<boolean> {
  const rows = await db.select({ key: agencySettings.settingKey, value: agencySettings.settingValue }).from(agencySettings).where(like(agencySettings.settingKey, `${PREFIX}%`)).limit(3000);
  for (const row of rows) {
    if (!row.value) continue;
    try {
      const claim = JSON.parse(row.value) as Claim;
      if (claim.requestId !== requestId) continue;
      await db.update(agencySettings).set({ settingValue: JSON.stringify({ ...claim, whatsappRemindedAt: now.toISOString() }) }).where(eq(agencySettings.settingKey, row.key));
      return true;
    } catch { /* ligne illisible : ignorée */ }
  }
  return false;
}

let timer: ReturnType<typeof setInterval> | null = null;
export function startConsultationRemindersAuto(): void {
  if (timer || (process.env.CONSULTATION_REMINDERS || "").toLowerCase() === "off") return;
  const run = async () => {
    try {
      const { getDb } = await import("../db");
      const db = await getDb();
      if (!db) return;
      const sent = await runConsultationReminders(db);
      if (sent > 0) console.log(`[consultation-rappel] ${sent} rappel(s) envoyé(s)`);
    } catch (error) {
      console.warn("[consultation-rappel] passage impossible :", error instanceof Error ? error.message : error);
    }
  };
  setTimeout(() => void run(), 600_000).unref?.();
  timer = setInterval(() => void run(), 60 * 60 * 1000);
  timer.unref?.();
}
