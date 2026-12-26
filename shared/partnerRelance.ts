/**
 * Suivi des partenaires (agences de voyage et apporteurs, employeurs et organismes de placement, établissements) :
 * qui attend qui, depuis quand, et quand relancer. Module pur, testé sans base.
 *
 * Deux sens, jamais mélangés :
 *  - « partner » : le partenaire doit agir (signer un protocole ou une convention, donner son retour sur un profil) → relance par e-mail ;
 *  - « agency »  : 3M doit agir (étudier une candidature, contresigner, répondre, rappeler) → aucune relance, une alerte à l'équipe.
 * Rien n'est inventé : chaque ligne vient d'un dossier réel encore ouvert. Aucune donnée de candidat, sauf le code de profil anonymisé.
 */

export const PARTNER_RELANCE_KINDS = ["protocole", "convention", "profil"] as const;
export type PartnerRelanceKind = (typeof PARTNER_RELANCE_KINDS)[number];
export const PARTNER_TEAM_KINDS = ["candidature", "contresignature", "etablissement", "acces", "suivi"] as const;
export type PartnerTeamKind = (typeof PARTNER_TEAM_KINDS)[number];
export type PartnerItemKind = PartnerRelanceKind | PartnerTeamKind;

export const PARTNER_ITEM_LABELS: Record<PartnerItemKind, string> = {
  protocole: "Protocole de partenariat à signer",
  convention: "Convention à signer",
  profil: "Retour attendu sur des profils",
  candidature: "Candidature de partenaire à étudier",
  contresignature: "Document signé, à contresigner",
  etablissement: "Demande d'établissement à traiter",
  acces: "Demande d'accès recruteur à traiter",
  suivi: "Rappel prévu dans la fiche partenaire",
};

/** Jours après le début de l'attente pour chaque relance automatique (le protocole expire après 14 jours, la convention après 30). */
export const PARTNER_RELANCE_STEPS: Record<PartnerRelanceKind, readonly number[]> = { protocole: [3, 7, 11], convention: [4, 10, 20], profil: [5, 12] };
export const PARTNER_RELANCE_MIN_GAP_DAYS = 3;
/** Au-delà de la dernière étape + 14 jours, un dossier jamais relancé est laissé à l'équipe : pas de rafale sur de vieux dossiers. */
export const PARTNER_RELANCE_STALE_DAYS = 14;
export const PARTNER_RELANCE_MAX_FAILURES = 3;
export const PARTNER_RELANCE_DAILY_CAP = 20;
/** Délai de réponse de 3M avant d'alerter l'équipe, en jours. */
export const PARTNER_TEAM_SLA_DAYS: Record<PartnerTeamKind, number> = { candidature: 2, contresignature: 1, etablissement: 3, acces: 2, suivi: 0 };

export const isPartnerRelanceKind = (kind: string): kind is PartnerRelanceKind => (PARTNER_RELANCE_KINDS as readonly string[]).includes(kind);

export type PartnerRelanceSettings = { enabled: boolean; kinds: Record<PartnerRelanceKind, boolean> };
/** Coupées tant que la direction ne les active pas : aucun partenaire ne reçoit un message automatique à la mise en ligne. */
export const DEFAULT_PARTNER_RELANCE_SETTINGS: PartnerRelanceSettings = { enabled: false, kinds: { protocole: true, convention: true, profil: true } };

export function sanitizePartnerRelanceSettings(raw: unknown): PartnerRelanceSettings {
  const input = raw && typeof raw === "object" ? (raw as { enabled?: unknown; kinds?: unknown }) : {};
  const kinds = (input.kinds && typeof input.kinds === "object" ? input.kinds : {}) as Partial<Record<PartnerRelanceKind, unknown>>;
  return {
    enabled: input.enabled === true,
    kinds: Object.fromEntries(PARTNER_RELANCE_KINDS.map((kind) => [kind, typeof kinds[kind] === "boolean" ? kinds[kind] : DEFAULT_PARTNER_RELANCE_SETTINGS.kinds[kind]])) as Record<PartnerRelanceKind, boolean>,
  };
}

