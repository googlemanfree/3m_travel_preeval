import { TRPCError } from "@trpc/server";
import { and, eq, isNull, sql } from "drizzle-orm";
import { agencyDossiers, evaluations } from "../../drizzle/schema";
import { cases } from "../../drizzle/caseTrackingSchema";
import { getDb } from "../db";
import { evaluationEmailMatches } from "./evaluationEmail";

/**
 * Règle « évaluation d'abord » : tant qu'un candidat n'a ni évaluation envoyée ni évaluation déclarée et
 * validée, l'espace candidat ferme les onglets Dossier et Documents (EvaluationSpace.tsx, `evaluationRequired`).
 * Ce contrôle applique la même règle côté serveur aux actions d'écriture du candidat : la fermeture des onglets
 * seule se contourne par un appel direct à l'API.
 *
 * Exception : un dossier ouvert par l'équipe (dossier physique importé en agence, ou dossier opérationnel 360
 * rattaché au compte). L'équipe instruit déjà la procédure et y dépose des pièces : fermer l'onglet Documents
 * cachait au client les documents que l'agence venait de lui transmettre (ex. documents fiscaux d'un dossier
 * Belgique études rattaché à un compte existant resté « not_declared »).
 *
 * Même condition que l'écran : aucune évaluation ET déclaration ni validée ni en attente de validation
 * ET aucun dossier ouvert par l'équipe.
 */
export const EVALUATION_FIRST_MESSAGE =
  "Complétez d’abord votre évaluation : elle est nécessaire avant de déposer des documents ou d’activer votre dossier. Rendez-vous dans l’onglet « Évaluation » de votre espace.";

export type EvaluationDeclarationStatus = "not_declared" | "pending_validation" | "validated" | "refused";

export function evaluationFirstGateActive(input: {
  declarationStatus: EvaluationDeclarationStatus | string | null | undefined;
  hasEvaluation: boolean;
  /** Dossier agence ou dossier opérationnel ouvert par l'équipe pour ce compte. */
  teamOpenedDossier?: boolean;
}): boolean {
  if (input.hasEvaluation || input.teamOpenedDossier) return false;
  return input.declarationStatus === "not_declared" || input.declarationStatus === "refused";
}

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

/** Vrai si l'équipe a ouvert un dossier pour ce compte : dossier agence (même e-mail) ou dossier opérationnel rattaché. */
export async function hasTeamOpenedDossier(db: Db, candidate: { id?: number | null; email: string }): Promise<boolean> {
  const email = String(candidate.email || "").trim().toLowerCase();
  if (email) {
    const [agency] = await db
      .select({ id: agencyDossiers.id })
      .from(agencyDossiers)
      .where(and(sql`LOWER(TRIM(${agencyDossiers.email})) = ${email}`, isNull(agencyDossiers.deletedAt)))
      .limit(1);
    if (agency) return true;
  }
  if (candidate.id) {
    const [operational] = await db.select({ id: cases.id }).from(cases).where(eq(cases.candidateId, candidate.id)).limit(1);
    if (operational) return true;
  }
  return false;
}

/** Lève FORBIDDEN si le candidat n'a pas encore fait son évaluation (et qu'aucun dossier n'a été ouvert par l'équipe). */
export async function assertEvaluationCompleted(candidate: { id?: number | null; email: string; evaluationDeclarationStatus?: string | null }): Promise<void> {
  // Déclaration validée ou en attente : pas de lecture en base nécessaire.
  if (candidate.evaluationDeclarationStatus === "validated" || candidate.evaluationDeclarationStatus === "pending_validation") return;
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Base de données indisponible." });
  const [existing] = await db.select({ id: evaluations.id }).from(evaluations).where(evaluationEmailMatches(candidate.email)).limit(1);
  if (!evaluationFirstGateActive({ declarationStatus: candidate.evaluationDeclarationStatus, hasEvaluation: Boolean(existing) })) return;
  if (await hasTeamOpenedDossier(db, candidate)) return;
  throw new TRPCError({ code: "FORBIDDEN", message: EVALUATION_FIRST_MESSAGE });
}
