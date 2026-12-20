/**
 * Identité du papier à en-tête et mise en page (constantes, zones, e-mails) SANS les images : léger, utilisable partout.
 * Les bandeaux en JPEG (~265 Ko compressés) sont dans brandLetterhead.ts, chargé seulement pour peindre un PDF.
 *
 * Papier à en-tête officiel de 3M TRAVEL AGENCY : une seule définition pour tous les documents remis au client
 * (factures et reçus, protocoles d'accord, bilans et résultats d'évaluation, formulaires, notes, coupons) et pour les e-mails.
 *
 * - `letterheadLayout` donne les zones utilisables (à lire AVANT d'écrire le contenu) ;
 * - `applyLetterhead` peint l'en-tête, le pied de page et le filigrane sur chaque page (à appeler APRÈS le contenu) ;
 * - `renderBrandedEmailHtml` produit l'équivalent pour les e-mails (même identité, mêmes coordonnées).
 * Les coordonnées légales proviennent d'ici et d'ici seulement : une modification se répercute partout.
 */

import { LEGAL_ENTITY, LEGAL_IDENTITY } from "./legalIdentity";

/* eslint-disable @typescript-eslint/no-explicit-any */
export type PdfLike = any;

export const BRAND = {
  commercialName: LEGAL_IDENTITY.brandName,
  legalName: LEGAL_IDENTITY.legalName,
  legalForm: LEGAL_IDENTITY.legalForm,
  website: "www.3mtravelagency.com",
  siteUrl: "https://www.3mtravelagency.com",
  email: "hello@3mtravelagency.com",
  /** En-tête : uniquement l'accompagnement visa et mobilité internationale (aucun autre service de l'agence n'y figure). */
  tagline: ["Accompagnement visa et mobilité internationale", "Études · Travail · Voyages · Visas · Immigration"],
  /** RCCM (Registre du Commerce et du Crédit Mobilier). */
  rccm: LEGAL_IDENTITY.rccm,
  niu: LEGAL_IDENTITY.niu,
  activeSince: LEGAL_IDENTITY.activeSince,
  cameroon: {
    title: "CAMEROUN",
    lines: ["Yaoundé — Biyem-Assi, Montée Chapelle Obili, à 10 m de EHS", "WhatsApp : +237 694 292 843 · Appels : +237 620 996 045"],
  },
  canada: {
    title: "CANADA",
    lines: ["Ottawa — Sur rendez-vous", "WhatsApp : +1 672 897 2999 · hello@3mtravelagency.com"],
  },
  /** Logo hébergé (e-mails) ; les PDF reçoivent le logo en base64 pour rester autonomes. */
  logoUrl: "https://www.3mtravelagency.com/logo-3m-travel-agency-hd.png",
  /** Papier à en-tête officiel (bandeaux haut et bas) : images publiées avec le site, utilisées par les e-mails, les aperçus et l'espace client. */
  headerImageUrl: "https://www.3mtravelagency.com/brand/entete-haut.jpg",
  footerImageUrl: "https://www.3mtravelagency.com/brand/entete-bas.jpg?v=20261220",
} as const;

export const BRAND_COLORS = {
  navy: [23, 55, 94],
  blue: [43, 108, 184],
  light: [187, 217, 234],
  pale: [228, 238, 245],
  ink: [31, 41, 55],
  muted: [100, 116, 139],
} as const;

export const [NR, NG, NB] = BRAND_COLORS.navy;
export const MARGIN_LEFT = 18;
export const MARGIN_RIGHT = 192;
export const PAGE_W = 210;
const PAGE_H = 297;