export const PARTNER_OUTCOMES = ["repondu", "appel", "injoignable", "stop"] as const;
export type PartnerOutcome = (typeof PARTNER_OUTCOMES)[number];
export const PARTNER_OUTCOME_LABELS: Record<PartnerOutcome, string> = { repondu: "Le partenaire a répondu", appel: "Joint par téléphone ou WhatsApp", injoignable: "Pas joignable", stop: "Ne souhaite plus être relancé" };
export const PARTNER_PAUSE_DAYS = [0, 7, 14, 30] as const;
/** « Stop » demandé par le partenaire : plus aucune relance sur ce sujet (borne d'un TIMESTAMP MySQL). */
export const PARTNER_STOP_UNTIL = new Date("2037-12-31T00:00:00Z");

/** Ce que le journal dit d'une ligne du suivi depuis le début de l'attente. */
export type PartnerItemHistory = {
  sent: number;
  failed: number;
  lastSentAt: Date | null;
  pausedUntil: Date | null;
  lastOutcome: { outcome: PartnerOutcome; note: string | null; at: Date; by: string | null } | null;
};
export const EMPTY_PARTNER_HISTORY: PartnerItemHistory = { sent: 0, failed: 0, lastSentAt: null, pausedUntil: null, lastOutcome: null };

export type PartnerItem = {
  /** « protocole:12 », « profil:4 »… : identifiant stable du dossier suivi. */
  key: string;
  kind: PartnerItemKind;
  waitingOn: "partner" | "agency";
  partnerName: string;
  contactName: string;
  contactEmail: string;
  contactPhone: string | null;
  country: string | null;
  reference: string | null;
  detail: string;
  /** Début de l'attente affiché à l'équipe (le plus ancien). */
  since: Date;
  /** Point de départ des relances : le dernier geste de 3M (dernier profil présenté, émission du document). */
  clockFrom: Date;
  /** Fin de validité du lien de signature. */
  expiresAt: Date | null;
  profileCodes: string[];
  language: PartnerLanguage;
  /** Bloc de l'onglet Partenaires où traiter la ligne. */
  anchor: string;
};

const DAY_MS = 24 * 60 * 60 * 1000;
export const daysBetween = (from: Date, to: Date): number => Math.max(0, Math.floor((to.getTime() - from.getTime()) / DAY_MS));

export type PartnerRelanceBlock = "pas_encore" | "terminee" | "en_pause" | "lien_expire" | "trop_ancienne" | "echecs" | "email_manquant" | "week_end";
export type PartnerRelancePlan = { due: true; step: number } | { due: false; reason: PartnerRelanceBlock };

export const isEmail = (value: string | null | undefined): boolean => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value ?? "").trim());

/** Samedi et dimanche à Douala : une relance professionnelle attend le lundi. */
export function isDoualaWeekend(now: Date): boolean {
  const day = new Date(now.getTime() + 60 * 60 * 1000).getUTCDay();
  return day === 0 || day === 6;
}

/** Une relance automatique est-elle due ? Les relances envoyées à la main comptent aussi : jamais deux messages coup sur coup. */
export function planPartnerRelance(item: Pick<PartnerItem, "kind" | "clockFrom" | "expiresAt" | "contactEmail">, history: PartnerItemHistory, now: Date): PartnerRelancePlan {
  if (!isPartnerRelanceKind(item.kind)) return { due: false, reason: "terminee" };
  if (!isEmail(item.contactEmail)) return { due: false, reason: "email_manquant" };
  if (item.expiresAt && item.expiresAt.getTime() <= now.getTime()) return { due: false, reason: "lien_expire" };
  const steps = PARTNER_RELANCE_STEPS[item.kind];
  if (history.sent >= steps.length) return { due: false, reason: "terminee" };
  if (history.pausedUntil && history.pausedUntil.getTime() > now.getTime()) return { due: false, reason: "en_pause" };
  if (history.failed >= PARTNER_RELANCE_MAX_FAILURES) return { due: false, reason: "echecs" };
  const waited = daysBetween(item.clockFrom, now);
  if (waited > steps[steps.length - 1] + PARTNER_RELANCE_STALE_DAYS) return { due: false, reason: "trop_ancienne" };
  if (waited < steps[history.sent]) return { due: false, reason: "pas_encore" };
  if (history.lastSentAt && daysBetween(history.lastSentAt, now) < PARTNER_RELANCE_MIN_GAP_DAYS) return { due: false, reason: "pas_encore" };
  if (isDoualaWeekend(now)) return { due: false, reason: "week_end" };
  return { due: true, step: history.sent + 1 };
}

