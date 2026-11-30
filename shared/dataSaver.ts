/**
 * Mode « économie de données » : pour les petites connexions et les forfaits limités.
 * Préférence du visiteur : « auto » (suit le réglage d'économie de données de l'appareil ou une connexion 2G), « on » ou « off ».
 * Fonctions pures, partagées navigateur et tests.
 */
export type DataSaverPreference = "auto" | "on" | "off";
export const DATA_SAVER_KEY = "data-saver-preference";

export const isDataSaverPreference = (value: string | null | undefined): value is DataSaverPreference => value === "auto" || value === "on" || value === "off";

export type ConnectionInfo = { saveData?: boolean; effectiveType?: string } | null | undefined;

/** Connexion qui justifie d'économiser : réglage d'économie de données de l'appareil, ou réseau 2G / très lent. */
export function isConstrainedConnection(connection: ConnectionInfo): boolean {
  if (!connection) return false;
  return connection.saveData === true || /^(slow-)?2g$/i.test(connection.effectiveType ?? "");
}

/** Le mode est-il actif ? « auto » suit la connexion ; un choix explicite l'emporte toujours. */
export function resolveDataSaver(preference: DataSaverPreference, connection: ConnectionInfo): boolean {
  if (preference === "on") return true;
  if (preference === "off") return false;
  return isConstrainedConnection(connection);
}

export const DATA_SAVER_LABELS: Record<DataSaverPreference, string> = { auto: "Automatique", on: "Activé", off: "Désactivé" };