export type LetterheadOptions = {
  /** Image du logo en data URI (PNG recommandé). Sans logo, un monogramme « 3M » est dessiné. */
  logoDataUri?: string | null;
  logoFormat?: "PNG" | "JPEG" | "WEBP";
  /** Nature du document, en majuscules : « FACTURE », « PROTOCOLE D’ACCORD N°01 », « RÉSULTAT D’ÉVALUATION »… */
  documentKind?: string;
  /** Référence affichée (dossier, facture, évaluation…). */
  reference?: string | null;
  /** Date affichée ; par défaut, aujourd'hui (Yaoundé). */
  dateLabel?: string | null;
  /** « À l'attention de » : destinataire. */
  recipient?: string | null;
  /** « Objet ». */
  subject?: string | null;
  /** Langue des mentions fixes de l'en-tête (« Réf. », « Yaoundé, le ») : français par défaut. */
  locale?: "fr" | "en";
  /** Filigrane du logo (activé par défaut quand le logo est fourni). */
  watermark?: boolean;
  /** Service concerné par le document (voir `serviceFocusLabel`) : remplace la liste générale des services sous le nom de l'agence. */
  serviceFocus?: string | null;
};

const foldText = (value: string | null | undefined) => (value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/**
 * Libellé du service dans l'en-tête, déduit du dossier : « Visa travail · Canada », « e-Visa · Ouganda »…
 * Reste dans le périmètre visa et mobilité internationale ; vide si le type de visa est inconnu (la liste générale s'affiche alors).
 */
export function serviceFocusLabel(visaType?: string | null, destination?: string | null): string {
  const kind = foldText(visaType);
  let label = "";
  if (/e-?visa|evisa|autorisation electronique|\beta\b/.test(kind)) label = "e-Visa";
  else if (/etude|study|formation|student/.test(kind)) label = "Visa études";
  else if (/travail|work|emploi|salarie|permis/.test(kind)) label = "Visa travail";
  else if (/immigr|residence|installation|famil|regroupement/.test(kind)) label = "Immigration";
  else if (/touris|visit|sejour|voyage|court/.test(kind)) label = "Visa visiteur";
  if (!label) return "";
  const country = String(destination ?? "").trim();
  const known = country && !["autre", "general", "other", "a preciser", "non specifiee"].includes(foldText(country));
  return known ? `${label} · ${country}` : label;
}

const headerServices = (options: { serviceFocus?: string | null }): [string, string] => [BRAND.tagline[0], options.serviceFocus?.trim() || BRAND.tagline[1]];

export type LetterheadLayout = {
  marginLeft: number;
  marginRight: number;
  contentWidth: number;
  /** Premier Y utilisable sur la première page. */
  firstPageTop: number;
  /** Premier Y utilisable sur les pages suivantes (en-tête compact). */
  nextPageTop: number;
  /** Dernier Y utilisable (le pied de page commence juste après). */
  contentBottom: number;
};

export function letterheadLayout(options: LetterheadOptions = {}): LetterheadLayout {
  let firstPageTop = options.documentKind ? 66 : 50;
  if (options.recipient) firstPageTop += 6;
  if (options.subject) firstPageTop += 6;
  return { marginLeft: MARGIN_LEFT, marginRight: MARGIN_RIGHT, contentWidth: MARGIN_RIGHT - MARGIN_LEFT, firstPageTop, nextPageTop: 34, contentBottom: 250 };
}

export function frenchDateLabel(date: Date = new Date()): string {
  return date.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Douala" });
}

/* ------------------------------------------------------------------ e-mails ------------------------------------------------------------------ */

export const escapeBrandHtml = (value: unknown): string =>
  String(value ?? "").replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character] ?? character));


export type BrandedEmailInput = {
  /** Titre affiché sous l'en-tête (déjà en texte simple, il est échappé ici). */
  title: string;
  /** Contenu HTML déjà échappé par l'appelant. */
  bodyHtml: string;
  /** Texte d'aperçu dans la boîte de réception. */
  preheader?: string;
  /** Référence du dossier ou du compte, rappelée sous le titre. */
  reference?: string | null;
  cta?: { label: string; url: string } | null;
  /** Mention de bas de message (confidentialité, désabonnement…) : HTML déjà échappé. */
  noteHtml?: string;
  /** Service concerné (voir `serviceFocusLabel`) : remplace la liste générale des services sous le nom de l'agence. */
  serviceFocus?: string | null;
};

