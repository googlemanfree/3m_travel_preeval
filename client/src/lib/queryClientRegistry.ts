import type { QueryClient } from "@tanstack/react-query";

let registered: QueryClient | null = null;

/** Appelé une fois au démarrage (main.tsx) : permet aux écrans de connexion/déconnexion de vider le cache sans importer main. */
export function registerQueryClient(client: QueryClient): void {
  registered = client;
}

/**
 * Isolation des sessions : à chaque connexion ou déconnexion, TOUTES les données en cache de l'ancien compte
 * (réponses des requêtes, mutations) sont effacées. Rien de l'ancien compte ne peut rester affiché dans le même navigateur.
 */
export function clearAllClientCaches(): void {
  registered?.getQueryCache().clear();
  registered?.getMutationCache().clear();
}
