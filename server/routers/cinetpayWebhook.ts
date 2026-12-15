/**
 * Webhook CinetPay — Notification de paiement
 *
 * CinetPay appelle POST /api/cinetpay/webhook avec les données de transaction.
 * Ce handler vérifie le statut via l'API CinetPay et met à jour la base de données.
 */

import type { Express, Request, Response } from "express";
import { getDb } from "../db";
import { applications } from "../../drizzle/schema";
import { clientNotifications } from "../../drizzle/caseTrackingSchema";
import { and, eq } from "drizzle-orm";
import { sendPaymentConfirmationEmail } from "../emailService";
import { CINETPAY_VALIDATOR, finalizeOnlineOpeningPaymentAfterCinetPay } from "../services/openingPaymentAutomation";
import { proposedOpeningFee } from "../../shared/openingFee";
import { confirmFlightOnlinePaymentByTransactionId } from "./cinetpayFlightPayment";
import { alertStaffOfClientAction } from "../services/clientActionAlert";

interface CinetPayWebhookBody {
  cpm_trans_id?: string;
  cpm_site_id?: string;
  cpm_trans_status?: string;
  cpm_amount?: string;
  cpm_currency?: string;
  cpm_payid?: string;
  cpm_payment_date?: string;
  cpm_payment_time?: string;
  cpm_error_message?: string;
  cpm_phone_prefixe?: string;
  cel_phone_num?: string;
  cpm_ipn_ack?: string;
  created_at?: string;
  updated_at?: string;
  cpm_result?: string;
  cpm_trans_date?: string;
  cpm_custom?: string;
  cpm_page_action?: string;
  cpm_version?: string;
  cpm_payment_config?: string;
  cpm_language?: string;
  cpm_designation?: string;
  cpm_buyer_id?: string;
  signature?: string;
}

/** Vérifier le statut d'une transaction via l'API CinetPay */
async function verifyCinetPayTransaction(transactionId: string, siteId: string, apiKey: string): Promise<{
  status: "ACCEPTED" | "REFUSED" | "PENDING" | "UNKNOWN";
  paymentMethod: string;
  amount?: number;
}> {
  try {
    const response = await fetch("https://api-checkout.cinetpay.com/v2/payment/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        apikey: apiKey,
        site_id: siteId,
        transaction_id: transactionId,
      }),
    });

    const data = await response.json() as {
      code: string;
      message: string;
      data?: {
        status: string;
        payment_method?: string;
        amount?: number | string;
      };
    };

    if (data.code === "00" && data.data?.status === "ACCEPTED") {
      return {
        status: "ACCEPTED",
        paymentMethod: data.data.payment_method ?? "UNKNOWN",
        amount: data.data.amount === undefined ? undefined : Number(data.data.amount),
      };
    } else if (data.data?.status === "REFUSED") {
      return { status: "REFUSED", paymentMethod: "" };
    }
    return { status: "PENDING", paymentMethod: "" };
  } catch {
    return { status: "UNKNOWN", paymentMethod: "" };
  }
}

