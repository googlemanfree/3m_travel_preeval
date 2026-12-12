/**
 * Relances automatiques du solde des frais d'ouverture (J-3, jour J, J+7, J+14 après l'échéance saisie par un agent).
 * Lancées par la même tâche quotidienne que les relances de documents (POST /api/scheduled/document-reminders) ;
 * en aperçu (dryRun) rien n'est envoyé ni enregistré.
 * Cibles : les suivis de versements (agency_settings « payment_ledger:<source>:<id> ») qui ont une échéance.
 * Préférences du candidat respectées (e-mails coupés, heures calmes) ; à J+14, l'équipe est prévenue (cloche) et reprend la main.
 */
import { like } from "drizzle-orm";
import { agencySettings } from "../../drizzle/schema";
import { doualaToday, planBalanceReminder, type BalanceReminderStep } from "../../shared/balanceDue";
import type { Ledger } from "../../shared/paymentLedger";
import type { getDb } from "../db";
import { notifyAdmins } from "../routers/adminNotifications";
import { loadLedgerState, sendBalanceReminder } from "../services/paymentLedger";
import { countRelancesLast7Days, logRelance, readRelancePrefs, readRelanceSettings } from "../services/autoRelanceStore";
import { buildBalanceReminderWhatsApp, decideRelanceChannels } from "../../shared/autoRelance";
import { formatDueDate } from "../../shared/balanceDue";
import { formatMoney } from "../../shared/paymentLedger";
import { toE164WhatsApp } from "../../shared/whatsappPhone";
import { isWhatsAppConfigured, sendWhatsAppMessage } from "../whatsappService";
import type { PaymentReference } from "../services/paymentPackage";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

/** Plafond par passage : jamais une rafale si beaucoup d'échéances tombent le même jour. */
export const BALANCE_REMINDER_DAILY_CAP = 40;
export const BALANCE_REMINDER_ACTOR = "Relance automatique";

export type BalanceReminderOutcome = { dossierNumber: string; step: BalanceReminderStep; sent: boolean; whatsappSent?: boolean; teamAlerted: boolean; error?: string };

export function parseLedgerKey(key: string): PaymentReference | null {
  const match = /^payment_ledger:(online|agency):(\d{1,9})$/.exec(key);
  return match ? { source: match[1] as PaymentReference["source"], id: Number(match[2]) } : null;
}

