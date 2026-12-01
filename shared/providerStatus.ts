/**
 * État unique affiché pour le fournisseur de tarifs aériens.
 * Évite la contradiction « Clé non configurée » / « Clé serveur : configurée » : tant qu'aucune recherche
 * n'a eu lieu, l'état mémorisé est « not_configured » par défaut, alors que la clé peut bien être présente.
 */
export type ProviderApiStatus = "not_configured" | "live" | "live_no_results" | "quota_limited" | "error" | "simulation";
export type ProviderDisplayState = ProviderApiStatus | "untested";

export function providerDisplayState(apiStatus: string, keyConfigured: boolean): ProviderDisplayState {
  if (apiStatus === "not_configured") return keyConfigured ? "untested" : "not_configured";
  return apiStatus as ProviderDisplayState;
}