/** E-mail à l'identité de l'agence : même en-tête, mêmes coordonnées et mêmes mentions légales que les documents PDF. */
export const BRAND_EMAIL_MARKER = "<!--3m-brand-->";

/**
 * Palette « carnet de voyage » des e-mails (mêmes repères que le site : papier ivoire, bleu nuit, filet doré en pointillé).
 * Les PDF gardent BRAND_COLORS ; seuls les e-mails utilisent ces teintes.
 */
export const EMAIL_CARNET = {
  navy: "#071a36",
  paper: "#f4f0e6",
  sheet: "#fffdf8",
  rule: "#e4dccb",
  gold: "#b8892c",
  ink: "#1f2937",
  muted: "#64748b",
  serif: "Georgia,'Times New Roman',serif",
  sans: "Arial,Helvetica,sans-serif",
} as const;

/** Filet « itinéraire » (point doré + pointillés) placé sous un titre d'e-mail. */
export const emailItineraryRule = (): string =>
  `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 16px"><tr><td style="width:8px;height:8px;background:${EMAIL_CARNET.gold};border-radius:4px;font-size:0;line-height:0">&nbsp;</td><td style="width:84px;padding-left:6px"><div style="border-top:2px dashed ${EMAIL_CARNET.gold};font-size:0;line-height:0">&nbsp;</div></td></tr></table>`;

/** Rubrique numérotée (« 01 — Votre profil ») : même langage que les sections du site. Le libellé est échappé ici. */
export const emailRubric = (index: number, label: string): string =>
  `<p style="margin:24px 0 8px;font:bold 11px ${EMAIL_CARNET.sans};letter-spacing:1.4px;text-transform:uppercase;color:${EMAIL_CARNET.gold}">${String(index).padStart(2, "0")} &mdash; <span style="color:${EMAIL_CARNET.navy}">${escapeBrandHtml(label)}</span></p>`;

/** Note de terrain (filet doré à gauche, fond papier) : précisions, limites, mentions honnêtes. Contenu HTML déjà échappé. */
export const emailFieldNote = (html: string): string =>
  `<div style="margin:16px 0;padding:12px 16px;border-left:3px solid ${EMAIL_CARNET.gold};background:${EMAIL_CARNET.paper};font:14px/1.6 ${EMAIL_CARNET.sans};color:${EMAIL_CARNET.ink}">${html}</div>`;