export async function runBalanceDueReminders(db: Db, options: { now?: Date; dryRun?: boolean } = {}): Promise<BalanceReminderOutcome[]> {
  const now = options.now ?? new Date();
  const today = doualaToday(now);
  // Réglages communs des relances automatiques : interrupteur général, type « paiement », canaux, plafond hebdomadaire.
  const settings = await readRelanceSettings(db);
  if (!settings.enabled || !settings.kinds.paiement) return [];
  const whatsappConfigured = isWhatsAppConfigured();
  const siteUrl = (process.env.SITE_URL || "https://www.3mtravelagency.com").replace(/\/+$/, "");
  const rows = await db.select({ key: agencySettings.settingKey, value: agencySettings.settingValue }).from(agencySettings).where(like(agencySettings.settingKey, "payment_ledger:%")).limit(5000);
  const outcomes: BalanceReminderOutcome[] = [];
  for (const row of rows) {
    if (outcomes.filter((outcome) => outcome.sent || outcome.whatsappSent || options.dryRun).length >= BALANCE_REMINDER_DAILY_CAP) break;
    const reference = parseLedgerKey(String(row.key));
    if (!reference) continue;
    let raw: Partial<Ledger> | null = null;
    try {
      raw = row.value ? (JSON.parse(row.value) as Partial<Ledger>) : null;
    } catch {
      continue;
    }
    // Filtre rapide sans requête : pas d'échéance ou relances coupées → rien à faire pour ce dossier.
    if (!raw?.dueDate || raw.autoReminders === false) continue;
    try {
      const { dossier, ledger, summary } = await loadLedgerState(db, reference);
      const plan = planBalanceReminder({ status: summary.status, balance: summary.balance, dueDate: ledger.dueDate, autoReminders: ledger.autoReminders, sent: ledger.remindersSent ?? [], today });
      if (!plan || !dossier.email) continue;
      const email = dossier.email.trim().toLowerCase();
      const prefs = await readRelancePrefs(db, dossier.candidateId);
      const sentLast7Days = await countRelancesLast7Days(db, email, now).catch(() => 0);
      const channels = decideRelanceChannels({ settings, kind: "paiement", prefs, sentLast7Days, phoneValid: Boolean(toE164WhatsApp(dossier.whatsapp)), whatsappConfigured, now });
      const eventRef = `paiement:${reference.source}:${reference.id}:${plan.step}:${ledger.dueDate ?? ""}`;
      const detail = `${dossier.dossierNumber} — ${plan.step} : solde ${formatMoney(summary.balance, summary.currency)}`;
      if (options.dryRun) {
        if (channels.any) outcomes.push({ dossierNumber: dossier.dossierNumber, step: plan.step, sent: false, teamAlerted: false });
        continue;
      }
      if (!channels.any) {
        // Étape non notée : elle repartira au prochain passage si le blocage (plafond, heures de silence) est levé.
        await logRelance(db, { email, candidateId: dossier.candidateId, kind: "paiement", channel: "email", status: "skipped", reason: channels.email.send ? null : channels.email.reason, eventRef, detail });
        continue;
      }
      // Un e-mail en échec lève une erreur : l'étape n'est pas notée et rien ne part par WhatsApp (pas de demi-relance).
      let result: Awaited<ReturnType<typeof sendBalanceReminder>>;
      try {
        result = await sendBalanceReminder(db, reference, BALANCE_REMINDER_ACTOR, { step: plan.step, now, email: channels.email.send });
      } catch (sendError) {
        // Échec visible dans le journal des relances (sinon l'équipe ne voit jamais qu'un rappel n'est pas parti).
        await logRelance(db, { email, candidateId: dossier.candidateId, kind: "paiement", channel: "email", status: "failed", eventRef, detail: sendError instanceof Error ? sendError.message.slice(0, 250) : "échec d'envoi" }).catch(() => undefined);
        throw sendError;
      }
      await logRelance(db, { email, candidateId: dossier.candidateId, kind: "paiement", channel: "email", status: result.sent ? "sent" : "skipped", reason: channels.email.send ? null : channels.email.reason, eventRef, detail });
      let whatsappSent = false;
      if (channels.whatsapp.send) {
        const late = plan.step === "j+7" || plan.step === "j+14";
        const message = buildBalanceReminderWhatsApp({ fullName: dossier.fullName, dossierNumber: dossier.dossierNumber, balanceLabel: formatMoney(summary.balance, summary.currency), dueLabel: ledger.dueDate ? formatDueDate(ledger.dueDate) : null, late, clientSpaceUrl: `${siteUrl}/mon-espace?section=dossier` });
        const wa = await sendWhatsAppMessage(toE164WhatsApp(dossier.whatsapp) as string, message).catch((error: unknown) => ({ success: false, error: error instanceof Error ? error.message : "échec d'envoi" }));
        whatsappSent = Boolean(wa.success);
        await logRelance(db, { email, candidateId: dossier.candidateId, kind: "paiement", channel: "whatsapp", status: whatsappSent ? "sent" : "failed", eventRef, detail: whatsappSent ? detail : (wa as { error?: string }).error ?? "échec d'envoi" });
      } else {
        await logRelance(db, { email, candidateId: dossier.candidateId, kind: "paiement", channel: "whatsapp", status: "skipped", reason: channels.whatsapp.reason, eventRef });
      }
      let teamAlerted = false;
      if (plan.step === "j+14") {
        await notifyAdmins({
          type: "payment_received",
          title: "Solde en retard de 14 jours",
          message: `${dossier.dossierNumber} — ${dossier.fullName} : solde de ${summary.balance} ${summary.currency} non réglé 14 jours après l'échéance. Dernière relance automatique envoyée : à reprendre par un conseiller.`,
          relatedId: `${reference.source}_${reference.id}`,
          targetAdminType: "accompagnement",
        });
        teamAlerted = true;
      }
      outcomes.push({ dossierNumber: dossier.dossierNumber, step: plan.step, sent: result.sent, whatsappSent, teamAlerted });
    } catch (error) {
      outcomes.push({ dossierNumber: `${reference.source}:${reference.id}`, step: "j0", sent: false, teamAlerted: false, error: error instanceof Error ? error.message : String(error) });
    }
  }
  return outcomes;
}
