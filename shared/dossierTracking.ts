/**
 * « Où en est mon dossier ? » : vue PUBLIQUE, en lecture seule, d'un dossier, accessible par un lien privé (sans mot de passe).
 * Ne contient que ce qu'un client peut montrer à un proche : prénom, étape, ce qui reste à fournir, prochaine étape.
 * Jamais d'e-mail, de téléphone, de montant, de note interne, de score ni de nom de conseiller. Fonction pure.
 */
import { DOSSIER_STAGES, type DossierStage } from "./dossierStages";

export const TRACKING_LINK_DAYS = 90;
export const TRACKING_TOKEN_PATTERN = /^[A-Za-z0-9_-]{32}$/;

export type TrackingInput = {
  fullName: string;
  stage: DossierStage;
  destination?: string | null;
  visaType?: string | null;
  updatedAt?: Date | string | null;
  /** Pièces exigées pas encore reçues / à remplacer (intitulés lisibles). */
  missing?: string[];
  toReplace?: string[];
  /** Pièces déposées que l'agence n'a pas encore contrôlées. */
  pendingReview?: number;
};

export type TrackingStep = { id: DossierStage; label: string; state: "done" | "current" | "todo" };
export type TrackingView = {
  firstName: string;
  headline: string;
  nextStep: string;
  steps: TrackingStep[];
  missing: string[];
  toReplace: string[];
  pendingReview: number;
  project: string;
  lastUpdate: string | null;
};

const HEADLINE: Record<DossierStage, string> = {
  nouveau: "Votre dossier vient d’être ouvert.",
  evaluation: "Votre profil est en cours d’évaluation.",
  paiement: "Votre dossier attend l’ouverture officielle.",
  documents: "Nous rassemblons les pièces de votre dossier.",
  traitement: "Votre dossier est en cours de traitement.",
  approuve: "Bonne nouvelle : une décision favorable a été enregistrée.",
  refuse: "Une décision a été rendue sur votre dossier.",
};
const NEXT: Record<DossierStage, string> = {
  nouveau: "Un conseiller prend connaissance de votre dossier et vous contactera pour la suite.",
  evaluation: "Votre conseiller finalise l’évaluation de votre profil et vous envoie votre bilan.",
  paiement: "Votre conseiller vous explique comment ouvrir officiellement votre dossier.",
  documents: "Déposez les pièces manquantes dans votre espace client : nous les contrôlons ensuite.",
  traitement: "Votre conseiller suit votre dossier auprès des organismes concernés et vous informe de chaque étape.",
  approuve: "Votre conseiller vous explique les prochaines démarches à effectuer.",
  refuse: "Contactez votre conseiller : il vous expliquera la situation et les options possibles.",
};

const unique = (values: string[] | undefined) => Array.from(new Set((values ?? []).map((value) => value.trim()).filter(Boolean))).slice(0, 30);

/** Prénom + initiale du dernier nom (« Awa N. ») : assez pour que le client se reconnaisse, pas pour l'identifier à un tiers. */
export function publicFirstName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "";
  return parts.length === 1 ? parts[0] : `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.`;
}

export function buildTrackingView(input: TrackingInput): TrackingView {
  const normal = DOSSIER_STAGES.filter((stage) => stage.id !== "refuse");
  const currentIndex = input.stage === "refuse" ? normal.length - 1 : normal.findIndex((stage) => stage.id === input.stage);
  const steps: TrackingStep[] = normal.map((stage, index) => ({ id: stage.id, label: stage.label, state: index < currentIndex ? "done" : index === currentIndex ? "current" : "todo" }));
  const project = [input.visaType, input.destination].map((value) => (value ?? "").trim()).filter((value) => value && !/non sp[ée]cifi/i.test(value)).join(" · ");
  const updated = input.updatedAt ? new Date(input.updatedAt) : null;
  return {
    firstName: publicFirstName(input.fullName),
    headline: HEADLINE[input.stage],
    nextStep: NEXT[input.stage],
    steps,
    missing: unique(input.missing),
    toReplace: unique(input.toReplace),
    pendingReview: Math.max(0, Math.floor(input.pendingReview ?? 0)),
    project,
    lastUpdate: updated && !Number.isNaN(updated.getTime()) ? updated.toISOString() : null,
  };
}

export function buildTrackingMessage(input: { fullName: string; url: string }): string {
  const first = input.fullName.trim().split(/\s+/)[0] ?? "";
  return `${first ? `Bonjour ${first},` : "Bonjour,"}\n\nVous pouvez suivre l’avancement de votre dossier 3M TRAVEL AGENCY à tout moment, sans mot de passe :\n${input.url}\n\nCe lien est personnel : ne le partagez qu’avec une personne de confiance. Il expire dans ${TRACKING_LINK_DAYS} jours.\n\nL’équipe 3M TRAVEL AGENCY.`;
}
