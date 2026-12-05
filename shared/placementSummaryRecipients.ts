import { resolveProcedureKind } from "./procedureKind";

/** À qui la fiche est remise : elle ne reprend pas les mêmes rubriques ni dans le même ordre pour un employeur, un établissement, une agence de placement ou un autre destinataire. */
export const SUMMARY_RECIPIENTS = ["employeur", "admission", "placement", "autre"] as const;
export type SummaryRecipient = (typeof SUMMARY_RECIPIENTS)[number];
export const SUMMARY_RECIPIENT_LABELS: Record<SummaryRecipient, string> = {
  employeur: "Employeur",
  admission: "Admission (établissement)",
  placement: "Agence de placement",
  autre: "Autre destinataire",
};

/** Destinataire proposé d'après la procédure du dossier (études → admission, travail → employeur, le reste → autre). L'administrateur peut le changer. */
export function recipientFromProcedure(procedure?: string | null): SummaryRecipient {
  const kind = resolveProcedureKind(procedure);
  return kind === "etudes" ? "admission" : kind === "travail" ? "employeur" : "autre";
}


/** Partie de la fiche utile pour contrôler sa complétude (l'écran administrateur et le PDF partagent la même règle). */
export type RecipientDraftShape = {
  recipient?: SummaryRecipient;
  procedure: string;
  objective?: string;
  headline?: string;
  experiences?: string[];
  education?: string[];
  skills?: string[];
  availability?: string;
  documents: Array<{ type: string; status: string }>;
};

/** Ce qu'un destinataire s'attend à trouver : sert à avertir l'administrateur avant validation (jamais à bloquer). */
const RECIPIENT_EXPECTATIONS: Record<SummaryRecipient, { fields: Array<{ key: "objective" | "headline" | "experiences" | "education" | "skills" | "availability"; label: string }>; documents: string[] }> = {
  employeur: { fields: [{ key: "objective", label: "Poste visé" }, { key: "experiences", label: "Parcours professionnel" }, { key: "skills", label: "Compétences" }, { key: "availability", label: "Disponibilité" }], documents: ["CV"] },
  admission: { fields: [{ key: "objective", label: "Projet d'études (formation visée)" }, { key: "education", label: "Parcours scolaire et diplômes" }, { key: "availability", label: "Rentrée souhaitée" }], documents: ["Diplôme", "Relevé de notes"] },
  placement: { fields: [{ key: "objective", label: "Objectif de placement" }, { key: "experiences", label: "Parcours professionnel" }, { key: "skills", label: "Compétences" }, { key: "availability", label: "Disponibilité et mobilité" }], documents: ["CV", "Passeport"] },
  autre: { fields: [{ key: "objective", label: "Objet de la fiche" }], documents: [] },
};

/** Rubriques et pièces que le destinataire choisi attend et que la fiche ne contient pas encore. */
export function summaryMissingForRecipient(draft: RecipientDraftShape): { fields: string[]; documents: string[] } {
  const expectations = RECIPIENT_EXPECTATIONS[draft.recipient ?? recipientFromProcedure(draft.procedure)];
  const filled = (key: (typeof expectations.fields)[number]["key"]) => {
    const value = (draft as Record<string, unknown>)[key];
    return Array.isArray(value) ? value.length > 0 : typeof value === "string" && value.trim().length > 0;
  };
  return {
    fields: expectations.fields.filter((field) => !filled(field.key)).map((field) => field.label),
    documents: expectations.documents.filter((type) => !draft.documents.some((document) => document.type === type && document.status === "Validé")),
  };
}