export function registerCinetPayWebhook(app: Express): void {
  app.post("/api/cinetpay/webhook", async (req: Request, res: Response) => {
    const body = req.body as CinetPayWebhookBody;
    const transactionId = body.cpm_trans_id;

    if (!transactionId) {
      res.status(400).json({ error: "Missing transaction_id" });
      return;
    }

    const siteId = process.env.CINETPAY_SITE_ID ?? "";
    const apiKey = process.env.CINETPAY_API_KEY ?? "";

    try {
      const db = await getDb();
      if (!db) {
        res.status(500).json({ error: "DB unavailable" });
        return;
      }

      // Trouver le dossier correspondant
      const [application] = await db
        .select()
        .from(applications)
        .where(eq(applications.paymentTransactionId, transactionId))
        .limit(1);

      if (!application) {
        // Les transactions de vol vivent dans une autre table (flight_booking_requests, préfixe "3M-FL-") : avant de
        // conclure à une transaction inconnue, on tente ce second chemin — c'est la seule confirmation fiable de ces
        // paiements si le navigateur du client ne termine jamais son propre sondage (onglet fermé, réseau coupé).
        const flightResult = await confirmFlightOnlinePaymentByTransactionId(transactionId);
        if (flightResult.outcome === "success") {
          console.log(`[CinetPay Webhook] Transaction ${transactionId} (vol) → SUCCESS`);
          res.status(200).json({ message: "OK (flight)" });
          return;
        }
        if (flightResult.outcome === "pending") {
          res.status(202).json({ message: "Transaction pending verification" });
          return;
        }
        if (flightResult.outcome === "unavailable") {
          console.error("[CinetPay Webhook] Clés de vérification absentes ou base indisponible : transaction (vol) laissée en attente.");
          res.status(202).json({ message: "Verification unavailable; transaction remains pending" });
          return;
        }
        console.warn(`[CinetPay Webhook] Transaction ${transactionId} not found in DB`);
        res.status(200).json({ message: "Transaction not found, ignored" });
        return;
      }

      // Vérifier le statut via l'API CinetPay (double vérification sécurisée)
      let paymentStatus: "SUCCESS" | "FAILED" | "PENDING" = "PENDING";
      let paymentMethod = "";

      if (!siteId || !apiKey) {
        console.error("[CinetPay Webhook] Clés de vérification absentes : transaction laissée en attente.");
        res.status(202).json({ message: "Verification unavailable; transaction remains pending" });
        return;
      }

      const verification = await verifyCinetPayTransaction(transactionId, siteId, apiKey);
      if (verification.status === "ACCEPTED") {
        const expectedAmount = application.paymentAmount ?? proposedOpeningFee(application.visaType);
        if (verification.amount !== undefined && verification.amount !== expectedAmount) {
          console.error(`[CinetPay Webhook] Montant incohérent pour ${transactionId}`);
          res.status(400).json({ error: "Payment amount mismatch" });
          return;
        }
        paymentStatus = "SUCCESS";
        paymentMethod = verification.paymentMethod;
      } else if (verification.status === "REFUSED") {
        paymentStatus = "FAILED";
      }

      // Aucun statut final ne peut être déduit d'un callback non vérifié.
      if (paymentStatus === "PENDING") {
        res.status(202).json({ message: "Transaction pending verification" });
        return;
      }

      // La page de retour (payment.confirmPayment) peut avoir écrit SUCCESS juste avant : seul celui qui fait réellement passer
      // PENDING → SUCCESS déclenche e-mail, reçu, activation et cloche (jamais deux fois, jamais zéro fois).
      const isFirstSuccessfulTransition = paymentStatus === "SUCCESS" && application.paymentStatus === "PENDING"
        && await claimOnlinePaymentSuccess(db, application.id);
      const validatedAt = paymentStatus === "SUCCESS" ? (application.paymentValidatedAt ?? new Date()) : application.paymentValidatedAt;
      const validatedBy =
        paymentStatus === "SUCCESS"
          ? (application.paymentValidatedBy?.trim() || CINETPAY_VALIDATOR)
          : application.paymentValidatedBy;
      await db.update(applications)
        .set({
          paymentStatus,
          dossierStatus: paymentStatus === "SUCCESS" && application.agreementSigned && application.evaluationDeliveryStatus === "sent" && Boolean(application.evaluationClientConfirmedAt) ? "paye" : application.dossierStatus,
          paymentMethod: paymentMethod || null,
          paymentDate: paymentStatus === "SUCCESS" ? new Date() : application.paymentDate,
          paymentValidatedAt: validatedAt,
          paymentValidatedBy: validatedBy,
          paymentConfirmedAmount:
            paymentStatus === "SUCCESS"
              ? (application.paymentConfirmedAmount ?? application.paymentAmount ?? proposedOpeningFee(application.visaType))
              : application.paymentConfirmedAmount,
          paymentExpectedAmount:
            paymentStatus === "SUCCESS"
              ? (application.paymentExpectedAmount ?? application.paymentAmount ?? proposedOpeningFee(application.visaType))
              : application.paymentExpectedAmount,
        })
        .where(and(eq(applications.id, application.id), eq(applications.paymentTransactionId, transactionId)));

      // Un email, le pack reçu+protocole et la purge EVAL partent à la première transition PENDING → SUCCESS.
      if (isFirstSuccessfulTransition) await runFirstOnlinePaymentSuccessEffects(db, application);

      console.log(`[CinetPay Webhook] Transaction ${transactionId} → ${paymentStatus}`);
      res.status(200).json({ message: "OK" });
    } catch (err) {
      console.error("[CinetPay Webhook] Error:", err);
      res.status(500).json({ error: "Internal error" });
    }
  });
}

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;
type OnlineApplication = typeof applications.$inferSelect;

