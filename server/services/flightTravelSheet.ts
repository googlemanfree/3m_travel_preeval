import { jsPDF } from "jspdf";
import { applyLetterhead, letterheadLayout, type LetterheadOptions } from "../../shared/brandLetterhead";
import { baggageLines, itinerarySteps, mergeBaggage, publicLeg, type ItineraryLeg } from "../../shared/flightItinerary";
import { cabinLabelFr, describeFlightLeg, stopsLabelFr } from "../../shared/flightLegDisplay";
import { FLIGHT_UPDATE_LABELS, currentFlightInfo, flightUpdateLine, type FlightLegKey, type FlightUpdate } from "../../shared/flightUpdates";
import { loadBrandLogoSync } from "../utils/brandLogo";
import { extractTravelers } from "../../shared/flightTravelerCheck";

/**
 * Carte de voyage : jointe à l'e-mail d'émission et téléchargeable depuis le suivi une fois le paiement confirmé. Elle reprend ce que
 * l'agence sait avec certitude (trajet, escales, voyageurs, référence de réservation, terminal relevé) et des vérifications à faire.
 * Ce n'est PAS le billet : le document de la compagnie fait foi. Aucun horaire d'enregistrement ni règle de bagages n'y est inventé.
 */

export type TravelSheetInput = {
  requestRef: string; pnrReference: string | null; flightData: unknown; passengerData: unknown; issuedAt: Date;
  /** false : paiement confirmé mais billet pas encore émis (dit en toutes lettres sur la carte). */
  issued?: boolean;
  updates?: FlightUpdate[];
};

export type SheetLeg = { key: FlightLegKey; title: string; route: string; when: string; flight: string; details: string; leg: ItineraryLeg };

export function sheetLegs(flightData: unknown): SheetLeg[] {
  const outbound = publicLeg(flightData) ?? {};
  const raw = flightData && typeof flightData === "object" ? (flightData as Record<string, unknown>).returnFlight : null;
  const inbound = raw && typeof raw === "object" && Object.keys(raw).length > 0 ? publicLeg(raw) : null;
  const describe = (key: FlightLegKey, title: string, leg: ItineraryLeg): SheetLeg => {
    const text = describeFlightLeg(leg);
    return {
      key, title, leg,
      route: `${leg.originCity || leg.origin || "Départ à confirmer"} → ${leg.destinationCity || leg.destination || "Arrivée à confirmer"}`,
      when: text.when,
      flight: [leg.airline?.name || "Compagnie à confirmer", leg.flightNumber].filter(Boolean).join(" "),
      details: [stopsLabelFr(leg.stops), leg.duration ? `durée ${leg.duration}` : ""].filter(Boolean).join(" · "),
    };
  };
  return [describe("outbound", "Aller", outbound), ...(inbound ? [describe("inbound", "Retour", inbound)] : [])];
}

/** Les polices de base de jsPDF n'ont pas la flèche : elle sortait en caractères illisibles. */
const plain = (value: string): string => value.replace(/\s*→\s*/g, " - ").replace(/[\u202f\u00a0]/g, " ");

const NAVY = [7, 26, 54] as const;
const GOLD = [138, 90, 18] as const;
const INK = [31, 41, 55] as const;
const MUTED = [71, 85, 105] as const;
const LEFT = 18;
const RIGHT = 192;

