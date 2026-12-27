/**
 * Rôles d'équipe du back-office : conseiller, vérificateur, direction.
 *
 * Le rôle technique des comptes reste unique (`admin_accounts.role = "admin"`, voir adminCommonRole.test.ts) : le rôle d'équipe
 * est une couche de permissions à part, gardée dans la table admin_team_roles. Un compte SANS rôle d'équipe garde exactement
 * les accès d'aujourd'hui (« Non attribué ») : rien ne change tant que la direction n'a pas attribué de rôle.
 * Le super administrateur (adresse de direction) est toujours « direction » et seul lui peut attribuer les rôles.
 */
export const ADMIN_TEAM_ROLES = ["conseiller", "verificateur", "direction"] as const;
export type AdminTeamRole = (typeof ADMIN_TEAM_ROLES)[number];

export const ADMIN_TEAM_ROLE_LABELS: Record<AdminTeamRole, string> = {
  conseiller: "Conseiller",
  verificateur: "Vérificateur",
  direction: "Direction",
};

export const ADMIN_TEAM_ROLE_DESCRIPTIONS: Record<AdminTeamRole, string> = {
  conseiller: "Suit les dossiers, échange avec les candidats et enregistre les paiements. Ne valide pas les fiches envoyées aux employeurs.",
  verificateur: "Contrôle les pièces et valide les fiches synthèse avant envoi aux employeurs. Ne touche pas aux paiements.",
  direction: "Accès complet : exports, journal des accès, paiements et validation des fiches.",
};

export const ADMIN_PERMISSIONS = ["payments.manage", "profiles.approve", "data.export", "audit.read"] as const;
export type AdminPermission = (typeof ADMIN_PERMISSIONS)[number];

export const ADMIN_PERMISSION_LABELS: Record<AdminPermission, string> = {
  "payments.manage": "Enregistrer, annuler ou valider des paiements",
  "profiles.approve": "Valider une fiche synthèse et l'envoyer à un employeur",
  "data.export": "Exporter la liste des candidats ou le ZIP d'un dossier",
  "audit.read": "Consulter le journal d'audit et des accès",
};

/** Matrice par défaut. Les actions courantes (consulter, suivre, relancer, déposer des pièces) restent ouvertes à tous les rôles. */
export const ROLE_PERMISSIONS: Record<AdminTeamRole, readonly AdminPermission[]> = {
  conseiller: ["payments.manage"],
  verificateur: ["profiles.approve"],
  direction: ADMIN_PERMISSIONS,
};

/** `role` null = compte sans rôle d'équipe : accès inchangés (toutes les permissions). */
export function roleHasPermission(role: AdminTeamRole | null, permission: AdminPermission): boolean {
  if (role === null) return true;
  return ROLE_PERMISSIONS[role].includes(permission);
}

export const isAdminTeamRole = (value: unknown): value is AdminTeamRole => typeof value === "string" && (ADMIN_TEAM_ROLES as readonly string[]).includes(value);

/** Procédures protégées par une permission (chemin tRPC complet). */
export const PROCEDURE_PERMISSIONS: Record<string, AdminPermission> = {
  "adminPaymentLedger.saveTariffs": "payments.manage",
  "adminPaymentLedger.setTarget": "payments.manage",
  "adminPaymentLedger.addPayment": "payments.manage",
  "adminPaymentLedger.setRefundPolicy": "payments.manage",
  "adminPaymentLedger.voidPayment": "payments.manage",
  "adminCandidateManagement.approvePaymentReceipt": "payments.manage",
  "admin.cancelValidatedDossierPayment": "payments.manage",
  "visaPartners.adminSaveRateGrid": "payments.manage",
  "visaPartners.adminIssueInvoice": "payments.manage",
  "visaPartners.adminCancelInvoice": "payments.manage",
  "visaPartners.adminRecordPayment": "payments.manage",
  "visaPartners.adminVoidPayment": "payments.manage",
  "placementPortal.adminReviewCandidateSummary": "profiles.approve",
  "placementPortal.adminSubmitProfile": "profiles.approve",
  "adminCandidateManagement.exportCsv": "data.export",
  "adminAudit.list": "audit.read",
  "adminTeamRoles.accessLog": "audit.read",
};

/** Lectures sensibles inscrites au journal des accès (qui a ouvert quel dossier, quand). */
export const ACCESS_LOGGED_READS: Record<string, { action: string; resourceType: string; idField: string }> = {
  "admin.getCandidateDetails": { action: "candidate_file_opened", resourceType: "candidate", idField: "candidateId" },
  "adminPassportIdentity.get": { action: "passport_identity_viewed", resourceType: "candidate", idField: "candidateId" },
};

/** Une même lecture (compte × dossier × action) n'est inscrite qu'une fois par fenêtre : le journal reste lisible. */
export const ACCESS_LOG_WINDOW_MS = 15 * 60 * 1000;

export function permissionDeniedMessage(permission: AdminPermission, role: AdminTeamRole): string {
  return `Action réservée : « ${ADMIN_PERMISSION_LABELS[permission]} » n'est pas ouvert au rôle ${ADMIN_TEAM_ROLE_LABELS[role]}. Demandez à la direction.`;
}

export const ACCESS_ACTION_LABELS: Record<string, string> = {
  candidate_file_opened: "Fiche candidat ouverte",
  passport_identity_viewed: "Identité passeport consultée",
  dossier_export: "ZIP du dossier exporté",
  team_role_changed: "Rôle d'équipe modifié",
  permission_denied: "Action refusée (rôle)",
  tracking_link_issued: "Lien de suivi créé",
  tracking_link_revoked: "Lien de suivi révoqué",
};
