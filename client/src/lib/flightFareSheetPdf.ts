import { formatDay, formatXaf, priceGaps, stopsText, type QuotedFlight } from "@/data/flightQuote";

export type FlightFareSheet = { options: QuotedFlight[]; roundTrip: boolean; travelers: string; cabin: string; retrievedAt: string | null };

/** Lignes du relevé (sans flèche : les polices de base du PDF ne la contiennent pas). */
export function fareSheetRows({ options, roundTrip }: Pick<FlightFareSheet, "options" | "roundTrip">) {
  const gaps = priceGaps(options);
  return options.map((option, index) => ({
    title: `Option ${index + 1} : ${option.airline} ${option.flightNumber}`.trim(),
    trip: `${option.origin} - ${option.destination}, le ${formatDay(option.departureDate)}`,
    times: `Départ ${option.departureTime}, arrivée ${option.arrivalTime} · durée ${option.duration} · ${stopsText(option.stops)}`,
    price: `${formatXaf(option.totalPrice)}${roundTrip ? " aller-retour" : ""}`,
    gap: options.length < 2 ? "" : gaps[index] === 0 ? "Le moins cher des vols choisis" : `+ ${formatXaf(gaps[index])}`,
  }));
}

/** Relevé des tarifs choisis, à partager avec un proche. Ce n'est ni un devis ferme, ni une réservation, et le document le dit. */
export async function downloadFlightFareSheet(sheet: FlightFareSheet): Promise<void> {
  const [{ jsPDF }, { applyLetterhead, letterheadLayout }, { loadClientBrandLogo }] = await Promise.all([import("jspdf"), import("@shared/brandLetterhead"), import("@/lib/brandLogo")]);
  const pdf = new jsPDF({ unit: "mm", format: "a4" });
  const logo = await loadClientBrandLogo();
  const letterhead = { logoDataUri: logo?.dataUri, logoFormat: logo?.format, documentKind: "Relevé de tarifs indicatif", serviceFocus: "Billets d'avion" };
  const retrieved = sheet.retrievedAt ? new Date(sheet.retrievedAt) : null;
  const retrievedLabel = retrieved && !Number.isNaN(retrieved.getTime())
    ? `Tarifs relevés le ${retrieved.toLocaleDateString("fr-FR")} à ${retrieved.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })} auprès de Google Flights.`
    : "Tarifs relevés auprès de Google Flights.";
  let y = letterheadLayout(letterhead).firstPageTop + 4;
  pdf.setTextColor(16, 35, 63);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(10);
  pdf.text(retrievedLabel, 18, y);
  pdf.text(`Voyageurs : ${sheet.travelers} · Classe : ${sheet.cabin}`, 18, y + 6);
  y += 16;
  for (const row of fareSheetRows(sheet)) {
    pdf.setDrawColor(184, 137, 44);
    pdf.setLineWidth(0.8);
    pdf.line(18, y - 4, 18, y + 15);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(12);
    pdf.text(row.title, 23, y);
    pdf.text(row.price, 192, y, { align: "right" });
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(10);
    pdf.text(row.trip, 23, y + 6.5);
    if (row.gap) pdf.text(row.gap, 192, y + 6.5, { align: "right" });
    pdf.text(row.times, 23, y + 13);
    y += 28;
  }
  pdf.setFontSize(9.5);
  const notice = "Ce relevé n'est ni un devis ferme, ni une réservation, ni un billet. Prix en FCFA (1 euro = 655,957 FCFA), total pour les voyageurs demandés. Les tarifs d'avion changent sans préavis : un conseiller 3M TRAVEL AGENCY confirme le prix, les bagages, les conditions et la disponibilité avant toute réservation ou tout paiement.";
  pdf.text(pdf.splitTextToSize(notice, 174), 18, y);
  applyLetterhead(pdf, letterhead);
  pdf.save("releve-tarifs-vols-3m.pdf");
}
