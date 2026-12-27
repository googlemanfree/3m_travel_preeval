/**
 * Cloche de l'administration : où mène chaque notification.
 *
 * Les alertes sont écrites par une trentaine de modules, chacun avec sa propre forme de `relatedId`
 * (« doc-12 », « evaluation_decision:40 », « deadline:online:7:3 », « 3M-FL-… »…). Ce module lit ces formes
 * et rend une destination unique : la fiche 360° d'un dossier, ou la section de l'administration qui traite la demande.
 * Aucune forme inconnue ne casse la cloche : on retombe sur la section qui correspond au type d'alerte.
 */

export type AdminNotificationType =
  | "new_evaluation"
  | "new_contact_message"
  | "new_document"
  | "payment_received"
  | "simulator_load_failed"
  | "evaluation_review_deadline"
  | string;

/** Référence de fiche 360° acceptée par /admin?open= (voir client/src/lib/openAndEvaluate.ts). */
export type DossierRef = `online_${number}` | `agency_${number}` | `account_${number}`;

export type AdminNotificationTarget =
  /** Fiche 360° d'un dossier connu. */
  | { kind: "dossier"; ref: DossierRef }
  /** Compte candidat : le serveur le remplace par son dossier le plus récent quand il en a un. */
  | { kind: "account"; accountId: number }
  /** Section de l'administration (onglet du tableau de bord ou page dédiée). */
  | { kind: "page"; href: string };

export type AdminNotificationLink = { href: string; label: string };

/** Préfixes des alertes « action du client » (server/services/clientActionAlert.ts) et des messages (candidateMessageAlert.ts). */
const ACCOUNT_PREFIXES = ["doc", "clarif", "passport", "paycode", "activation", "protocol2", "cinetpay", "msg", "processing"] as const;

const tab = (name: string) => `/admin?tab=${name}`;

/** Section par défaut quand la référence ne dit rien de plus précis. */
export function fallbackPageForType(type: AdminNotificationType, title = ""): string {
  const t = title.toLowerCase();
  if (/\bvol\b|réservation de vol/.test(t)) return tab("flights");
  if (t.includes("tourisme")) return tab("tourism");
  if (t.includes("assurance")) return "/admin/insurance-requests";
  if (t.includes("paiement manuel")) return tab("payments");
  if (t.includes("partenaire") || t.includes("convention")) return tab("partners");
  switch (type) {
    case "new_evaluation":
    case "evaluation_review_deadline":
      return tab("evaluation-review");
    case "new_document":
      return tab("documents");
    case "payment_received":
      return tab("payments");
    case "simulator_load_failed":
      return tab("simulator-health");
    default:
      return tab("inbox");
  }
}