/** Passe PENDING → SUCCESS de façon conditionnelle ; vrai seulement pour l'appel qui a réellement fait la transition. */
export async function claimOnlinePaymentSuccess(db: Db, applicationId: number): Promise<boolean> {
  const result = await db.update(applications).set({ paymentStatus: "SUCCESS" }).where(and(eq(applications.id, applicationId), eq(applications.paymentStatus, "PENDING")));
  const header = Array.isArray(result) ? result[0] : result;
  return Number((header as { affectedRows?: number } | undefined)?.affectedRows ?? 0) > 0;
}

/**
 * Effets de la première confirmation d'un paiement d'ouverture en ligne, quel que soit le chemin qui l'a constatée
 * (webhook CinetPay ou page de retour du client) : e-mail, cloche du client, pack reçu + protocole, activation, cloche de l'équipe.
 * Avant 2026-12-14, si la page de retour confirmait la première, le webhook ne voyait plus « PENDING » et rien de tout cela ne partait.
 */
export async function runFirstOnlinePaymentSuccessEffects(db: Db, application: OnlineApplication): Promise<void> {
  try {
    await sendPaymentConfirmationEmail(
      application.email,
      application.fullName,
      application.dossierNumber,
      application.paymentAmount ?? proposedOpeningFee(application.visaType),
      application.paymentCurrency ?? "XAF"
    );
  } catch (emailErr) {
    console.warn("[CinetPay Webhook] Email send failed:", emailErr);
  }
  if (application.candidateId) {
    try {
      await db.insert(clientNotifications).values({
        candidateId: application.candidateId,
        type: "payment_confirmed",
        title: "Votre paiement a été confirmé",
        body: `Votre paiement de ${(application.paymentAmount ?? proposedOpeningFee(application.visaType)).toLocaleString("fr-FR")} XAF a été reçu. Votre dossier ${application.dossierNumber} est maintenant débloqué pour le dépôt de documents.`,
        actionUrl: "/mon-espace?section=documents",
      });
    } catch (notifErr) {
      console.warn("[CinetPay Webhook] Notification insert failed:", notifErr);
    }
  }
  try {
    const automation = await finalizeOnlineOpeningPaymentAfterCinetPay(db, application.id);
    if (automation.packageError) {
      console.warn("[CinetPay Webhook] Pack reçu+protocole:", automation.packageError);
    }
  } catch (packErr) {
    console.warn("[CinetPay Webhook] Automatisation ouverture échouée:", packErr);
  }
  const amount = application.paymentAmount ?? proposedOpeningFee(application.visaType);
  await alertStaffOfClientAction({
    kind: "online_payment",
    candidateId: application.candidateId,
    fullName: application.fullName,
    reference: application.dossierNumber,
    detail: `${amount.toLocaleString("fr-FR")} ${application.paymentCurrency ?? "XAF"}`,
  });
}
