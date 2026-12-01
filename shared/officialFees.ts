/**
 * Montants officiels affichés avec leur date de vérification et leur source. Un montant officiel sans date ni source ne s'affiche pas ;
 * au-delà de 6 mois, la date de vérification est signalée comme ancienne.
 */
export type OfficialAmount = { label: string; amountEur: number; verifiedOn: string; sourceLabel: string; sourceUrl: string };

/** Visa Schengen (type C), adulte : 90 EUR depuis le 11 juin 2024 (règlement délégué (UE) 2024/1415). Enfants de 6 à 11 ans : 45 EUR ; moins de 6 ans : gratuit. */
export const SCHENGEN_C_FEE: OfficialAmount & { childEur: number; effectiveFrom: string } = {
  label: "Visa Schengen C (court séjour), adulte",
  amountEur: 90,
  childEur: 45,
  effectiveFrom: "2024-06-11",
  verifiedOn: "2026-12-01",
  sourceLabel: "Règlement délégué (UE) 2024/1415 de la Commission ; pages des ministères des Affaires étrangères (Allemagne, Finlande, France)",
  sourceUrl: "https://www.auswaertiges-amt.de/en/-/2658682",
};

export const SCHENGEN_C_FEE_LABEL = `${SCHENGEN_C_FEE.amountEur} EUR (visa Schengen C adulte — barème UE depuis le 11 juin 2024)`;
export const SCHENGEN_C_FEE_NOTE = "Barème Schengen UE (adulte 90 EUR, enfant de 6 à 11 ans 45 EUR, gratuit avant 6 ans) ; confirmez sur le portail officiel du pays (montant vérifié le 1er décembre 2026).";

export function isOfficialAmountComplete(amount: Pick<OfficialAmount, "verifiedOn" | "sourceLabel" | "sourceUrl">): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(amount.verifiedOn) && amount.sourceLabel.trim().length > 0 && /^https:\/\//.test(amount.sourceUrl);
}

export function isVerificationStale(verifiedOn: string, now = new Date(), months = 6): boolean {
  const date = new Date(`${verifiedOn}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return true;
  const limit = new Date(date);
  limit.setUTCMonth(limit.getUTCMonth() + months);
  return limit.getTime() < now.getTime();
}
