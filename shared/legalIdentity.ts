/**
 * IDENTITÉ LÉGALE — SOURCE UNIQUE.
 * Toute mention de la société, de son immatriculation et de son ancienneté (site, mentions légales, politique de confidentialité,
 * conditions, À propos, e-mails, PDF, papier à en-tête, aperçus) vient d'ici, ou est contrôlée contre ce fichier par
 * server/identiteLegale.test.ts. Pour changer une mention légale : modifier CE fichier, puis régénérer le papier à en-tête
 * (docs/brand/v3, voir build-assets.py) et les formulaires PDF (scripts/generate-country-evaluation-forms.mts).
 */
export const LEGAL_IDENTITY = {
  /** Marque (nom commercial affiché au public). */
  brandName: "3M TRAVEL AGENCY",
  /** Dénomination sociale. */
  legalName: "3M GROUP SARL",
  /** Forme juridique, en abrégé et en toutes lettres. */
  legalForm: "SARL unipersonnelle",
  legalFormLong: "Société à responsabilité limitée unipersonnelle (SARL unipersonnelle)",
  /** Registre du Commerce et du Crédit Mobilier (OHADA). */
  rccm: "CM-NSI-01-2026-B13-01038",
  /** Numéro d'identifiant unique du contribuable. */
  niu: "M092618996818Q",
  country: "Cameroun",
  registryAuthority: "RCCM — Registre du Commerce et du Crédit Mobilier (OHADA), Cameroun",
  /** L'agence exerce depuis cette année : ses documents légaux ont été mis à jour, pas sa date de création. */
  activeSince: 2019,
} as const;

const { brandName, legalName, legalForm, rccm, niu, activeSince } = LEGAL_IDENTITY;

/**
 * Rappel « l'agence exerce depuis 2019 » à côté de l'identité légale. ACTIVÉ le 2026-12-09 sur demande expresse du dirigeant
 * (« l'agence existe depuis 2019, il doit être mentionné en pied de page et ailleurs »). Interrupteur unique : pied de page,
 * mentions légales, conditions, contact, à propos, vérifier l'agence, texte d'accueil indexé. Formulation volontairement limitée
 * à « exerce depuis 2019 » : le RCCM actuel date de 2026, on ne dit jamais « enregistrée depuis 2019 ».
 */
export const SHOW_SINCE_STATEMENT = true;

/** « 3M GROUP SARL (SARL unipersonnelle) » : le capital social n'est volontairement affiché nulle part. */
export const LEGAL_ENTITY = `${legalName} (${legalForm})`;
/** Version anglaise (pages /en). */
export const LEGAL_ENTITY_EN = `${legalName} (single-member limited company, SARL unipersonnelle)`;
/** Ligne d'identification complète (pied de page, PDF, mentions). */
export const LEGAL_LINE = `${LEGAL_ENTITY} · RCCM : ${rccm} · NIU : ${niu}`;
/** Forme compacte pour les pieds d'e-mails et de documents : « 3M TRAVEL AGENCY — RCCM CM-… | NIU : M… ». */
export const LEGAL_FOOTER_FR = `${brandName} — ${legalName} · RCCM ${rccm} | NIU : ${niu}`;
export const LEGAL_IDS_FR = `RCCM ${rccm} · NIU ${niu}`;
/** La marque publique appartient à la société : formulation unique pour l'accueil, le bandeau et le pied de page. */
export const BRAND_OWNERSHIP_FR = `${brandName} appartient à ${legalName}.`;
export const BRAND_OWNERSHIP_EN = `${brandName} belongs to ${legalName}.`;

/** Rappel d'ancienneté, à afficher partout où l'identité légale est présentée. */
export const SINCE_SHORT_FR = SHOW_SINCE_STATEMENT ? `Agence en activité depuis ${activeSince} · documents légaux mis à jour` : "";
export const SINCE_SHORT_EN = SHOW_SINCE_STATEMENT ? `Agency operating since ${activeSince} · legal documents updated` : "";
export const SINCE_STATEMENT_FR = SHOW_SINCE_STATEMENT ? `${brandName} exerce depuis ${activeSince}. Ses documents légaux ont été mis à jour : ${legalName} (${legalForm}), RCCM ${rccm}, NIU ${niu}.` : "";
export const SINCE_STATEMENT_EN = SHOW_SINCE_STATEMENT ? `${brandName} has been operating since ${activeSince}. Its legal documents have been updated: ${legalName} (single-member limited company, SARL unipersonnelle), RCCM ${rccm}, tax ID (NIU) ${niu}.` : "";

/** Anciennes mentions, interdites partout (sauf mention historique validée) : contrôlées par server/identiteLegale.test.ts. */
export const FORBIDDEN_LEGACY_MENTIONS = ["RC/YAO/2019/A/2567"] as const;
