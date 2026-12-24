/**
 * WhatsApp des réservations de vol : le même envoi que pour les étapes de dossier (refus du client, heures de silence, Twilio
 * configuré, pas de doublon sous 24 h, chaque décision journalisée). Complète l'e-mail, ne le remplace jamais, et ne fait
 * jamais échouer l'action en cours. Aucun numéro de passeport ni PNR dans ces messages.
 */
import { flightUpdateLine, FLIGHT_LEG_LABELS, FLIGHT_UPDATE_LABELS, type FlightUpdateInput, type TripReminderStage } from "../../shared/flightUpdates";
import type { getDb } from "../db";
import { readRelanceSettings } from "./autoRelanceStore";
import { sendStageChangeWhatsApp } from "./stageWhatsApp";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;
type Booking = { requestRef: string; candidateEmail: string; candidatePhone?: string | null };

export type FlightWhatsAppMessage =
  | { type: "received"; route: string }
  | { type: "issued"; route: string }
  | { type: "payment_reminder"; route: string; stage: number }
  | { type: "trip_reminder"; route: string; stage: TripReminderStage; departure: string }
  | { type: "flight_update"; route: string; update: FlightUpdateInput; updateId: number };

export function flightWhatsAppText(requestRef: string, message: FlightWhatsAppMessage, siteUrl: string): string {
  const link = `${siteUrl.replace(/\/+$/, "")}/suivi-vol?ref=${encodeURIComponent(requestRef)}`;
  const body = ((): string => {
    switch (message.type) {
      case "received": return `Nous avons reçu votre demande de vol ${message.route} (réf. ${requestRef}). Un conseiller vérifie le tarif et les places avant tout paiement.`;
      case "issued": return `Votre billet ${message.route} est émis (réf. ${requestRef}). Vérifiez le nom, les dates et votre passeport. Votre carte de voyage est dans le suivi.`;
      case "payment_reminder": return `Votre réservation ${message.route} (réf. ${requestRef}) attend son règlement. Le tarif peut évoluer tant que le billet n’est pas émis.`;
      case "trip_reminder": return `${message.stage === "retour" ? "Votre vol retour" : "Votre vol"} ${message.route} part le ${message.departure} (réf. ${requestRef}). Vérifiez l’enregistrement, les bagages autorisés, votre passeport et votre visa.`;
      case "flight_update": return [`${FLIGHT_UPDATE_LABELS[message.update.kind]} : ${FLIGHT_LEG_LABELS[message.update.leg].toLowerCase()} ${message.route} (réf. ${requestRef}).`, flightUpdateLine(message.update), message.update.note.trim()].filter(Boolean).join("\n");
    }
  })();
  return `3M TRAVEL AGENCY\n${body}\nSuivi : ${link}`;
}

const stageKey = (message: FlightWhatsAppMessage): string =>
  message.type === "flight_update" ? `vol:info:${message.updateId}` : "stage" in message ? `vol:${message.type}:${message.stage}` : `vol:${message.type}`;

export async function sendFlightWhatsApp(db: Db, booking: Booking, message: FlightWhatsAppMessage, options: { triggeredBy: string; now?: Date }): Promise<boolean> {
  try {
    // Les relances suivent aussi l'interrupteur général et celui du canal WhatsApp (Pilotage > relances automatiques).
    if (message.type === "payment_reminder" || message.type === "trip_reminder") {
      const settings = await readRelanceSettings(db);
      if (!settings.enabled || !settings.channels.whatsapp) return false;
    }
    const siteUrl = process.env.SITE_URL || "https://www.3mtravelagency.com";
    const result = await sendStageChangeWhatsApp(db, { dossierRef: booking.requestRef, stage: stageKey(message), candidateEmail: booking.candidateEmail, phone: booking.candidatePhone ?? null, message: flightWhatsAppText(booking.requestRef, message, siteUrl), notifyRequested: true, triggeredBy: options.triggeredBy, now: options.now });
    return result.sent;
  } catch (error) {
    console.warn("[flight-whatsapp] non envoyé", error instanceof Error ? error.message : error);
    return false;
  }
}