/** Pourquoi l'équipe doit reprendre la main ; null si rien à signaler. */
export function partnerTeamAlert(item: PartnerItem, history: PartnerItemHistory, now: Date): string | null {
  if (history.pausedUntil && history.pausedUntil.getTime() > now.getTime()) return null;
  if (item.waitingOn === "agency") {
    const waited = daysBetween(item.since, now);
    return waited >= PARTNER_TEAM_SLA_DAYS[item.kind as PartnerTeamKind] ? `${PARTNER_ITEM_LABELS[item.kind].toLowerCase()} depuis ${waited} j` : null;
  }
  if (item.expiresAt && item.expiresAt.getTime() <= now.getTime()) return "lien de signature expiré sans signature";
  const steps = PARTNER_RELANCE_STEPS[item.kind as PartnerRelanceKind];
  if (history.sent >= steps.length && history.lastSentAt && daysBetween(history.lastSentAt, now) >= PARTNER_RELANCE_MIN_GAP_DAYS) return `${history.sent} relances sans réponse : à appeler`;
  return null;
}

/** Les plus urgents d'abord : ce que 3M doit au partenaire, puis les attentes les plus longues ; les lignes en pause ferment la liste. */
export function sortPartnerItems<T extends { waitingOn: "partner" | "agency"; since: Date | string; paused: boolean }>(items: T[]): T[] {
  return [...items].sort((a, b) => Number(a.paused) - Number(b.paused) || (a.waitingOn === b.waitingOn ? 0 : a.waitingOn === "agency" ? -1 : 1) || new Date(a.since).getTime() - new Date(b.since).getTime());
}

// ── Langue et texte des relances ─────────────────────────────────────────────

export type PartnerLanguage = "fr" | "en";
const FRENCH_SPEAKING = new Set(["cameroun", "cameroon", "cm", "france", "fr", "belgique", "belgium", "be", "luxembourg", "lu", "suisse", "switzerland", "ch", "canada", "ca", "senegal", "sn", "cote d'ivoire", "ivory coast", "ci", "gabon", "ga", "congo", "cg", "cd", "rdc", "republique democratique du congo", "tchad", "chad", "td", "benin", "bj", "togo", "tg", "mali", "ml", "burkina faso", "bf", "niger", "ne", "guinee", "gn", "maroc", "morocco", "ma", "tunisie", "tunisia", "tn", "algerie", "algeria", "dz", "madagascar", "mg", "republique centrafricaine", "cf", "monaco", "mc"]);
/** Français pour les pays francophones (et le Canada), anglais ailleurs ; l'équipe peut changer la langue avant un envoi manuel. */
export function partnerLanguageFor(country: string | null | undefined): PartnerLanguage {
  const key = String(country ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/’/g, "'").trim().toLowerCase();
  return !key || FRENCH_SPEAKING.has(key) ? "fr" : "en";
}

export const PARTNER_MESSAGE_MAX = 800;

export type PartnerRelanceEmail = { subject: string; title: string; paragraphs: string[]; ctaLabel: string; note: string };

const longDate = (date: Date, language: PartnerLanguage) => date.toLocaleDateString(language === "fr" ? "fr-FR" : "en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Douala" });

