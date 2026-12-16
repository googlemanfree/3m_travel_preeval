import { eq } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { agencySettings } from "../../drizzle/schema";
import { PUSH_TOKEN_MAX_LENGTH, PUSH_TOKEN_MIN_LENGTH, parsePushDevices, pushDevicesKey, removePushDevice, upsertPushDevice } from "../../shared/pushNotifications";
import { getDb } from "../db";
import { router } from "../_core/trpc";
import { candidateProcedure } from "./candidate";

/**
 * Appareils de l'application mobile qui reçoivent les alertes de suivi de dossier. Réservé au candidat connecté ;
 * l'enregistrement suit l'acceptation des notifications dans le système du téléphone.
 */
const deviceInput = {
  token: z.string().trim().min(PUSH_TOKEN_MIN_LENGTH).max(PUSH_TOKEN_MAX_LENGTH),
};

async function requireDb() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
  return db;
}

export const devicePushRouter = router({
  register: candidateProcedure
    .input(z.object({ ...deviceInput, platform: z.enum(["ios", "android"]), appVersion: z.string().trim().max(20).optional() }))
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const key = pushDevicesKey(ctx.candidate.id);
      const [row] = await db.select({ id: agencySettings.id, settingValue: agencySettings.settingValue }).from(agencySettings).where(eq(agencySettings.settingKey, key)).limit(1);
      const devices = upsertPushDevice(parsePushDevices(row?.settingValue), input);
      if (row) await db.update(agencySettings).set({ settingValue: JSON.stringify(devices) }).where(eq(agencySettings.id, row.id));
      else await db.insert(agencySettings).values({ settingKey: key, settingValue: JSON.stringify(devices) });
      return { success: true, devices: devices.length };
    }),

  /** À la déconnexion ou quand le candidat désactive les alertes : cet appareil ne reçoit plus rien. */
  unregister: candidateProcedure.input(z.object(deviceInput)).mutation(async ({ ctx, input }) => {
    const db = await requireDb();
    const key = pushDevicesKey(ctx.candidate.id);
    const [row] = await db.select({ id: agencySettings.id, settingValue: agencySettings.settingValue }).from(agencySettings).where(eq(agencySettings.settingKey, key)).limit(1);
    if (!row) return { success: true, devices: 0 };
    const devices = removePushDevice(parsePushDevices(row.settingValue), input.token);
    await db.update(agencySettings).set({ settingValue: JSON.stringify(devices) }).where(eq(agencySettings.id, row.id));
    return { success: true, devices: devices.length };
  }),
});
