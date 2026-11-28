import React, { useEffect, useState } from "react";
import { BellRing, CheckCircle2, Circle, Clock, XCircle } from "lucide-react";
import { isEvaluationDeclarationComplete, type EvaluationDeclarationStatus } from "@shared/evaluationDeclaration";
import { procedureClientMessage, procedureTimelineLabels } from "@shared/procedureVocabulary";

/**
 * Timeline de progression du dossier — reflète le vrai statut fixé par
 * l'équipe admin (applications.dossierStatus), jamais une valeur fictive.
 * Regroupe les statuts détaillés du backend en étapes visuelles claires
 * pour le candidat, avec un message professionnel adapté à chacune.
 */

const STAGE_GROUPS = [
  {
    key: "evaluation",
    label: "Évaluation",
    icon: "🔍",
    statuses: ["nouveau", "en_evaluation", "bilan_envoye"],
  },
  {
    key: "paiement",
    label: "Ouverture du dossier",
    icon: "💳",
    statuses: ["en_attente_paiement", "paye"],
  },
  {
    key: "documents",
    label: "Collecte des pièces",
    icon: "📄",
    statuses: ["en_attente_documents", "documents_recus"],
  },
  {
    key: "soumission",
    label: "Soumission",
    icon: "📮",
    statuses: ["soumis_agences", "en_cours_recrutement"],
  },
  {
    key: "decision",
    label: "Décision finale",
    icon: "✅",
    statuses: ["contrat_obtenu", "visa_approuve", "refuse"],
  },
];

const STAGE_MESSAGES: Record<string, string> = {
  nouveau: "Votre dossier vient d'être créé. Notre équipe va bientôt l'examiner.",
  en_evaluation: "Nos experts analysent votre profil pour identifier la meilleure stratégie.",
  bilan_envoye: "Votre bilan d'évaluation est disponible — consultez-le dans votre espace.",
  en_attente_paiement: "Votre dossier attend l'ouverture officielle — finalisez votre paiement pour continuer.",
  paye: "Paiement confirmé ! Votre dossier est officiellement ouvert.",
  en_attente_documents: "Il est temps de nous transmettre vos documents pour avancer.",
  documents_recus: "Vos documents ont bien été reçus et sont en cours de vérification.",
  soumis_agences: "Votre dossier a été transmis pour la suite des démarches.",
  en_cours_recrutement: "Votre profil est activement en cours de traitement auprès de nos partenaires.",
  contrat_obtenu: "Excellente nouvelle — un contrat a été obtenu pour vous !",
  visa_approuve: "🎉 Félicitations ! Votre visa a été approuvé.",
  refuse: "Votre dossier n'a pas abouti cette fois. Notre équipe reste à votre disposition pour étudier les prochaines options.",
};

function getStageIndex(status: string, groups = STAGE_GROUPS): number {
  const idx = groups.findIndex((g) => g.statuses.includes(status));
  return idx === -1 ? 0 : idx;
}

/** Groupes de la frise : « Soumission » et « Décision » prennent le nom de la procédure (candidatures, dépôt, réponse du portail…). */
function groupsFor(procedure?: string | null) {
  const labels = procedureTimelineLabels(procedure);
  return STAGE_GROUPS.map((group) => (group.key === "soumission" ? { ...group, label: labels.submission } : group.key === "decision" ? { ...group, label: labels.decision } : group));
}

function getStageLabel(status: string, groups = STAGE_GROUPS): string {
  return groups.find((stage) => stage.statuses.includes(status))?.label || "Nouvelle étape";
}

function getSeenStatusKey(dossierKey: string): string {
  return `3m-travel:dossier-status-seen:${dossierKey}`;
}