/** Texte de la relance (sans HTML). `message` : mot personnel du conseiller, placé après la salutation. */
export function buildPartnerRelanceEmail(input: { kind: PartnerRelanceKind; language: PartnerLanguage; partnerName: string; contactName: string; reference: string | null; since: Date; expiresAt: Date | null; profileCodes: string[]; message?: string | null }): PartnerRelanceEmail {
  const fr = input.language === "fr";
  const name = input.contactName.trim();
  const hello = fr ? `Bonjour${name ? ` ${name}` : ""},` : `Hello${name ? ` ${name}` : ""},`;
  const personal = (input.message ?? "").split(/\n+/).map((line) => line.trim()).filter(Boolean);
  const since = longDate(input.since, input.language);
  const reference = input.reference ?? "";
  const note = fr
    ? "Vous recevez ce message parce qu'un échange est en cours entre votre organisation et 3M TRAVEL AGENCY. Pour ne plus être relancé à ce sujet, répondez simplement « stop »."
    : "You are receiving this message because your organisation has an open exchange with 3M TRAVEL AGENCY. To stop reminders on this subject, simply reply “stop”.";

  if (input.kind === "profil") {
    const count = input.profileCodes.length;
    const codes = input.profileCodes.slice(0, 8).join(", ") + (count > 8 ? (fr ? ` et ${count - 8} autre(s)` : ` and ${count - 8} more`) : "");
    return fr
      ? {
          subject: count > 1 ? `Votre avis sur ${count} profils présentés par 3M` : `Votre avis sur le profil ${codes}`,
          title: "Votre retour sur les profils présentés",
          paragraphs: [hello, ...personal, count > 1 ? `Nous vous avons présenté ${count} profils qui attendent encore votre retour : ${codes}.` : `Nous vous avons présenté le profil ${codes}, qui attend encore votre retour.`, "Quelques secondes suffisent depuis votre espace recruteur : profil retenu, à revoir, ou non retenu. Un avis négatif nous aide aussi à mieux cibler les prochains profils.", "Vous préférez en parler ? Répondez à ce message, votre interlocuteur 3M vous rappelle."],
          ctaLabel: "Donner mon avis", note,
        }
      : {
          subject: count > 1 ? `Your feedback on ${count} profiles presented by 3M` : `Your feedback on profile ${codes}`,
          title: "Your feedback on the profiles we presented",
          paragraphs: [hello, ...personal, count > 1 ? `We presented ${count} profiles that are still waiting for your feedback: ${codes}.` : `We presented profile ${codes}, which is still waiting for your feedback.`, "It only takes a few seconds from your recruiter area: shortlisted, to be reviewed, or not selected. A negative answer also helps us target the next profiles better.", "Would you rather talk it through? Reply to this message and your 3M contact will call you back."],
          ctaLabel: "Give my feedback", note,
        };
  }

  const expiry = input.expiresAt ? longDate(input.expiresAt, input.language) : null;
  if (fr) {
    const document = input.kind === "protocole" ? "votre protocole d'accord de partenariat" : `la convention de partenariat entre ${input.partnerName} et 3M`;
    return {
      subject: `Rappel : ${input.kind === "protocole" ? "protocole de partenariat" : "convention de partenariat"} à signer, ${reference}`,
      title: "Un document attend votre signature",
      paragraphs: [hello, ...personal, `Nous vous avons adressé ${document} le ${since}. Le document n'est pas encore signé.`, `Le bouton ci-dessous ouvre le texte complet et la signature en ligne.${expiry ? ` Ce lien personnel est valable jusqu'au ${expiry} et remplace le précédent.` : " Ce lien personnel remplace le précédent."}`, "Une question ou une clause à discuter avant de signer ? Répondez à ce message, nous en parlons ensemble."],
      ctaLabel: "Lire et signer", note,
    };
  }
  const document = input.kind === "protocole" ? "your partnership agreement" : `the partnership agreement between ${input.partnerName} and 3M`;
  return {
    subject: `Reminder: partnership agreement to sign, ${reference}`,
    title: "A document is waiting for your signature",
    paragraphs: [hello, ...personal, `We sent you ${document} on ${since}. It has not been signed yet.`, `The button below opens the full text (in French) and the online signature.${expiry ? ` This personal link is valid until ${expiry} and replaces the previous one.` : " This personal link replaces the previous one."}`, "A question, or a clause to discuss before signing? Reply to this message and we will go through it together."],
    ctaLabel: "Read and sign", note,
  };
}

/** Texte prérempli pour WhatsApp : court, sans lien personnel ni nom de candidat. */
export function buildPartnerWhatsAppText(item: { kind: PartnerItemKind; language: PartnerLanguage; contactName: string; reference: string | null }): string {
  const name = item.contactName.trim();
  if (item.language === "en") {
    const subject = item.kind === "profil" ? "the profiles we presented to you" : isPartnerRelanceKind(item.kind) ? `the partnership agreement ${item.reference ?? ""} waiting for your signature`.replace(/\s+/g, " ") : "your request to 3M";
    return `Hello${name ? ` ${name}` : ""}, this is 3M TRAVEL AGENCY about ${subject}. Is now a good time to talk?`;
  }
  const subject = item.kind === "profil" ? "des profils que nous vous avons présentés" : isPartnerRelanceKind(item.kind) ? `du document ${item.reference ?? ""} en attente de votre signature`.replace(/\s+/g, " ") : "de votre demande auprès de 3M";
  return `Bonjour${name ? ` ${name}` : ""}, ici 3M TRAVEL AGENCY au sujet ${subject}. Avez-vous un moment pour en parler ?`;
}

