/**
 * E-mail de confirmation de réception d'une demande de réservation de vol. Il donne au client sa référence (qu'il
 * perdrait en fermant la fenêtre) et rappelle ce qui va se passer : vérification de la disponibilité et du tarif par
 * un conseiller, aucun paiement à ce stade. Aucune promesse de billet ni de prix.
 */

import { baggageLines, publicLeg } from "../../shared/flightItinerary";
import { cabinLabelFr, describeFlightLeg, type FlightLegLike } from "../../shared/flightLegDisplay";

const escapeHtml = (value: string): string => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export type BookingConfirmationInput = {
  requestRef: string;
  fullName: string;
  origin: string;
  destination: string;
  airline: string;
  departure: string;
  /** Aller-retour : date du vol retour choisi et tarif relevé de l'aller-retour complet (indicatif). */
  returnDeparture?: string | null;
  quotedTotalPrice?: number | null;
  currency?: string;
  whatsappNumber?: string;
  /** Détail de chaque vol (compagnie, numéro, jour, heures, escales) : remplace la ligne « Départ / Retour » quand il est fourni. */
  outbound?: FlightLegLike | null;
  inbound?: FlightLegLike | null;
  cabin?: string | null;
  travelers?: number | null;
};

const oneLine = (value: string, max: number): string => value.replace(/[\r\n\t]+/g, " ").trim().slice(0, max);

const legBlock = (title: string, leg: FlightLegLike) => {
  const text = describeFlightLeg(leg);
  // Attente à chaque escale et bagages : seulement ce que la source du tarif a donné.
  const detail = publicLeg(leg);
  const extras = [
    ...(detail?.stopDetails ?? []).filter((stop) => stop.airport && stop.duration).map((stop) => `Escale à ${stop.airportName || stop.airport} : ${stop.duration} d’attente`),
    ...(detail?.baggage ? [baggageLines(detail.baggage).map((line) => `${line.label} : ${line.value}`).join(" · ")] : []),
  ];
  return `<div style="margin:0 0 10px;padding:10px 12px;background:#f4f0e6;border-left:3px solid #b8892c;border-radius:6px">
<p style="margin:0 0 2px;font-size:12px;font-weight:bold;color:#8a5a12;text-transform:uppercase">${escapeHtml(title)}</p>
<p style="margin:0 0 2px;font-weight:bold">${escapeHtml(oneLine(text.route, 160))}</p>
<p style="margin:0 0 2px">${escapeHtml(oneLine(text.when, 80))}</p>
<p style="margin:0;font-size:13px;color:#475569">${escapeHtml(oneLine(text.carrier, 120))} · ${escapeHtml(oneLine(text.details, 80))}</p>${extras.map((line) => `
<p style="margin:2px 0 0;font-size:13px;color:#475569">${escapeHtml(oneLine(line, 160))}</p>`).join("")}
</div>`;
};

/** Vol aller, vol retour éventuel, cabine et nombre de voyageurs : le même bloc dans l'e-mail de réception et dans celui d'émission du billet. */
export function renderFlightLegsHtml(input: { outbound?: FlightLegLike | null; inbound?: FlightLegLike | null; cabin?: string | null; travelers?: number | null; lastMargin?: number }): string {
  if (!input.outbound) return "";
  const travelerCount = typeof input.travelers === "number" && input.travelers > 0 ? Math.trunc(input.travelers) : 0;
  return `${legBlock("Vol aller", input.outbound)}${input.inbound ? legBlock("Vol retour", input.inbound) : ""}<p style="margin:0 0 ${input.lastMargin ?? 16}px;font-size:13px;color:#475569"><strong>Cabine :</strong> ${escapeHtml(cabinLabelFr(input.cabin))}${travelerCount ? ` · <strong>Voyageurs :</strong> ${travelerCount}` : ""}</p>`;
}

