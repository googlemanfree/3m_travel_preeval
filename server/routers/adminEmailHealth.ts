import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { getSmtpHealth, sendEmail } from "../_core/email";
import { publicProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { checkDomainEmailAuth, emailHealthVerdict, summarizeEmailLogs } from "../services/emailDeliverability";
import { requireValidAdminSession } from "./adminAuth";

/** Santé des e-mails de l'agence : authentification du domaine (SPF, DKIM, DMARC, MX), échecs d'envoi par cause, envoi d'un e-mail de test. */
const session = z.string().min(1).max(512);
const testSends = new Map<number, number[]>();
const TEST_LIMIT_PER_HOUR = 5;

export const adminEmailHealthRouter = router({
  check: publicProcedure.input(z.object({ sessionToken: session })).query(async ({ input }) => {
    await requireValidAdminSession(input.sessionToken);
    const smtp = getSmtpHealth();
    const domain = smtp.from.split("@")[1] ?? "3mtravelagency.com";
    const checks = await checkDomainEmailAuth(domain, { smtpHost: smtp.host });
    const db = await getDb();
    const logs = db ? await summarizeEmailLogs(db) : null;
    return {
      checkedAt: new Date().toISOString(), domain, smtp: { configured: smtp.configured, host: smtp.host, from: smtp.from, fromOverridden: smtp.fromOverridden, smtpAccountMatchesSender: smtp.smtpAccountMatchesSender },
      checks, logs, verdict: emailHealthVerdict(checks, logs?.failureRate ?? 0, smtp.configured),
    };
  }),

  /** E-mail de test vers l'adresse indiquée (5 par heure et par administrateur) : prouve que le serveur d'envoi accepte le message. */
  sendTest: publicProcedure
    .input(z.object({ sessionToken: session, to: z.string().trim().toLowerCase().email().max(320) }))
    .mutation(async ({ input }) => {
      const admin = await requireValidAdminSession(input.sessionToken);
      const key = admin.id ?? 0;
      const now = Date.now();
      const recent = (testSends.get(key) ?? []).filter((at) => now - at < 3_600_000);
      if (recent.length >= TEST_LIMIT_PER_HOUR) throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "5 e-mails de test par heure au maximum. Réessayez plus tard." });
      testSends.set(key, [...recent, now]);
      const stamp = new Date(now).toLocaleString("fr-FR", { timeZone: "Africa/Douala" });
      try {
        await sendEmail({ to: input.to, subject: `Test d'envoi 3M TRAVEL AGENCY — ${stamp}`, brand: false, html: `<p>Ceci est un e-mail de test envoyé depuis l'administration de 3M TRAVEL AGENCY le ${stamp}.</p><p>S'il est arrivé dans la boîte de réception, l'envoi fonctionne pour cette adresse. S'il est dans les courriers indésirables, l'authentification du domaine (SPF, DKIM, DMARC) est à corriger.</p>` });
        return { ok: true as const, message: "Le serveur d'e-mail a accepté le message. Vérifiez maintenant la boîte de réception ET les courriers indésirables de l'adresse." };
      } catch (error) {
        return { ok: false as const, message: `Le serveur d'e-mail a refusé le message : ${error instanceof Error ? error.message : "erreur inconnue"}` };
      }
    }),
});
