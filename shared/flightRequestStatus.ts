/** Statuts d'une réservation de vol tels que le client les lit (mêmes libellés que l'e-mail de changement de statut). */
export type FlightRequestStatus = "pending_review" | "assigned" | "needs_info" | "revalidated" | "awaiting_payment" | "issued" | "cancelled";

export const FLIGHT_STATUS_LABELS: Record<FlightRequestStatus, string> = {
  pending_review: "En cours de vérification",
  assigned: "Prise en charge par un conseiller",
  needs_info: "Informations complémentaires requises",
  revalidated: "Réservation revalidée",
  awaiting_payment: "En attente de paiement",
  issued: "Document de voyage disponible",
  cancelled: "Réservation annulée",
};

export const flightStatusLabel = (status: string | null | undefined): string => FLIGHT_STATUS_LABELS[status as FlightRequestStatus] ?? "Suivi en cours";

/** Un paiement est attendu du client quand le conseiller a revalidé le tarif ou attend le règlement. */
export const flightPaymentExpected = (status: string | null | undefined): boolean => status === "revalidated" || status === "awaiting_payment";

/** Tons d'affichage (classes Tailwind) : action attendue, terminé, annulé, en cours. */
export function flightStatusTone(status: string | null | undefined): string {
  if (flightPaymentExpected(status) || status === "needs_info") return "bg-amber-100 text-amber-900";
  if (status === "issued") return "bg-emerald-100 text-emerald-800";
  if (status === "cancelled") return "bg-slate-200 text-slate-700";
  return "bg-blue-100 text-blue-800";
}

/** Ce que le client doit savoir et faire maintenant, en une ou deux phrases ; aucune promesse de délai ni de tarif. */
export function flightNextStep(input: { status: string; clientValidated: boolean; travelersComplete: boolean }): string {
  const passports = !input.travelersComplete && input.status !== "issued" && input.status !== "cancelled" ? " Les passeports des voyageurs restent à renseigner : le nom du billet doit être celui du passeport." : "";
  switch (input.status) {
    case "cancelled": return "Cette réservation est annulée.";
    case "issued": return "Votre billet est émis : retrouvez-le dans l’e-mail de confirmation ou dans votre espace client.";
    case "needs_info": return `Le conseiller attend une information de votre part : répondez à son message ou écrivez-nous sur WhatsApp.${passports}`;
    case "revalidated":
    case "awaiting_payment":
      return input.clientValidated
        ? `Votre paiement est déclaré : l’agence vérifie sa réception, puis prépare l’émission du billet.${passports}`
        : `Le tarif est revalidé : réglez votre réservation, puis envoyez la preuve de paiement.${passports}`;
    default: return `Un conseiller vérifie la disponibilité et le tarif. Vous serez contacté avant tout paiement.${passports}`;
  }
}

export type FlightTimelineStep = { key: "received" | "quoted" | "payment" | "issued"; label: string; state: "done" | "current" | "todo" };

/**
 * Les quatre étapes que le client suit : demande reçue → tarif revalidé → paiement → billet émis. Calculées uniquement d'après le statut
 * enregistré ; aucune date ni aucun délai n'est annoncé. Une réservation annulée n'a pas d'étapes (null).
 */
export function flightTimeline(input: { status: string; clientValidated: boolean }): FlightTimelineStep[] | null {
  if (input.status === "cancelled") return null;
  const reached = input.status === "issued" ? 4 : input.status === "revalidated" || input.status === "awaiting_payment" ? (input.clientValidated ? 3 : 2) : 1;
  const labels: Array<[FlightTimelineStep["key"], string]> = [
    ["received", "Demande reçue"],
    ["quoted", "Tarif revalidé par un conseiller"],
    ["payment", input.status !== "issued" && input.clientValidated ? "Paiement déclaré, en cours de vérification" : "Paiement"],
    ["issued", "Billet émis"],
  ];
  return labels.map(([key, label], index) => ({
    key,
    label,
    state: input.status === "issued" || index + 1 < reached ? "done" : index + 1 === reached ? "current" : "todo",
  }));
}
