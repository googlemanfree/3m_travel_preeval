import { z } from "zod";
import { publicProcedure, router } from "../_core/trpc";
import { notifyAdmins } from "./adminNotifications";

const recentAlerts = new Map<string, number>();
const incidents = new Map<string, number[]>();
/** Alerte dès 3 incidents d'un même simulateur en 24 h (un échec isolé de chargement ne dérange personne). */
export const INCIDENT_ALERT_THRESHOLD = 3;
export const INCIDENT_WINDOW_MS = 24 * 60 * 60 * 1000;

/** Enregistre un incident et renvoie le nombre d'incidents des dernières 24 h (celui-ci compris). */
export function recordSimulatorIncident(alertKey: string, now = Date.now()): number {
  const recent = (incidents.get(alertKey) ?? []).filter((at) => now - at < INCIDENT_WINDOW_MS);
  recent.push(now);
  incidents.set(alertKey, recent);
  return recent.length;
}

export function resetSimulatorIncidents() { incidents.clear(); recentAlerts.clear(); }
const ALERT_COOLDOWN_MS = 15 * 60 * 1000;

export function claimSimulatorAlert(alertKey: string, now = Date.now()) {
  const lastAlert = recentAlerts.get(alertKey) ?? 0;
  if (now - lastAlert < ALERT_COOLDOWN_MS) return false;
  recentAlerts.set(alertKey, now);
  return true;
}

/** Signale uniquement la disponibilité d’un module public, sans données candidat ni trace brute. */
export const simulatorDiagnosticsRouter = router({
  reportFailure: publicProcedure
    .input(z.object({
      route: z.enum(["/", "/canada", "/etudes"]),
      simulator: z.enum(["express", "canada_score", "study_evaluation"]),
    }))
    .mutation(async ({ input }) => {
      const alertKey = `${input.route}:${input.simulator}`;
      const count = recordSimulatorIncident(alertKey);
      if (count < INCIDENT_ALERT_THRESHOLD) return { reported: false, throttled: false, incidents24h: count };
      if (!claimSimulatorAlert(alertKey)) return { reported: false, throttled: true, incidents24h: count };
      await notifyAdmins({
        type: "simulator_load_failed",
        title: "Chargement simulateur à surveiller",
        message: `Le simulateur ${input.simulator} a signalé ${count} échecs de chargement en 24 h sur ${input.route}. Aucun renseignement candidat n’a été transmis.`,
      });
      return { reported: true, throttled: false, incidents24h: count };
    }),
});