export default function DossierProgressTimeline({
  dossierStatus,
  dossierKey = "default",
  evaluationDeclarationStatus = "not_declared",
  procedure = null,
}: {
  /** Procédure du dossier (« Luxembourg · Études ») : étapes et messages adaptés (admission, candidatures, dépôt…). */
  procedure?: string | null;
  dossierStatus: string;
  dossierKey?: string;
  evaluationDeclarationStatus?: EvaluationDeclarationStatus | null;
}) {
  const isRefused = dossierStatus === "refuse";
  const evaluationValidated = isEvaluationDeclarationComplete(evaluationDeclarationStatus);
  const groups = groupsFor(procedure);
  const currentStageIndex = getStageIndex(dossierStatus, groups);
  const currentStageLabel = getStageLabel(dossierStatus, groups);
  const message = evaluationDeclarationStatus === "pending_validation" && currentStageIndex === 0
    ? "Votre évaluation déclarée est en cours de vérification par notre équipe avant la suite du dossier."
    : evaluationDeclarationStatus === "refused" && currentStageIndex === 0
      ? "Un complément est nécessaire pour vérifier l’évaluation déclarée. Consultez la prochaine action indiquée par notre équipe."
    : evaluationValidated && currentStageIndex === 0
    ? "Votre évaluation a été vérifiée par notre équipe. Votre dossier peut poursuivre son traitement selon les étapes confirmées."
      : procedureClientMessage(dossierStatus, procedure) ?? (STAGE_MESSAGES[dossierStatus] || "Votre dossier progresse — nous vous tiendrons informé à chaque étape.");
  const [hasNewStage, setHasNewStage] = useState(false);

  useEffect(() => {
    const storageKey = getSeenStatusKey(dossierKey);
    try {
      const seenStatus = window.localStorage.getItem(storageKey);
      if (seenStatus === null) {
        window.localStorage.setItem(storageKey, dossierStatus);
        setHasNewStage(false);
      } else {
        setHasNewStage(seenStatus !== dossierStatus);
      }
    } catch {
      setHasNewStage(false);
    }
  }, [dossierKey, dossierStatus]);

  const markStageAsRead = () => {
    setHasNewStage(false);
    try {
      window.localStorage.setItem(getSeenStatusKey(dossierKey), dossierStatus);
    } catch {
      // localStorage may be unavailable in private browsing; the visual state still updates.
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
      <div className="flex flex-wrap items-start justify-between gap-3 mb-1">
        <div>
          <h3 className="text-lg font-bold text-gray-900">Suivi de votre dossier</h3>
          <p className="text-sm text-gray-500">Mis à jour en temps réel par notre équipe</p>
        </div>
        {hasNewStage && (
          <span
            role="status"
            aria-live="polite"
            className="inline-flex items-center gap-1.5 rounded-full bg-orange-100 px-3 py-1.5 text-xs font-bold text-orange-800"
          >
            <BellRing className="h-3.5 w-3.5" aria-hidden="true" />
            Nouvelle étape
          </span>
        )}
      </div>

      {hasNewStage && (
        <div
          role="alert"
          className="mb-6 mt-4 flex flex-col gap-3 rounded-xl border border-orange-200 bg-orange-50 p-4 text-sm text-orange-900 sm:flex-row sm:items-center sm:justify-between"
        >
          <p>
            Votre dossier vient d’avancer à l’étape <strong>{currentStageLabel}</strong>.
          </p>
          <button
            type="button"
            onClick={markStageAsRead}
            className="h-10 rounded-lg border border-orange-300 bg-white px-4 font-semibold text-orange-900 transition-colors hover:bg-orange-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
          >
            Marquer comme lu
          </button>
        </div>
      )}

      {/* Étapes */}
      <div className="flex items-start justify-between mb-6 relative">
        <div className="absolute top-5 left-0 right-0 h-0.5 bg-gray-200" style={{ zIndex: 0 }} />
        <div
          className="absolute top-5 left-0 h-0.5 bg-blue-600 transition-all duration-500"
          style={{ width: `${(currentStageIndex / (groups.length - 1)) * 100}%`, zIndex: 0 }}
        />
        {groups.map((stage, i) => {
          const isDone = i < currentStageIndex || (stage.key === "evaluation" && evaluationValidated);
          const isCurrent = i === currentStageIndex && !isDone;
          return (
            <div key={stage.key} className="flex flex-col items-center gap-2 relative z-10 flex-1">
              <div
                aria-label={stage.key === "evaluation" && evaluationValidated ? "Évaluation validée par l’équipe" : undefined}
                className={`w-10 h-10 rounded-full flex items-center justify-center text-lg border-2 transition-all ${
                  isRefused && isCurrent
                    ? "bg-red-50 border-red-400"
                    : isDone
                    ? "bg-blue-600 border-blue-600 text-white"
                    : isCurrent
                    ? "bg-blue-50 border-blue-600"
                    : "bg-white border-gray-200"
                }`}
              >
                {isRefused && isCurrent ? (
                  <XCircle className="w-5 h-5 text-red-500" />
                ) : isDone ? (
                  <CheckCircle2 className="w-5 h-5" />
                ) : isCurrent ? (
                  <Clock className="w-5 h-5 text-blue-600" />
                ) : (
                  <Circle className="w-5 h-5 text-gray-300" />
                )}
              </div>
              <span className={`text-xs text-center font-medium ${isCurrent ? "text-blue-700" : isDone ? "text-gray-700" : "text-gray-400"}`}>
                {stage.label}
              </span>
            </div>
          );
        })}
      </div>

      {/* Message professionnel adapté à l'étape */}
      <div className={`rounded-xl p-4 text-sm ${isRefused ? "bg-red-50 text-red-800 border border-red-100" : "bg-blue-50 text-blue-800 border border-blue-100"}`}>
        {message}
      </div>
    </div>
  );
}
