/** Types de l'index léger de l'accueil (sans dépendance vers le catalogue complet). */
export type HomeProcedureIndexEntry = { id: string; name: string; flag: string; visaType: "travail" | "etudes" | "visiteur" };
export type HomeCatalogueIndex = {
  procedures: HomeProcedureIndexEntry[];
  stats: { documentedProcedureCount: number; evisaFicheCount: number; ficheCount: number; destinationCount: number; documentedDestinationCount: number };
  destinationProcedureIds: Record<string, string>;
};
