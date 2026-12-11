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
import { emailAllowed } from "../services/candidateSecurity";
import { loadLedgerState, sendBalanceReminder } from "../services/paymentLedger";
import type { PaymentReference } from "../services/paymentPackage";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

/** Plafond par passage : jamais une rafale si beaucoup d'échéances tombent le même jour. */
export const BALANCE_REMINDER_DAILY_CAP = 40;
export const BALANCE_REMINDER_ACTOR = "Relance automatique";

export type BalanceReminderOutcome = { dossierNumber: string; step: BalanceReminderStep; sent: boolean; teamAlerted: boolean; error?: string };

export function parseLedgerKey(key: string): PaymentReference | null {
  const match = /^payment_ledger:(online|agency):(\d{1,9})$/.exec(key);
  return match ? { source: match[1] as PaymentReference["source"], id: Number(match[2]) } : null;
}

export async function runBalanceDueReminders(db: Db, options: { now?: Date; dryRun?: boolean } = {}): Promise<BalanceReminderOutcome[]> {
  const now = options.now ?? new Date();
  const today = doualaToday(now);
  const rows = await db.select({ key: agencySettings.settingKey, value: agencySettings.settingValue }).from(agencySettings).where(like(agencySettings.settingKey, "payment_ledger:%")).limit(5000);
  const outcomes: BalanceReminderOutcome[] = [];
  for (const row of rows) {
    if (outcomes.filter((outcome) => outcome.sent || options.dryRun).length >= BALANCE_REMINDER_DAILY_CAP) break;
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
      if (dossier.candidateId && !(await emailAllowed(db, dossier.candidateId, now))) continue;
      if (options.dryRun) {
        outcomes.push({ dossierNumber: dossier.dossierNumber, step: plan.step, sent: false, teamAlerted: false });
        continue;
      }
      await sendBalanceReminder(db, reference, BALANCE_REMINDER_ACTOR, { step: plan.step, now });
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
      outcomes.push({ dossierNumber: dossier.dossierNumber, step: plan.step, sent: true, teamAlerted });
    } catch (error) {
      outcomes.push({ dossierNumber: `${reference.source}:${reference.id}`, step: "j0", sent: false, teamAlerted: false, error: error instanceof Error ? error.message : String(error) });
    }
  }
  return outcomes;
}