export function buildBookingConfirmationEmail(input: BookingConfirmationInput): { subject: string; html: string } {
  const requestRef = oneLine(input.requestRef, 40);
  const fullName = oneLine(input.fullName, 120);
  const greeting = fullName ? `Bonjour ${fullName}` : "Bonjour";
  const route = `${oneLine(input.origin, 80)} → ${oneLine(input.destination, 80)}`;
  const airline = oneLine(input.airline, 80);
  const departure = oneLine(input.departure, 40);
  const returnDeparture = input.returnDeparture ? oneLine(input.returnDeparture, 40) : "";
  const currency = oneLine(input.currency || "XAF", 6);
  const quotedTotal = typeof input.quotedTotalPrice === "number" && Number.isFinite(input.quotedTotalPrice) && input.quotedTotalPrice > 0
    ? `${new Intl.NumberFormat("fr-FR").format(Math.round(input.quotedTotalPrice))} ${currency}`
    : "";
  const whatsapp = (input.whatsappNumber ?? "237694292843").replace(/\D/g, "");
  const trackHref = `${(process.env.SITE_URL || "https://www.3mtravelagency.com").replace(/\/+$/, "")}/suivi-vol?ref=${encodeURIComponent(requestRef)}`;
  const whatsappHref = `https://wa.me/${whatsapp}?text=${encodeURIComponent(`Bonjour, je souhaite suivre ma demande de réservation ${requestRef}.`)}`;

  const legsHtml = renderFlightLegsHtml({ outbound: input.outbound, inbound: input.inbound, cabin: input.cabin, travelers: input.travelers, lastMargin: quotedTotal ? 4 : 16 });
  const subject = `Votre demande de réservation ${requestRef} — 3M TRAVEL AGENCY`;
  const html = `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:24px;color:#172554">
<h2 style="margin:0 0 12px;color:#071a36">Nous avons bien reçu votre demande</h2>
<p style="margin:0 0 16px">${escapeHtml(greeting)},</p>
<p style="margin:0 0 16px">Votre demande de réservation de vol a été transmise à 3M TRAVEL AGENCY. Conservez votre référence :</p>
<p style="margin:0 0 16px;padding:14px;background:#f4f0e6;border:2px dashed #b8892c;border-radius:10px;font-size:18px;font-weight:bold;text-align:center;color:#071a36">${escapeHtml(requestRef)}</p>
${legsHtml || `<p style="margin:0 0 4px"><strong>Trajet :</strong> ${escapeHtml(route)}</p>
<p style="margin:0 0 4px"><strong>Compagnie :</strong> ${escapeHtml(airline)}</p>
<p style="margin:0 0 ${returnDeparture || quotedTotal ? "4" : "16"}px"><strong>Départ :</strong> ${escapeHtml(departure)}</p>
${returnDeparture ? `<p style="margin:0 0 ${quotedTotal ? "4" : "16"}px"><strong>Retour :</strong> ${escapeHtml(returnDeparture)}</p>` : ""}`}${quotedTotal ? `<p style="margin:0 0 16px"><strong>Tarif relevé${returnDeparture ? " aller-retour" : ""} (indicatif) :</strong> ${escapeHtml(quotedTotal)}</p>` : ""}
<p style="margin:0 0 8px"><strong>Et maintenant ?</strong></p>
<ol style="margin:0 0 16px;padding-left:20px;line-height:1.6">
<li>Un conseiller vérifie la disponibilité et le tarif auprès de la compagnie.</li>
<li>Il vous contacte pour confirmer le prix définitif et les conditions.</li>
<li>Aucun paiement n’est demandé avant cette confirmation.</li>
</ol>
<p style="margin:0 0 16px;font-size:13px;color:#475569">Le tarif affiché sur le site est indicatif : il peut évoluer jusqu’à la confirmation. Cette demande n’est pas un billet.</p>
<p style="margin:0 0 12px"><a href="${trackHref}" style="display:inline-block;background:#071a36;color:#ffffff;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:bold">Suivre ma réservation et renseigner les passeports</a></p>
<p style="margin:0 0 20px"><a href="${whatsappHref}" style="display:inline-block;background:#16a34a;color:#ffffff;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:bold">Suivre ma demande sur WhatsApp</a></p>
<p style="margin:0;font-size:12px;color:#94a3b8">3M TRAVEL AGENCY · Yaoundé · hello@3mtravelagency.com. Vous recevez ce message parce qu’une demande a été envoyée avec cette adresse ; si ce n’est pas vous, ignorez-le.</p>
</div>`;
  return { subject, html };
}