export function createTravelSheetPdf(input: TravelSheetInput): Buffer {
  const pdf = new jsPDF({ unit: "mm", format: "a4" });
  const logo = loadBrandLogoSync();
  const issued = input.issued !== false;
  const updates = input.updates ?? [];
  const letterhead: LetterheadOptions = {
    logoDataUri: logo?.dataUri,
    logoFormat: logo?.format,
    documentKind: "Carte de voyage",
    reference: input.requestRef,
    dateLabel: input.issuedAt.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Douala" }),
  };
  const layout = letterheadLayout(letterhead);
  let y = layout.firstPageTop + 2;
  const room = (needed: number) => {
    if (y + needed <= layout.contentBottom) return;
    pdf.addPage();
    y = layout.nextPageTop + 4;
  };
  const write = (value: string, options: { size?: number; bold?: boolean; color?: readonly [number, number, number]; x?: number; width?: number; gap?: number } = {}) => {
    const size = options.size ?? 9.5;
    const x = options.x ?? LEFT;
    pdf.setFont("helvetica", options.bold ? "bold" : "normal");
    pdf.setFontSize(size);
    const rows = pdf.splitTextToSize(plain(value), options.width ?? RIGHT - x) as string[];
    const height = rows.length * size * 0.42;
    room(height + 1);
    pdf.setFont("helvetica", options.bold ? "bold" : "normal");
    pdf.setFontSize(size);
    pdf.setTextColor(...(options.color ?? INK));
    pdf.text(rows, x, y);
    y += height + (options.gap ?? 1);
  };

  // Talon : la référence demandée au comptoir de la compagnie, ou l'état exact tant que le billet n'est pas émis.
  pdf.setFillColor(...NAVY);
  pdf.roundedRect(LEFT, y, RIGHT - LEFT, 17, 2, 2, "F");
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(8.5);
  pdf.setTextColor(239, 211, 138);
  pdf.text(issued ? "Référence de réservation (PNR)" : "Paiement confirmé", LEFT + 5, y + 6);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(issued && input.pnrReference ? 15 : 11);
  pdf.setTextColor(255, 255, 255);
  pdf.text(issued ? (input.pnrReference ? plain(input.pnrReference).slice(0, 40) : "À consulter sur le billet de la compagnie") : "Billet en cours d’émission : cette carte n’est pas un billet.", LEFT + 5, y + 13);
  y += 25;

  const legs = sheetLegs(input.flightData);
  for (const item of legs) {
    room(30);
    write(`Vol ${item.title.toLowerCase()}`.toUpperCase(), { size: 8, bold: true, color: GOLD, gap: 1.5 });
    write(item.route, { size: 13, bold: true, color: NAVY, gap: 1 });
    write(item.when, { bold: true });
    write([item.flight, item.details].filter(Boolean).join(" · "), { color: MUTED, gap: 1.5 });

    const info = currentFlightInfo(updates, item.key);
    const latest = updates.find((update) => update.leg === item.key);
    if (latest) {
      const line = flightUpdateLine({ kind: latest.kind, date: info.date, time: info.time, terminal: info.terminal });
      const checked = new Date(latest.publishedAt).toLocaleString("fr-FR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Douala" });
      write(`${FLIGHT_UPDATE_LABELS[latest.kind]}${line ? `. ${line}` : ""} (relevé le ${checked}, heure de Yaoundé)`, { bold: true, color: latest.kind === "cancelled" || latest.kind === "delayed" ? [153, 27, 27] : NAVY, gap: 1.5 });
    }

    const steps = itinerarySteps(item.leg);
    if (steps.length > 1) {
      for (const step of steps) {
        room(9);
        if (step.type === "flight") {
          pdf.setFillColor(...NAVY);
          pdf.circle(LEFT + 1.5, y - 1, 1, "F");
          write(`${step.departure}  ${step.from}  →  ${step.arrival}  ${step.to}`, { x: LEFT + 6, size: 9, gap: 0.6 });
          write([step.carrier, ...step.notes].join(" · "), { x: LEFT + 6, size: 8, color: MUTED, gap: 1.4 });
        } else {
          pdf.setDrawColor(184, 137, 44);
          pdf.setLineWidth(0.5);
          pdf.circle(LEFT + 1.5, y - 1, 1, "S");
          write(`Escale à ${step.place} : ${step.duration} d’attente`, { x: LEFT + 6, size: 9, color: GOLD, gap: 1.6 });
        }
      }
    }
    y += 1.5;
    pdf.setDrawColor(228, 220, 203);
    pdf.setLineWidth(0.3);
    pdf.line(LEFT, y, RIGHT, y);
    y += 6;
  }

  const travelers = extractTravelers(input.passengerData);
  const baggage = mergeBaggage(legs[0].leg.baggage, legs[1]?.leg.baggage, legs.length > 1);
  room(24);
  write("VOYAGEURS ET BAGAGES", { size: 8, bold: true, color: GOLD, gap: 1.5 });
  write(travelers.length > 0 ? travelers.map((traveler) => traveler.fullName || "Nom à confirmer").join(", ") : "Voir le billet de la compagnie.", { bold: true });
  write(`Classe : ${cabinLabelFr(legs[0].leg.cabinClass)}`);
  write(`${baggageLines(baggage).map((line) => `${line.label} : ${line.value}`).join(" · ")}. Le billet de la compagnie fait foi.`, { gap: 4 });

  room(38);
  write("AVANT DE PARTIR", { size: 8, bold: true, color: GOLD, gap: 1.8 });
  for (const reminder of [
    "Passeport : valide pour tout le voyage, avec le même nom que sur le billet.",
    "Visa : vérifiez les conditions d’entrée de la destination et de chaque escale.",
    "Enregistrement et bagages : heure limite, poids et nombre de bagages sur le site de la compagnie.",
    "Horaire et terminal : revérifiez-les auprès de la compagnie avant de partir pour l’aéroport.",
  ]) {
    room(6);
    pdf.setDrawColor(...NAVY);
    pdf.setLineWidth(0.3);
    pdf.rect(LEFT, y - 2.8, 3, 3);
    write(reminder, { x: LEFT + 6, gap: 1.8 });
  }
  write("Heures locales de chaque aéroport. Cette carte est un récapitulatif : le billet ou e-ticket de la compagnie fait foi.", { size: 8, color: MUTED });

  applyLetterhead(pdf, letterhead);
  return Buffer.from(pdf.output("arraybuffer"));
}

/** Pièce jointe prête pour `sendEmail` ; null si la carte n'a pas pu être générée (l'e-mail part alors sans elle). */
export function travelSheetAttachment(input: TravelSheetInput): { filename: string; content: Buffer; contentType: string } | null {
  try {
    return { filename: `Carte-de-voyage-${input.requestRef}.pdf`, content: createTravelSheetPdf(input), contentType: "application/pdf" };
  } catch (error) {
    console.error("[TravelSheet] generation failed", { requestRef: input.requestRef, error });
    return null;
  }
}
