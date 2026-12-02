/**
 * État du second protocole d'accord (N°02) d'un dossier en ligne, pour l'écran « Reçu et protocole d'accord ».
 * Il se propose seulement quand le paiement est confirmé ET que le Protocole N°01 est signé ; ensuite il attend la signature du candidat.
 * Fonction pure : le serveur lit le dossier, ce module décide de l'état à afficher.
 */
export type SecondProtocolStep = "blocked" | "can_activate" | "awaiting_signature" | "signed";

export type SecondProtocolReadinessInput = {
  paymentConfirmed: boolean;
  protocolOneSigned: boolean;
  readyAt: string | null;
  employer: string | null;
  position: string | null;
  signed: boolean;
  signedAt: string | null;
};

export type SecondProtocolReadiness = {
  step: SecondProtocolStep;
  missing: string[];
  readyAt: string | null;
  employer: string | null;
  position: string | null;
  signedAt: string | null;
};

export function describeSecondProtocolReadiness(input: SecondProtocolReadinessInput): SecondProtocolReadiness {
  const base = { readyAt: input.readyAt, employer: input.employer, position: input.position, signedAt: input.signedAt };
  if (input.signed) return { ...base, step: "signed", missing: [] };
  const missing: string[] = [];
  if (!input.paymentConfirmed) missing.push("Le paiement des frais d'ouverture doit être confirmé.");
  if (!input.protocolOneSigned) missing.push("Le Protocole N°01 doit être signé par le candidat.");
  if (missing.length > 0) return { ...base, step: "blocked", missing };
  return { ...base, step: input.readyAt ? "awaiting_signature" : "can_activate", missing: [] };
}