/** Lecture pure de `relatedId` (aucun accès base). */
export function resolveAdminNotificationTarget(input: { type: AdminNotificationType; title?: string | null; relatedId?: string | null }): AdminNotificationTarget {
  const raw = String(input.relatedId ?? "").trim();
  const title = String(input.title ?? "");
  const page = (href: string): AdminNotificationTarget => ({ kind: "page", href });
  const dossier = (source: "online" | "agency" | "account", id: string): AdminNotificationTarget =>
    source === "account" ? { kind: "account", accountId: Number(id) } : { kind: "dossier", ref: `${source}_${Number(id)}` as DossierRef };

  if (!raw) return page(fallbackPageForType(input.type, title));

  let m: RegExpExecArray | null;
  // Références de dossier déjà au bon format (relances de solde : « online_12 », « agency_4 »).
  if ((m = /^(online|agency|account)_(\d{1,9})$/.exec(raw))) return dossier(m[1] as "online" | "agency" | "account", m[2]);
  // Échéances officielles : « deadline:online:12:<id> ».
  if ((m = /^deadline:(online|agency):(\d{1,9})(?::|$)/.exec(raw))) return dossier(m[1] as "online" | "agency", m[2]);
  // Bilan consulté / décision d'évaluation : id de candidature en ligne.
  if ((m = /^(?:evaluation_viewed|evaluation_decision):(\d{1,9})$/.exec(raw))) return dossier("online", m[1]);
  // Actions du client, messages, satisfaction, désactivation demandée : id de compte candidat.
  if ((m = new RegExp(`^(?:${ACCOUNT_PREFIXES.join("|")})-(\\d{1,9})$`).exec(raw))) return dossier("account", m[1]);
  if ((m = /^(?:satisfaction|sensitive_request):(\d{1,9})$/.exec(raw))) return dossier("account", m[1]);
  // Évaluation reçue sans compte : elle se traite dans le tableau des évaluations.
  if ((m = /^evaluation[-_](\d{1,9})$/.exec(raw))) return page(`/admin/ai-evaluations?q=${encodeURIComponent(`evaluation_${m[1]}`)}`);
  // Revue d'évaluation à échéance : id d'évaluation brut.
  if (input.type === "evaluation_review_deadline" && /^\d{1,9}$/.test(raw)) return page(`/admin/ai-evaluations?q=${encodeURIComponent(`evaluation_${raw}`)}`);
  // Relevé bancaire : alerte du dossier, traitée dans les documents.
  if (/^bank_validity:/.test(raw)) return page(tab("documents"));
  // Emploi, recrutement, CVthèque, placement, universités, conventions, organisations.
  if (/^(?:job_application|job_report|job_offer):/.test(raw)) return page(tab("job-offers"));
  if (/^(?:need|interview|summary_request|placement_submission|need_candidate):/.test(raw) || /^org-\d+$/.test(raw) || raw === "partenaires-suivi") return page(tab("partners"));
  if (/^(?:universite|convention)-\d+$/.test(raw)) return page(tab("partners"));
  // Dossiers confiés par une agence partenaire (assistance visa).
  if (/^visa_dossier-\d+$/.test(raw)) return page(tab("partners"));
  if (/^stay_request:/.test(raw)) return page(tab("stay-programs"));
  if (/^avis-/.test(raw)) return page("/admin/customer-reviews");
  if (raw === "activation_guard" || raw === "reference_guard") return page(tab("activation-safety"));
  // Références de demandes de service.
  if (/^3M-FL-/i.test(raw)) return page(tab("flights"));
  if (/^DGT-/i.test(raw)) return page("/admin/digital-services");
  if (/^ASR-/i.test(raw)) return page("/admin/insurance-requests");
  if (/^TRM-/i.test(raw)) return page(tab("tourism"));
  return page(fallbackPageForType(input.type, title));
}

const PAGE_LABELS: Array<[RegExp, string]> = [
  [/ai-evaluations/, "Ouvrir l’évaluation"],
  [/tab=evaluation-review/, "Voir les bilans à valider"],
  [/tab=documents/, "Voir les documents"],
  [/tab=payments/, "Voir les paiements"],
  [/tab=flights/, "Voir les réservations"],
  [/tab=job-offers/, "Voir les candidatures emploi"],
  [/tab=partners/, "Voir les partenaires"],
  [/tab=stay-programs/, "Voir les demandes de séjour"],
  [/tab=tourism/, "Voir les demandes tourisme"],
  [/customer-reviews/, "Voir les avis"],
  [/digital-services|insurance-requests/, "Voir la demande"],
  [/tab=activation-safety/, "Voir les activations"],
  [/tab=simulator-health/, "Voir l’état des simulateurs"],
];

/** Lien final affiché dans la cloche. */
export function adminNotificationLink(target: AdminNotificationTarget): AdminNotificationLink {
  if (target.kind === "dossier") return { href: `/admin?open=${target.ref}`, label: "Ouvrir le dossier" };
  if (target.kind === "account") return { href: `/admin?open=account_${target.accountId}`, label: "Ouvrir le dossier" };
  const label = PAGE_LABELS.find(([pattern]) => pattern.test(target.href))?.[1] ?? "Voir la demande";
  return { href: target.href, label };
}
