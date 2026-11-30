/**
 * Cockpit d'un dossier ACTIF (en ligne ou agence) : ce qui bloque, nommé précisément, avec l'onglet où le lever.
 * Fonction pure alimentée par la fiche déjà chargée (aucune requête de plus). Les comptes sans dossier ont leur propre cockpit (candidateCockpit.ts).
 */
export type CockpitTab = "overview" | "evaluation" | "documents" | "payments" | "messages" | "history";
export type CockpitState = "ok" | "todo" | "blocked";
export type CockpitItem = { key: string; label: string; state: CockpitState; detail: string; tab?: CockpitTab };

export type CockpitInput = {
  evaluationConfirmed: boolean;
  paymentConfirmed: boolean;
  /** null : pas de protocole à signer pour ce dossier. */
  protocolSigned: boolean | null;
  checklist: { total: number; missing: number; replace: number; received: number; verified: number; missingNames: string[]; replaceNames: string[] } | null;
  /** Pièces déposées dont le contrôle n'est pas fait. */
  pendingDocuments: number;
  guided: { canAdvance: boolean; reason: string; buttonLabel: string; focusTab?: string | null } | null;
  sla: { tone: string; label: string } | null;
  /** Verdict de la lecture du nom en tête du CV (absent : pas lu, pas de CV ou pas de consentement). */
  cvOwner?: { status: string; headerName: string | null } | null;
  /** Validité du passeport saisie par un agent (absent : pas de passeport déposé). « unentered » : déposé, date d'expiration pas encore saisie. */
  passport?: { status: "expired" | "too_short" | "ok" | "unknown" | "unentered"; message: string } | null;
};

const NAMES_SHOWN = 4;
const listNames = (names: string[]) => (names.length <= NAMES_SHOWN ? names.join(", ") : `${names.slice(0, NAMES_SHOWN).join(", ")} et ${names.length - NAMES_SHOWN} autre(s)`);
const asTab = (value: string | null | undefined): CockpitTab | undefined => (["overview", "evaluation", "documents", "payments", "messages", "history"] as const).find((tab) => tab === value);

export function buildDossierCockpit(input: CockpitInput): { items: CockpitItem[]; blockers: CockpitItem[]; done: number; total: number; percent: number } {
  const items: CockpitItem[] = [];
  items.push(input.evaluationConfirmed
    ? { key: "evaluation", label: "Évaluation", state: "ok", detail: "Remise et confirmée par le candidat." }
    : { key: "evaluation", label: "Évaluation", state: "todo", detail: "Pas encore confirmée par le candidat.", tab: "evaluation" });
  items.push(input.paymentConfirmed
    ? { key: "payment", label: "Paiement d’ouverture", state: "ok", detail: "Confirmé." }
    : { key: "payment", label: "Paiement d’ouverture", state: "blocked", detail: "À confirmer avant d’avancer les étapes.", tab: "payments" });
  if (input.protocolSigned !== null) {
    items.push(input.protocolSigned
      ? { key: "protocol", label: "Protocole N°01", state: "ok", detail: "Signé." }
      : { key: "protocol", label: "Protocole N°01", state: input.paymentConfirmed ? "blocked" : "todo", detail: "Pas encore signé par le client.", tab: "overview" });
  }
  const checklist = input.checklist;
  if (checklist && checklist.total > 0) {
    if (checklist.missing > 0) items.push({ key: "missing", label: "Pièces manquantes", state: "blocked", detail: `${checklist.missing} sur ${checklist.total} : ${listNames(checklist.missingNames)}.`, tab: "documents" });
    if (checklist.replace > 0) items.push({ key: "replace", label: "Pièces à remplacer", state: "blocked", detail: `${checklist.replace} : ${listNames(checklist.replaceNames)}.`, tab: "documents" });
    if (checklist.missing === 0 && checklist.replace === 0) items.push({ key: "pieces", label: "Pièces exigées", state: "ok", detail: `Les ${checklist.total} pièces de la procédure sont reçues.` });
  }
  if (input.cvOwner?.status === "mismatch") items.push({ key: "cv_owner", label: "CV du candidat", state: "blocked", detail: `Le CV déposé est au nom de « ${input.cvOwner.headerName ?? "une autre personne"} » : vérifiez qu'il ne s'agit pas du CV d'un autre client.`, tab: "documents" });
  else if (input.cvOwner?.status === "unknown") items.push({ key: "cv_owner", label: "CV du candidat", state: "todo", detail: "Le nom du candidat n'apparaît pas dans son CV : vérifiez qu'il s'agit bien de son CV.", tab: "documents" });
  else if (input.cvOwner?.status === "match") items.push({ key: "cv_owner", label: "CV du candidat", state: "ok", detail: "Le nom du CV correspond au dossier." });
  if (input.passport) {
    const passport = input.passport;
    if (passport.status === "expired") items.push({ key: "passport", label: "Passeport", state: "blocked", detail: passport.message, tab: "documents" });
    else if (passport.status === "too_short") items.push({ key: "passport", label: "Passeport", state: "todo", detail: passport.message, tab: "documents" });
    else if (passport.status === "ok") items.push({ key: "passport", label: "Passeport", state: "ok", detail: passport.message });
    else items.push({ key: "passport", label: "Passeport", state: "todo", detail: "Passeport déposé : saisissez sa date d'expiration pour contrôler sa validité (au moins 6 mois conseillés).", tab: "documents" });
  }
  if (input.pendingDocuments > 0) items.push({ key: "review", label: "Pièces à contrôler", state: "todo", detail: `${input.pendingDocuments} pièce(s) déposée(s) attendent votre contrôle.`, tab: "documents" });
  if (input.sla && /late|retard|overdue|danger|expired/i.test(`${input.sla.tone} ${input.sla.label}`)) items.push({ key: "sla", label: "Délai de l’étape", state: "blocked", detail: input.sla.label, tab: "history" });
  if (input.guided && !input.guided.canAdvance && input.guided.reason) items.push({ key: "next", label: "Étape suivante", state: "todo", detail: input.guided.reason, tab: asTab(input.guided.focusTab) });

  const checks = items.filter((item) => item.key !== "next");
  const done = checks.filter((item) => item.state === "ok").length;
  const total = checks.length;
  return { items, blockers: items.filter((item) => item.state !== "ok"), done, total, percent: total ? Math.round((done / total) * 100) : 100 };
}
