/**
 * Relances automatiques des partenaires et alerte à l'équipe, lancées par la tâche quotidienne des relances (document-reminders).
 * Les e-mails ne partent que si la direction les a activés ; l'alerte interne (cloche) reste toujours active, une fois par dossier.
 */
import { PARTNER_RELANCE_DAILY_CAP, isPartnerRelanceKind, partnerTeamAlert, planPartnerRelance, type PartnerItem } from "../../shared/partnerRelance";
import type { getDb } from "../db";
import { notifyAdmins } from "../routers/adminNotifications";
import { loadPartnerItems, sendPartnerRelance } from "../services/partnerFollowUps";
import { PARTNER_RELANCE_AUTO_ACTOR, insertPartnerLog, loadPartnerHistories, readPartnerRelanceSettings } from "../services/partnerRelanceStore";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;
export type PartnerReminderSummary = { planned: number; sent: number; failed: number; teamAlerts: number };

export function partnerAlertMessage(alerts: Array<{ item: Pick<PartnerItem, "partnerName">; reason: string }>): { title: string; message: string } {
  const lines = alerts.slice(0, 6).map(({ item, reason }) => `${item.partnerName} : ${reason}`);
  return {
    title: alerts.length === 1 ? "Suivi partenaire : 1 dossier à reprendre" : `Suivi partenaires : ${alerts.length} dossiers à reprendre`,
    message: `${lines.join(" · ")}${alerts.length > 6 ? ` · et ${alerts.length - 6} autre(s)` : ""}. À traiter dans Partenaires & placement, « Suivi des partenaires ».`,
  };
}

export async function runPartnerReminders(db: Db, options: { now?: Date; dryRun?: boolean } = {}): Promise<PartnerReminderSummary> {
  const now = options.now ?? new Date();
  const summary: PartnerReminderSummary = { planned: 0, sent: 0, failed: 0, teamAlerts: 0 };
  const { items } = await loadPartnerItems(db, now);
  const [histories, settings] = await Promise.all([loadPartnerHistories(db, items), readPartnerRelanceSettings(db)]);

  if (settings.enabled) {
    for (const item of items) {
      if (summary.planned >= PARTNER_RELANCE_DAILY_CAP) break;
      if (!isPartnerRelanceKind(item.kind) || !settings.kinds[item.kind]) continue;
      const plan = planPartnerRelance(item, histories.get(item.key)!, now);
      if (!plan.due) continue;
      summary.planned += 1;
      if (options.dryRun) continue;
      try {
        const result = await sendPartnerRelance(db, item, { origin: "auto", actor: PARTNER_RELANCE_AUTO_ACTOR, step: plan.step, now });
        if (result.sent) summary.sent += 1;
        else summary.failed += 1;
      } catch (error) {
        summary.failed += 1;
        console.error("[PartnerReminders] item failed", { key: item.key, error });
      }
    }
  }

  const alerts = items.flatMap((item) => {
    const history = histories.get(item.key)!;
    const reason = history.alertedAt ? null : partnerTeamAlert(item, history, now);
    return reason ? [{ item, reason }] : [];
  });
  summary.teamAlerts = alerts.length;
  if (alerts.length && !options.dryRun) {
    for (const { item, reason } of alerts) await insertPartnerLog(db, { item, entry: "alerte", status: "noted", note: reason, actor: PARTNER_RELANCE_AUTO_ACTOR });
    await notifyAdmins({ type: "new_contact_message", ...partnerAlertMessage(alerts), relatedId: "partenaires-suivi", targetAdminType: "accompagnement" });
  }
  return summary;
}
