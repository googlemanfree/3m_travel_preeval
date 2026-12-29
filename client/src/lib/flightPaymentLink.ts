/**
 * Accès à la page de paiement d'un vol. L'adresse e-mail prouve que la réservation appartient au client : elle est gardée dans
 * l'onglet (sessionStorage) plutôt que dans l'adresse de la page, qui finit dans l'historique et les outils de mesure.
 */
const keyOf = (requestId: number) => `3m-flight-payment-${requestId}`;

export function rememberPaymentEmail(requestId: number, email: string): boolean {
  try {
    sessionStorage.setItem(keyOf(requestId), email.trim());
    return true;
  } catch {
    return false;
  }
}

export function recallPaymentEmail(requestId: number): string {
  try {
    return sessionStorage.getItem(keyOf(requestId)) ?? "";
  } catch {
    return "";
  }
}

/** Adresse de la page de paiement ; l'e-mail n'y figure que si l'onglet ne peut rien retenir (navigation privée stricte). */
export function flightPaymentHref(requestId: number, email: string): string {
  return rememberPaymentEmail(requestId, email) ? `/payment/flight/${requestId}` : `/payment/flight/${requestId}?email=${encodeURIComponent(email.trim())}`;
}