export function renderBrandedEmailHtml(input: BrandedEmailInput): string {
  const navy = EMAIL_CARNET.navy;
  const paper = EMAIL_CARNET.paper;
  const ink = EMAIL_CARNET.ink;
  const muted = EMAIL_CARNET.muted;
  const cta = input.cta
    ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:26px auto 8px"><tr><td align="center" bgcolor="${navy}" style="background-color:${navy};border-radius:6px"><a href="${escapeBrandHtml(input.cta.url)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;background-color:${navy};color:#ffffff !important;padding:13px 28px;border-radius:6px;text-decoration:none;font-family:${EMAIL_CARNET.sans};font-size:15px;font-weight:700;line-height:1.25;border-bottom:2px dashed ${EMAIL_CARNET.gold}"><span style="color:#ffffff !important;text-decoration:none">${escapeBrandHtml(input.cta.label)}</span></a></td></tr></table>`
    : "";
  return `${BRAND_EMAIL_MARKER}<!doctype html><html lang="fr"><body style="margin:0;padding:0;background:${paper}">
<span style="display:none;max-height:0;overflow:hidden;opacity:0">${escapeBrandHtml(input.preheader ?? "")}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${paper};padding:18px 8px"><tr><td align="center">
<table role="presentation" width="640" cellpadding="0" cellspacing="0" style="max-width:640px;width:100%;background:${EMAIL_CARNET.sheet};border:1px solid ${EMAIL_CARNET.rule};border-radius:8px;overflow:hidden">
<tr><td style="padding:0;line-height:0;font-size:0"><img src="${escapeBrandHtml(BRAND.headerImageUrl)}" width="640" alt="${escapeBrandHtml(`${BRAND.commercialName} — ${headerServices(input)[0]} — ${headerServices(input)[1]}`)}" style="display:block;width:100%;height:auto;border:0"></td></tr>${input.serviceFocus?.trim() ? `<tr><td style="padding:10px 28px 0;font:12px ${EMAIL_CARNET.sans};color:${muted}">Service : <strong style="color:${navy}">${escapeBrandHtml(headerServices(input)[1])}</strong></td></tr>` : ""}
<tr><td style="padding:22px 28px 6px;font:15px/1.65 ${EMAIL_CARNET.sans};color:${ink}">
${input.title ? `<h1 style="margin:0;font:normal 23px/1.3 ${EMAIL_CARNET.serif};color:${navy}">${escapeBrandHtml(input.title)}</h1>${emailItineraryRule()}` : ""}
${input.reference ? `<p style="margin:0 0 16px"><span style="display:inline-block;padding:4px 10px;border:1px dashed ${navy};border-radius:4px;font:bold 12px ${EMAIL_CARNET.sans};letter-spacing:1px;color:${navy}">Réf. ${escapeBrandHtml(input.reference)}</span></p>` : ""}
${input.bodyHtml}${cta}
${input.noteHtml ? `<p style="margin:18px 0 0;padding-top:12px;border-top:1px dashed ${EMAIL_CARNET.rule};font:12px/1.55 ${EMAIL_CARNET.sans};color:${muted}">${input.noteHtml}</p>` : ""}
</td></tr>
<tr><td style="padding:14px 0 0;line-height:0;font-size:0"><img src="${escapeBrandHtml(BRAND.footerImageUrl)}" width="640" alt="${escapeBrandHtml([LEGAL_ENTITY, `RCCM : ${BRAND.rccm}`, `NIU : ${BRAND.niu}`, ...BRAND.cameroon.lines, ...BRAND.canada.lines, BRAND.email, BRAND.website].join(" · "))}" style="display:block;width:100%;height:auto;border:0"></td></tr>
<tr><td style="padding:4px 28px 12px;font:11px/1.5 ${EMAIL_CARNET.sans};color:${muted};text-align:center">© ${new Date().getFullYear()} ${escapeBrandHtml(BRAND.legalName)}<br>Un message suspect ? <a href="https://${escapeBrandHtml(BRAND.website)}/alerte-arnaque" style="color:${muted};text-decoration:underline">Voir nos seuls canaux officiels</a></td></tr>
</table></td></tr></table></body></html>`;
}

/**
 * Habille un e-mail existant (modèle d'origine conservé tel quel) de l'en-tête et du pied de page officiels : tous les messages remis
 * au client portent la même identité. Sans effet sur un message déjà habillé ; le contenu `<body>` est extrait d'un document complet.
 */
export function frameLegacyEmailHtml(html: string, options: { serviceFocus?: string | null; preheader?: string } = {}): string {
  if (!html || html.includes(BRAND_EMAIL_MARKER)) return html;
  const body = /<body[^>]*>([\s\S]*)<\/body>/i.exec(html)?.[1] ?? html;
  return renderBrandedEmailHtml({ title: "", bodyHtml: `<div style="margin:0 -8px">${body}</div>`, serviceFocus: options.serviceFocus, preheader: options.preheader });
}

/** Document complet à l'identité de l'agence (aperçu, lecture dans l'espace candidat) : mêmes en-tête et pied de page que les e-mails. */
export const frameBrandedDocument = (fragmentHtml: string): string => frameLegacyEmailHtml(fragmentHtml);
